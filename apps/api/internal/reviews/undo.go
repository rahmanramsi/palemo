package reviews

import (
	"context"
	"encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/tasks"
)

const UndoDecisionWindow = collab.UndoWindow

var (
	errNothingToUndo = apperr.New(apperr.ErrConflict, tasks.CodeInvalidStatusTransition,
		"This review has no decision to undo.")
	errUndoExpired = apperr.New(apperr.ErrValidation, collab.CodeUndoExpired, "It's too late to undo this decision.")
	errNotDecider  = authz.Decision{Effect: authz.Deny, Code: authz.CodeForbidden}
)

type taskBeforeDecision struct {
	ReviewID            uuid.UUID  `json:"review_id"`
	Status              string     `json:"status"`
	CompletedAt         *time.Time `json:"completed_at"`
	RevisionRequestedAt *time.Time `json:"revision_requested_at"`
	BoardColumnID       *uuid.UUID `json:"board_column_id"`
	BoardRank           string     `json:"board_rank"`
	ArchivedAt          *time.Time `json:"archived_at"`
	ArchivedBy          *uuid.UUID `json:"archived_by"`
}

type decidedTask struct {
	before        taskBeforeDecision
	at            pgtype.Timestamptz
	placedByOther bool
}

func decisionAudit(reviewID uuid.UUID, t q.ReviewLockTaskRow) audit.Fields {
	f := taskAudit(t.Status, t.Version, t.CompletedAt.Valid)
	f["restore"] = taskBeforeDecision{ReviewID: reviewID, Status: t.Status, CompletedAt: tsPtr(t.CompletedAt),
		RevisionRequestedAt: tsPtr(t.RevisionRequestedAt), BoardColumnID: t.BoardColumnID,
		BoardRank: t.BoardRank, ArchivedAt: tsPtr(t.ArchivedAt), ArchivedBy: t.ArchivedBy}
	return f
}

func taskAsDecided(ctx context.Context, qq *q.Queries, p authz.Principal, reviewID uuid.UUID, t q.ReviewLockTaskRow) (decidedTask, error) {
	ev, err := qq.ReviewDecisionTaskEvent(ctx, q.ReviewDecisionTaskEventParams{TenantID: p.TenantID, TaskID: t.ID,
		ActorID: p.UserID, ReviewID: reviewID})
	if errors.Is(err, pgx.ErrNoRows) {
		return decidedTask{}, errVersionMismatch
	}
	if err != nil {
		return decidedTask{}, err
	}
	var before struct {
		Restore taskBeforeDecision `json:"restore"`
	}
	var after struct {
		Version int32 `json:"version"`
	}
	if err := errors.Join(json.Unmarshal(ev.Before, &before), json.Unmarshal(ev.After, &after)); err != nil {
		return decidedTask{}, err
	}
	if after.Version != t.Version {
		return decidedTask{}, errVersionMismatch
	}
	return decidedTask{before: before.Restore, at: ev.CreatedAt, placedByOther: ev.PlacedByOther}, nil
}

