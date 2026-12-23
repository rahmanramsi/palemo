package collab

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	CodeUnfollowPICNotAllowed = "unfollow_pic_not_allowed"
	CodeUndoExpired           = "undo_expired"
	MaxUnfollowSubtasks       = 1000
	UndoWindow                = 60 * time.Second
	undoTokenBytes            = 32
	undoTokenLen              = 43
	undoTokenKeep             = time.Hour
	undoRestoreBatch          = 1000
	undoKindUnfollow          = "unfollow"
	undoKindBulk              = "bulk"
	followBeforeNone          = "none"
	followBeforeOn            = "on"
	followBeforeMuted         = "muted"
)

var (
	errUnfollowPIC = apperr.New(apperr.ErrValidation, CodeUnfollowPICNotAllowed, "A PIC of the task can't unfollow it.")
	errUndoExpired = apperr.New(apperr.ErrValidation, CodeUndoExpired, "It's too late to undo this.")
)

type undoAction struct {
	Kind   string
	Sub    *uuid.UUID
	Follow string
	Job    int64
	At     time.Time
}

func undoFormat() error {
	v := &apperr.ValidationError{}
	v.Add("undo_token", "invalid_format", "The undo token is invalid.")
	return v
}

func undoTokenHash(token string) ([]byte, bool) {
	if len(token) != undoTokenLen {
		return nil, false
	}
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != undoTokenBytes {
		return nil, false
	}
	h := sha256.Sum256([]byte(token))
	return h[:], true
}

