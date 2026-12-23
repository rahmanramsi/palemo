package reviews

import (
	"context"
	"errors"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/reviewroute"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

const CodeBoardOrderExhausted = "board_order_exhausted"

var errOrderExhausted = apperr.New(apperr.ErrConflict, CodeBoardOrderExhausted,
	"The card order in this place is full. Move the card somewhere else first.")

type MoveInput struct {
	Status       *string
	AfterID      *uuid.UUID
	BeforeID     *uuid.UUID
	ColumnID     *uuid.UUID
	Version      int32
	CheckVersion bool
	Undo         bool
}

const CodeTaskNotClosed = "task_not_closed"

var errArchiveOpen = apperr.New(apperr.ErrConflict, CodeTaskNotClosed, "Only done or rejected tasks can be archived.")

func columnErr(code, msg string) error {
	v := &apperr.ValidationError{}
	v.Add("column_id", code, msg)
	return v
}

func requireTaskAction(ctx context.Context, qq *q.Queries, p authz.Principal, a authz.Action, taskID, divisionID, createdBy uuid.UUID, projectID *uuid.UUID, status string) error {
	if _, err := authz.DivisionScope(ctx, divisionID); err != nil {
		return err
	}
	pics, err := qq.TaskAssigneeIDs(ctx, q.TaskAssigneeIDsParams{TenantID: p.TenantID, ID: taskID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	team := p.MemberOf(divisionID)
	if projectID != nil {
		if team, err = qq.TaskCallerInProject(ctx, q.TaskCallerInProjectParams{TenantID: p.TenantID,
			ProjectID: *projectID, UserID: p.UserID}); err != nil {
			return err
		}
	}
	return authz.Require(ctx, a, authz.Resource{DivisionID: divisionID,
		IsCreator: createdBy == p.UserID, IsAssignee: slices.Contains(pics, p.UserID), IsTeamMember: team,
		TaskClosed: authz.TaskStatusClosed(status)})
}

func requireMove(ctx context.Context, qq *q.Queries, p authz.Principal, t q.TaskMoveLockRow, undo bool) error {
	status := t.Status
	if undo {
		status = tasks.StatusInProgress
	}
	return requireTaskAction(ctx, qq, p, authz.ActionTaskMove, t.ID, t.DivisionID, t.CreatedBy, t.ProjectID, status)
}

func requireOwnMoveToDone(ctx context.Context, qq *q.Queries, p authz.Principal, t q.TaskMoveLockRow, target string) error {
	before, err := qq.TaskStatusBeforeOwnMoveToDone(ctx, q.TaskStatusBeforeOwnMoveToDoneParams{TenantID: p.TenantID,
		TaskID: &t.ID, ActorID: &p.UserID, Version: t.Version})
	if errors.Is(err, pgx.ErrNoRows) || err == nil && (t.Status != tasks.StatusDone || before != target) {
		return errVersionMismatch
	}
	return err
}

func (s *Service) moveColumn(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t q.TaskMoveLockRow, in MoveInput) (*q.GetBoardColumnRow, error) {
	if in.ColumnID == nil {
		return nil, nil
	}
	if t.ProjectID == nil {
		return nil, columnErr("not_found", "This task is not on a project board.")
	}
	c, err := qq.GetBoardColumn(ctx, q.GetBoardColumnParams{TenantID: tenantID, ID: *in.ColumnID})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, columnErr("not_found", "This column is not on the project board.")
		}
		return nil, err
	}
	if c.ProjectID != *t.ProjectID {
		return nil, columnErr("not_found", "This column is not on the project board.")
	}
	if in.Status != nil && *in.Status != c.Category {
		return nil, columnErr("not_allowed", "The status must match the category of the column.")
	}
	return &c, nil
}

func neighborErr(field string) error {
	e := apperr.New(apperr.ErrValidation, tasks.CodeBoardNeighborInvalid, "The neighbouring cards are not valid.")
	e.Fields = []apperr.FieldError{{Field: field, Code: "not_allowed", Message: "Pick a different card of the same organization."}}
	return e
}

func (s *Service) Move(ctx context.Context, taskID uuid.UUID, in MoveInput) (SubmitResult, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return SubmitResult{}, err
	}
	if (in.AfterID != nil && *in.AfterID == taskID) || (in.BeforeID != nil && *in.BeforeID == taskID) {
		field := "after_id"
		if in.AfterID == nil || *in.AfterID != taskID {
			field = "before_id"
		}
		return SubmitResult{}, neighborErr(field)
	}
	var out SubmitResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := qq.TaskMoveLock(ctx, q.TaskMoveLockParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := requireMove(ctx, qq, p, t, in.Undo); err != nil {
			return err
		}
		if in.CheckVersion && t.Version != in.Version {
			return errVersionMismatch
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		col, err := s.moveColumn(ctx, qq, p.TenantID, t, in)
		if err != nil {
			return err
		}
		target := t.Status
		if in.Status != nil {
			target = *in.Status
		}
		if col != nil {
			target = col.Category
		}
		if in.Undo {
			if err := requireOwnMoveToDone(ctx, qq, p, t, target); err != nil {
				return err
			}
		}
		rank, err := s.placeRank(ctx, qq, p.TenantID, t, in)
		if err != nil {
			return err
		}
		if err := s.moveStatus(ctx, tx, qq, p, t, target); err != nil {
			return err
		}
		if col != nil && (target != t.Status || t.BoardColumnID == nil || *t.BoardColumnID != col.ID) {
			if err := qq.TaskSetBoardColumn(ctx, q.TaskSetBoardColumnParams{TenantID: p.TenantID, ID: taskID, BoardColumnID: &col.ID}); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Event{Action: "task.column", EntityType: audit.EntityTask, EntityID: taskID,
				Before: audit.Fields{"board_column_id": idOrNil(t.BoardColumnID)}, After: audit.Fields{"board_column_id": col.ID.String()}}); err != nil {
				return err
			}
		}
		if rank != t.BoardRank {
			if err := qq.TaskSetRank(ctx, q.TaskSetRankParams{TenantID: p.TenantID, ID: taskID, BoardRank: rank}); err != nil {
				return err
			}
			if err := audit.Record(ctx, tx, audit.Event{Action: "task.reorder", EntityType: audit.EntityTask, EntityID: taskID,
				Before: audit.Fields{"board_rank": t.BoardRank}, After: audit.Fields{"board_rank": rank}}); err != nil {
				return err
			}
		}
		ts := &tasks.Service{InTx: func(ctx context.Context, fn func(tx pgx.Tx) error) error { return fn(tx) }, Today: s.Today}
		if out.Task, err = ts.Get(ctx, taskID); err != nil {
			return err
		}
		out.History, err = s.history(ctx, qq, p.TenantID, taskID)
		return err
	})
	return out, err
}