func rankBeforeDecision(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t q.ReviewLockTaskRow, d decidedTask) (string, error) {
	rank := d.before.BoardRank
	if rank == "" || rank == t.BoardRank || d.placedByOther {
		return t.BoardRank, nil
	}
	if err := qq.TaskLockBoardRanks(ctx, tenantID); err != nil {
		return "", err
	}
	taken, err := qq.BoardRankTaken(ctx, q.BoardRankTakenParams{TenantID: tenantID, BoardRank: rank, ExcludeID: t.ID})
	if err != nil || !taken {
		return rank, err
	}
	above, err := qq.TaskRankAbove(ctx, q.TaskRankAboveParams{TenantID: tenantID, Rank: rank, ExcludeID: t.ID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	next, err := tasks.RankBetween(rank, above)
	if err != nil {
		return "", err
	}
	if len(next) > tasks.MaxRankLength {
		return t.BoardRank, nil
	}
	return next, nil
}

func tsArg(t *time.Time) pgtype.Timestamptz {
	if t == nil {
		return pgtype.Timestamptz{}
	}
	return pgtype.Timestamptz{Time: *t, Valid: true}
}

func (s *Service) UndoDecision(ctx context.Context, reviewID uuid.UUID) (Review, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Review{}, err
	}
	var out Review
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		r, err := qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := authz.DivisionScope(ctx, r.DivisionID); err != nil {
			return err
		}
		t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: r.TaskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := qq.LockReview(ctx, q.LockReviewParams{TenantID: p.TenantID, ID: reviewID}); err != nil {
			return notFoundIfNoRows(err)
		}
		if r, err = qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID}); err != nil {
			return notFoundIfNoRows(err)
		}
		rv := s.detailFrom(r)
		if err := authz.Require(ctx, authz.ActionReviewDecide, resourceOf(p, rv, t.AssigneeID)); err != nil {
			return err
		}
		if rv.DecidedBy == nil || rv.DecidedAt == nil {
			return errNothingToUndo
		}
		if rv.DecidedBy.ID != p.UserID {
			return errNotDecider.Err()
		}
		if s.now().Sub(*rv.DecidedAt) > UndoDecisionWindow {
			return errUndoExpired
		}
		decided, err := taskAsDecided(ctx, qq, p, reviewID, t)
		if err != nil {
			return err
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		if rv.Status == StatusApproved {
			if err := s.approveYearOpen(ctx, qq, p, t.KpiID); err != nil {
				return err
			}
		}
		if err := s.reopenDecided(ctx, tx, qq, p, rv, t, decided); err != nil {
			return err
		}
		d, err := qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return err
		}
		out = s.detailFrom(d)
		return nil
	})
	return out, err
}

func (s *Service) reopenDecided(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, rv Review,
	t q.ReviewLockTaskRow, decided decidedTask) error {
	before := decided.before
	if _, err := qq.UndoReviewDecision(ctx, q.UndoReviewDecisionParams{TenantID: p.TenantID, ID: rv.ID, DecidedBy: p.UserID}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errNothingToUndo
		}
		return err
	}
	rank, err := rankBeforeDecision(ctx, qq, p.TenantID, t, decided)
	if err != nil {
		return err
	}
	rearchive := before.ArchivedAt != nil && before.ArchivedBy != nil && !t.ArchivedAt.Valid
	nv, err := qq.UndoReviewTaskStatus(ctx, q.UndoReviewTaskStatusParams{TenantID: p.TenantID, ID: t.ID, Version: t.Version,
		Status: before.Status, CompletedAt: tsArg(before.CompletedAt), RevisionRequestedAt: tsArg(before.RevisionRequestedAt),
		BoardColumnID: before.BoardColumnID, KeepPlace: decided.placedByOther, BoardRank: rank,
		ArchivedAt: tsArg(before.ArchivedAt), ArchivedBy: before.ArchivedBy})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errVersionMismatch
		}
		return err
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: "review.undo_decision", EntityType: audit.EntityReview, EntityID: rv.ID,
		Before: audit.Fields{"status": rv.Status, "decided_by": p.UserID.String(), "notes_length": noteLen(rv.DecisionNotes)},
		After:  audit.Fields{"status": StatusPending, "decided_by": nil, "notes_length": 0, "task_id": t.ID.String()}}); err != nil {
		return err
	}
	was, is := taskAudit(t.Status, t.Version, t.CompletedAt.Valid), taskAudit(before.Status, nv, before.CompletedAt != nil)
	if rank != t.BoardRank {
		was["board_rank"], is["board_rank"] = t.BoardRank, rank
	}
	if rearchive {
		was["archived"], is["archived"] = false, true
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: "task.undo_review_decision", EntityType: audit.EntityTask, EntityID: t.ID,
		Before: was, After: is}); err != nil {
		return err
	}
	if rearchive {
		if err := tasks.RearchiveSubtasksWithParent(ctx, tx, q.RearchiveSubtasksOfParentParams{TenantID: p.TenantID, ParentID: &t.ID,
			ActorID: p.UserID, UnarchivedAt: decided.at, ArchivedAt: tsArg(before.ArchivedAt), ArchivedBy: *before.ArchivedBy}); err != nil {
			return err
		}
	}
	_, err = collab.WithdrawReviewDecided(ctx, tx, p.TenantID, t.ID, rv.ID)
	return err
}