func issueUndo(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, a undoAction) (*string, error) {
	raw := make([]byte, undoTokenBytes)
	if _, err := rand.Read(raw); err != nil {
		return nil, err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	hash, _ := undoTokenHash(token)
	if err := qq.DeleteExpiredUserUndoTokens(ctx, q.DeleteExpiredUserUndoTokensParams{TenantID: p.TenantID, UserID: p.UserID,
		Before: tsAt(a.At.Add(-undoTokenKeep))}); err != nil {
		return nil, err
	}
	arg := q.InsertNotificationUndoTokenParams{TenantID: p.TenantID, TokenHash: hash, UserID: p.UserID, DivisionID: divisionID,
		Kind: a.Kind, SubjectID: a.Sub, ActionAt: tsAt(a.At), ExpiresAt: tsAt(a.At.Add(UndoWindow))}
	if a.Follow != "" {
		arg.FollowBefore = pgtype.Text{String: a.Follow, Valid: true}
	}
	if a.Job > 0 {
		arg.JobID = pgtype.Int8{Int64: a.Job, Valid: true}
	}
	if err := qq.InsertNotificationUndoToken(ctx, arg); err != nil {
		return nil, err
	}
	return &token, nil
}

func claimUndo(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, hash []byte, now time.Time) (undoAction, bool, error) {
	r, err := qq.GetNotificationUndoTokenForUpdate(ctx, q.GetNotificationUndoTokenForUpdateParams{TenantID: p.TenantID, TokenHash: hash,
		UserID: p.UserID, DivisionID: divisionID})
	if errors.Is(err, pgx.ErrNoRows) {
		return undoAction{}, false, undoFormat()
	}
	if err != nil {
		return undoAction{}, false, err
	}
	if r.UsedAt.Valid || now.After(r.ExpiresAt.Time) {
		return undoAction{}, false, errUndoExpired
	}
	if err := qq.MarkNotificationUndoTokenUsed(ctx, q.MarkNotificationUndoTokenUsedParams{TenantID: p.TenantID, TokenHash: hash,
		UsedAt: tsAt(now)}); err != nil {
		return undoAction{}, false, err
	}
	a := undoAction{Kind: r.Kind, Sub: r.SubjectID, Follow: r.FollowBefore.String, Job: r.JobID.Int64, At: r.ActionAt.Time.UTC()}
	if a.Kind == undoKindUnfollow && a.Sub == nil {
		return undoAction{}, false, undoFormat()
	}
	return a, true, nil
}

func actionTime(now time.Time) time.Time { return now.UTC().Truncate(time.Microsecond) }

type UnfollowArchiveResult struct {
	ArchivedSubjectIDs []uuid.UUID
	UndoToken          *string
}

func tooManySubtasks() error {
	v := &apperr.ValidationError{}
	v.Add("include_subtasks", "too_many", "At most 1000 sub-tasks.")
	return v
}

func (s *Service) UnfollowArchive(ctx context.Context, divisionID, taskID uuid.UUID, includeSubtasks bool, now time.Time) (UnfollowArchiveResult, error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return UnfollowArchiveResult{}, err
	}
	at := actionTime(now)
	var out UnfollowArchiveResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		t, res, err := requireTaskRead(ctx, qq, p, taskID)
		if err != nil {
			return err
		}
		if t.DivisionID != divisionID {
			return apperr.ErrNotFound
		}
		if res.IsPIC {
			return errUnfollowPIC
		}
		ids := []uuid.UUID{t.ID}
		before := ""
		if includeSubtasks {
			subs, err := qq.ListLiveSubtaskIDs(ctx, q.ListLiveSubtaskIDsParams{TenantID: p.TenantID, ParentID: t.ID, DivisionID: divisionID,
				RowLimit: MaxUnfollowSubtasks + 1})
			if err != nil {
				return err
			}
			if len(subs) > MaxUnfollowSubtasks {
				return tooManySubtasks()
			}
			readable, err := readableTasks(ctx, qq, p, subs)
			if err != nil {
				return err
			}
			for _, id := range subs {
				if _, ok := readable[id]; ok {
					ids = append(ids, id)
				}
			}
		} else {
			f, err := qq.GetTaskFollower(ctx, q.GetTaskFollowerParams{TenantID: p.TenantID, TaskID: t.ID, UserID: p.UserID})
			switch {
			case errors.Is(err, pgx.ErrNoRows):
				before = followBeforeNone
			case err != nil:
				return err
			case f.MutedAt.Valid:
				before = followBeforeMuted
			default:
				before = followBeforeOn
			}
		}
		if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, ids); err != nil {
			return err
		}
		if err := qq.MuteTaskFollowsAt(ctx, q.MuteTaskFollowsAtParams{TenantID: p.TenantID, UserID: p.UserID, MutedAt: tsAt(at),
			TaskIds: ids}); err != nil {
			return err
		}
		if err := qq.ArchiveNotificationSubjects(ctx, q.ArchiveNotificationSubjectsParams{ArchivedAt: tsAt(at), TenantID: p.TenantID,
			RecipientID: p.UserID, SubjectIds: ids, DivisionID: divisionID}); err != nil {
			return err
		}
		if _, err := endSnoozes(ctx, qq, p, divisionID, ids); err != nil {
			return err
		}
		out.ArchivedSubjectIDs = ids
		if !includeSubtasks {
			sub := t.ID
			out.UndoToken, err = issueUndo(ctx, qq, p, divisionID, undoAction{Kind: undoKindUnfollow, Sub: &sub, Follow: before, At: at})
		}
		return err
	})
	return out, err
}

func bulkUndoToken(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, at time.Time, jobID string) (*string, error) {
	a := undoAction{Kind: undoKindBulk, At: at}
	if jobID != "" {
		id, err := strconv.ParseInt(jobID, 10, 64)
		if err != nil {
			return nil, err
		}
		a.Job = id
	}
	return issueUndo(ctx, qq, p, divisionID, a)
}

type BulkCanceller interface {
	CancelBulk(ctx context.Context, tx pgx.Tx, jobID int64, want BulkArgs) error
}