func lockRowOf(t q.TaskMoveLockRow) q.ReviewLockTaskRow {
	return q.ReviewLockTaskRow{ID: t.ID, DivisionID: t.DivisionID, KpiID: t.KpiID, ProjectID: t.ProjectID, Status: t.Status,
		AssigneeID: t.AssigneeID, Version: t.Version, CreatedBy: t.CreatedBy, CompletedAt: t.CompletedAt,
		AssigneeTenantRole: t.AssigneeTenantRole, AssigneeDivisionRole: t.AssigneeDivisionRole}
}

func (s *Service) moveStatus(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, t q.TaskMoveLockRow, target string) error {
	kind := tasks.PlanStatus(t.Status, target)
	if kind == tasks.MoveNone {
		return nil
	}
	if target == tasks.StatusDone || t.Status == tasks.StatusDone {
		if err := s.approveYearOpen(ctx, qq, p, t.KpiID); err != nil {
			return err
		}
	}
	_, err := qq.PendingReviewForTask(ctx, q.PendingReviewForTaskParams{TenantID: p.TenantID, TaskID: t.ID})
	hasPending := err == nil
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if kind == tasks.MoveSubmit && !hasPending {
		_, err := s.submitLocked(ctx, tx, qq, p, lockRowOf(t), nil)
		return err
	}
	keepPending := target == tasks.StatusReview || (target == tasks.StatusDone && t.ReviewRequired)
	if hasPending && !keepPending {
		if err := s.withdrawPending(ctx, tx, qq, p.TenantID, t.ID); err != nil {
			return err
		}
	}
	nv, err := qq.TaskSetStatus(ctx, q.TaskSetStatusParams{TenantID: p.TenantID, ID: t.ID, Version: t.Version, Status: target})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return errVersionMismatch
		}
		return err
	}
	if target == tasks.StatusDone || target == tasks.StatusRejected {
		if err := tasks.StopTaskTimers(ctx, tx, qq, p.TenantID, t.ID, "task_"+target); err != nil {
			return err
		}
	}
	if t.ArchivedAt.Valid {
		if err := tasks.RestoreSubtasksWithParent(ctx, tx, p.TenantID, t.ID); err != nil {
			return err
		}
	}
	if err := audit.Record(ctx, tx, audit.Event{Action: "task.move", EntityType: audit.EntityTask, EntityID: t.ID,
		Before: taskAudit(t.Status, t.Version, t.CompletedAt.Valid),
		After:  taskAudit(target, nv, target == tasks.StatusDone)}); err != nil {
		return err
	}
	if err := collab.EmitStatusChanged(ctx, tx, s.Events, p.TenantID, t.ID, &p.UserID, t.Status, target); err != nil {
		return err
	}
	if target != tasks.StatusDone || !t.ReviewRequired || hasPending {
		return nil
	}
	latest, err := qq.LatestReviewStatus(ctx, q.LatestReviewStatusParams{TenantID: p.TenantID, TaskID: t.ID})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return err
	}
	if latest == StatusApproved {
		changed, err := qq.ApprovedWorkChanged(ctx, q.ApprovedWorkChangedParams{TenantID: p.TenantID, TaskID: t.ID})
		if err != nil || !changed {
			return err
		}
	}
	err = s.openReview(ctx, tx, qq, p, lockRowOf(t), nil)
	if errors.Is(err, errNoReviewer) {
		if latest != StatusApproved {
			return nil
		}
		return s.supersedeApproval(ctx, tx, qq, p, t)
	}
	return err
}

func (s *Service) supersedeApproval(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, t q.TaskMoveLockRow) error {
	subject := p.UserID
	if t.AssigneeID != nil {
		subject = *t.AssigneeID
	}
	if _, err := s.insertReview(ctx, tx, qq, p, lockRowOf(t), subject, reviewroute.Route{Pool: PoolAdmins}, nil); err != nil {
		return err
	}
	return s.withdrawPending(ctx, tx, qq, p.TenantID, t.ID)
}

func (s *Service) OpenForDone(ctx context.Context, tx pgx.Tx, taskID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	qq := q.New(tx)
	t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: taskID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	if err := s.openReview(ctx, tx, qq, p, t, nil); err != nil && !errors.Is(err, errNoReviewer) {
		return err
	}
	return nil
}

func (s *Service) SubmitCreated(ctx context.Context, tx pgx.Tx, taskID uuid.UUID) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	qq := q.New(tx)
	t, err := qq.ReviewLockTask(ctx, q.ReviewLockTaskParams{TenantID: p.TenantID, ID: taskID})
	if err != nil {
		return notFoundIfNoRows(err)
	}
	return s.openReview(ctx, tx, qq, p, t, nil)
}

func (s *Service) withdrawPending(ctx context.Context, tx pgx.Tx, qq *q.Queries, tenantID, taskID uuid.UUID) error {
	w, err := qq.WithdrawPendingReview(ctx, q.WithdrawPendingReviewParams{TenantID: tenantID, TaskID: taskID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	return audit.Record(ctx, tx, audit.Event{Action: "review.withdraw", EntityType: audit.EntityReview, EntityID: w.ID,
		Before: audit.Fields{"status": StatusPending},
		After:  audit.Fields{"status": StatusWithdrawn, "task_id": taskID.String(), "submission_no": w.SubmissionNo}})
}

func (s *Service) placeRank(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, t q.TaskMoveLockRow, in MoveInput) (string, error) {
	if in.AfterID == nil && in.BeforeID == nil {
		return t.BoardRank, nil
	}
	if err := qq.TaskLockBoardRanks(ctx, tenantID); err != nil {
		return "", err
	}
	ids := make([]uuid.UUID, 0, 2)
	for _, id := range []*uuid.UUID{in.AfterID, in.BeforeID} {
		if id != nil {
			ids = append(ids, *id)
		}
	}
	rows, err := qq.ReviewBoardNeighbors(ctx, q.ReviewBoardNeighborsParams{TenantID: tenantID, DivisionID: t.DivisionID, Ids: ids})
	if err != nil {
		return "", err
	}
	ranks := make(map[uuid.UUID]string, len(rows))
	for _, r := range rows {
		ranks[r.ID] = r.BoardRank
	}
	var lower, upper string
	if in.AfterID != nil {
		var ok bool
		if lower, ok = ranks[*in.AfterID]; !ok {
			return "", neighborErr("after_id")
		}
		if in.BeforeID != nil {
			b, ok := ranks[*in.BeforeID]
			if !ok || b < lower {
				return "", neighborErr("before_id")
			}
		}
		upper, err = qq.TaskRankAbove(ctx, q.TaskRankAboveParams{TenantID: tenantID, Rank: lower, ExcludeID: t.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			upper, err = "", nil
			if now := tasks.NewTaskRank(uuid.NewV7()); now > lower {
				upper = now
			}
		}
		if err != nil {
			return "", err
		}
	} else {
		var ok bool
		if upper, ok = ranks[*in.BeforeID]; !ok {
			return "", neighborErr("before_id")
		}
		lower, err = qq.TaskRankBelow(ctx, q.TaskRankBelowParams{TenantID: tenantID, Rank: upper, ExcludeID: t.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			lower, err = "", nil
		}
		if err != nil {
			return "", err
		}
	}
	if t.BoardRank > lower && (upper == "" || t.BoardRank < upper) {
		return t.BoardRank, nil
	}
	rank, err := tasks.RankBetween(lower, upper)
	if err != nil {
		return "", err
	}
	if len(rank) > tasks.MaxRankLength {
		return "", errOrderExhausted
	}
	return rank, nil
}

var errNotSubmitter = authz.Decision{Effect: authz.Deny}

func (s *Service) UpdateSubmitNotes(ctx context.Context, reviewID uuid.UUID, notes *string) (Review, error) {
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
		if r, err = qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID}); err != nil {
			return notFoundIfNoRows(err)
		}
		rv := s.detailFrom(r)
		if err := authz.Require(ctx, authz.ActionReviewRead, resourceOf(p, rv, t.AssigneeID)); err != nil {
			return err
		}
		if rv.SubmittedBy.ID != p.UserID {
			return errNotSubmitter.Err()
		}
		st, err := qq.LockReview(ctx, q.LockReviewParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if st != StatusPending {
			return errAlreadyDecided
		}
		var sn pgtype.Text
		if notes != nil {
			sn = pgtype.Text{String: *notes, Valid: true}
		}
		if _, err := qq.UpdateReviewSubmitNotes(ctx, q.UpdateReviewSubmitNotesParams{TenantID: p.TenantID, ID: reviewID, SubmitNotes: sn}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return errAlreadyDecided
			}
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "review.update_notes", EntityType: audit.EntityReview, EntityID: reviewID,
			Before: audit.Fields{"submit_notes_length": noteLen(rv.SubmitNotes)},
			After:  audit.Fields{"submit_notes_length": noteLen(notes)}}); err != nil {
			return err
		}
		d, err := qq.GetReviewDetail(ctx, q.GetReviewDetailParams{TenantID: p.TenantID, ID: reviewID})
		if err != nil {
			return err
		}
		out = s.detailFrom(d)
		return attachTaskAssignees(ctx, qq, p.TenantID, []Review{out})
	})
	return out, err
}