func (r River) CancelBulk(ctx context.Context, tx pgx.Tx, jobID int64, want BulkArgs) error {
	if r.Client == nil {
		return nil
	}
	j, err := r.Client.JobGetTx(ctx, tx, jobID)
	if errors.Is(err, river.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if !sameBulkJob(j.Kind, j.EncodedArgs, want) || j.FinalizedAt != nil {
		return nil
	}
	_, err = r.Client.JobCancelTx(ctx, tx, jobID)
	return err
}

func sameBulkJob(kind string, encoded []byte, want BulkArgs) bool {
	var got BulkArgs
	if kind != (BulkArgs{}).Kind() || json.Unmarshal(encoded, &got) != nil {
		return false
	}
	return got.TenantID == want.TenantID && got.UserID == want.UserID && got.DivisionID == want.DivisionID && got.Cutoff.Equal(want.Cutoff)
}

func (s *Service) Undo(ctx context.Context, divisionID uuid.UUID, token string, now time.Time) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	hash, valid := undoTokenHash(token)
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		if !valid {
			return undoFormat()
		}
		t, ok, err := claimUndo(ctx, qq, p, divisionID, hash, now)
		if err != nil || !ok {
			return err
		}
		at := t.At
		if t.Kind == undoKindUnfollow {
			return undoUnfollow(ctx, qq, p, divisionID, *t.Sub, t.Follow, at)
		}
		if err := qq.LockInboxBulk(ctx, q.LockInboxBulkParams{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID}); err != nil {
			return err
		}
		if c, ok := s.events().(BulkCanceller); ok && t.Job > 0 {
			if err := c.CancelBulk(ctx, tx, t.Job, BulkArgs{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID,
				Cutoff: at}); err != nil {
				return err
			}
		}
		return restoreArchived(ctx, qq, p, divisionID, at, []uuid.UUID{})
	})
}

func undoUnfollow(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID, taskID uuid.UUID, before string, at time.Time) error {
	t, _, err := requireTaskRead(ctx, qq, p, taskID)
	if err != nil {
		return ignoreUnreadable(err)
	}
	if t.DivisionID != divisionID {
		return nil
	}
	if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, []uuid.UUID{taskID}); err != nil {
		return err
	}
	switch before {
	case followBeforeNone:
		err = qq.DeleteUndoneTaskFollow(ctx, q.DeleteUndoneTaskFollowParams{TenantID: p.TenantID, TaskID: taskID, UserID: p.UserID,
			MutedAt: tsAt(at)})
	case followBeforeOn:
		err = qq.UnmuteUndoneTaskFollow(ctx, q.UnmuteUndoneTaskFollowParams{TenantID: p.TenantID, TaskID: taskID, UserID: p.UserID,
			MutedAt: tsAt(at)})
	}
	if err != nil {
		return err
	}
	return restoreArchived(ctx, qq, p, divisionID, at, []uuid.UUID{taskID})
}

func ignoreUnreadable(err error) error {
	if errors.Is(err, apperr.ErrForbidden) {
		return nil
	}
	return ignoreMissing(err)
}

func restoreArchived(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, at time.Time, only []uuid.UUID) error {
	after := uuid.Nil()
	for range bulkMaxBatches {
		ids, err := qq.ListUndoArchiveSubjects(ctx, q.ListUndoArchiveSubjectsParams{TenantID: p.TenantID, RecipientID: p.UserID,
			ArchivedAt: tsAt(at), DivisionID: divisionID, SubjectIds: only, AfterID: after, RowLimit: undoRestoreBatch})
		if err != nil || len(ids) == 0 {
			return err
		}
		if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, ids); err != nil {
			return err
		}
		if _, err := qq.UndoArchiveNotifications(ctx, q.UndoArchiveNotificationsParams{TenantID: p.TenantID, RecipientID: p.UserID,
			ArchivedAt: tsAt(at), SubjectIds: ids, DivisionID: divisionID}); err != nil {
			return err
		}
		if len(ids) < undoRestoreBatch {
			return nil
		}
		after = ids[len(ids)-1]
	}
	return errBulkBudget
}