func idOrNil(id *uuid.UUID) any {
	if id == nil {
		return nil
	}
	return id.String()
}

func (s *Service) SetArchived(ctx context.Context, taskID uuid.UUID, archive bool) (SubmitResult, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return SubmitResult{}, err
	}
	var out SubmitResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		t, err := qq.TaskMoveLock(ctx, q.TaskMoveLockParams{TenantID: p.TenantID, ID: taskID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: t.DivisionID}); err != nil {
			return apperr.ErrNotFound
		}
		if err := requireTaskAction(ctx, qq, p, authz.ActionTaskArchive, t.ID, t.DivisionID, t.CreatedBy, t.ProjectID, t.Status); err != nil {
			return err
		}
		if err := projectOpen(ctx, qq, p.TenantID, t.ProjectID); err != nil {
			return err
		}
		if archive && t.Status != tasks.StatusDone && t.Status != tasks.StatusRejected {
			return errArchiveOpen
		}
		if t.ArchivedAt.Valid != archive {
			nv, err := qq.TaskSetArchived(ctx, q.TaskSetArchivedParams{TenantID: p.TenantID, ID: taskID, Version: t.Version,
				Archive: archive, ActorID: p.UserID})
			if err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return errVersionMismatch
				}
				return err
			}
			action := "task.unarchive"
			if archive {
				action = "task.archive"
			}
			if err := audit.Record(ctx, tx, audit.Event{Action: action, EntityType: audit.EntityTask, EntityID: taskID,
				Before: audit.Fields{"archived": t.ArchivedAt.Valid, "version": t.Version},
				After:  audit.Fields{"archived": archive, "version": nv}}); err != nil {
				return err
			}
			cascade := tasks.RestoreSubtasksWithParent
			if archive {
				cascade = func(ctx context.Context, tx pgx.Tx, tenantID, parentID uuid.UUID) error {
					return tasks.ArchiveSubtasksWithParent(ctx, tx, tenantID, parentID, p.UserID)
				}
			}
			if err := cascade(ctx, tx, p.TenantID, taskID); err != nil {
				return err
			}
		}
		ts := &tasks.Service{InTx: func(ctx context.Context, fn func(tx pgx.Tx) error) error { return fn(tx) }, Today: s.Today}
		if out.Task, err = ts.Get(ctx, taskID); err != nil {
			return err
		}
		out.History, err = s.history(ctx, qq, p.TenantID, taskID)
		return err
	})
	return out, err
}
