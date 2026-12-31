package tasks

import (
	"context"
	"encoding/json/v2"
	"errors"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/audit"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/progress"
)

const (
	CodeTaskParentDeleted = "task_parent_deleted"
	RestoreWindow         = collab.UndoWindow
)

var (
	errTaskNotDeleted = apperr.New(apperr.ErrConflict, CodeInvalidStatusTransition, "This task is not deleted.")
	errRestoreExpired = apperr.New(apperr.ErrValidation, collab.CodeUndoExpired, "It's too late to restore this task.")
	errNotDeleter     = authz.Decision{Effect: authz.Deny, Code: authz.CodeForbidden}
)

func errParentDeleted(field string) error {
	e := apperr.New(apperr.ErrConflict, CodeTaskParentDeleted, "What this task belongs to no longer exists.")
	e.Fields = []apperr.FieldError{{Field: field, Code: "not_found", Message: "No longer exists."}}
	return e
}

func (s *Service) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Service) Restore(ctx context.Context, id uuid.UUID) (Task, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Task{}, err
	}
	var out Task
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		at, err := qq.DeletedTaskScope(ctx, q.DeletedTaskScopeParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if _, err := authz.DivisionScope(ctx, at.DivisionID); err != nil {
			return err
		}
		parent, err := lockParentOfDeleted(ctx, qq, p.TenantID, at.ParentTaskID)
		if err != nil {
			return err
		}
		cur, err := qq.LockDeletedTask(ctx, q.LockDeletedTaskParams{TenantID: p.TenantID, ID: id})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if cur.DivisionID != at.DivisionID || !sameID(cur.ParentTaskID, at.ParentTaskID) {
			return ErrVersionMismatch
		}
		if err := authz.Require(ctx, authz.ActionTaskDelete, authz.Resource{DivisionID: cur.DivisionID, IsCreator: cur.CreatedBy == p.UserID}); err != nil {
			return err
		}
		if !cur.DeletedAt.Valid {
			return errTaskNotDeleted
		}
		if err := s.requireOwnRecentDelete(ctx, qq, p, cur); err != nil {
			return err
		}
		if err := s.requireContextAlive(ctx, qq, p, cur, parent); err != nil {
			return err
		}
		version, err := qq.RestoreDeletedTask(ctx, q.RestoreDeletedTaskParams{TenantID: p.TenantID, ID: id, Version: cur.Version})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.restore", EntityType: audit.EntityTask, EntityID: id,
			Before: audit.Fields{"deleted": true, "version": cur.Version},
			After:  audit.Fields{"deleted": false, "version": version}}); err != nil {
			return err
		}
		if err := reattachSubtasks(ctx, tx, qq, p, cur); err != nil {
			return err
		}
		out, err = s.loadDetail(ctx, qq, p.TenantID, id)
		return err
	})
	return out, err
}

func lockParentOfDeleted(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, id *uuid.UUID) (*q.TaskParentForSubtaskRow, error) {
	if id == nil {
		return nil, nil
	}
	r, err := qq.TaskParentForSubtask(ctx, q.TaskParentForSubtaskParams{TenantID: tenantID, ID: *id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &r, err
}

func (s *Service) requireOwnRecentDelete(ctx context.Context, qq *q.Queries, p authz.Principal, cur q.LockDeletedTaskRow) error {
	ev, err := qq.TaskDeleteEvent(ctx, q.TaskDeleteEventParams{TenantID: p.TenantID, TaskID: &cur.ID, DeletedAt: cur.DeletedAt})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && (ev.ActorID == nil || *ev.ActorID != p.UserID)) {
		return errNotDeleter.Err()
	}
	if err != nil {
		return err
	}
	if s.now().Sub(cur.DeletedAt.Time) > RestoreWindow {
		return errRestoreExpired
	}
	var after struct {
		Version int32 `json:"version"`
	}
	if len(ev.After) > 0 {
		if err := json.Unmarshal(ev.After, &after); err != nil {
			return err
		}
	}
	if after.Version != cur.Version {
		return ErrVersionMismatch
	}
	return nil
}

func (s *Service) requireContextAlive(ctx context.Context, qq *q.Queries, p authz.Principal, cur q.LockDeletedTaskRow, parent *q.TaskParentForSubtaskRow) error {
	if cur.ParentTaskID != nil && parent == nil {
		return errParentDeleted("parent_task_id")
	}
	if cur.ProjectID != nil {
		pr, err := qq.TaskProjectParent(ctx, q.TaskProjectParentParams{TenantID: p.TenantID, ID: *cur.ProjectID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errParentDeleted("project_id")
		}
		if err != nil {
			return err
		}
		if pr.Status == "completed" || pr.Status == "cancelled" {
			return errProjectClosed
		}
	}
	if cur.KpiID != nil {
		k, err := qq.TaskKpiParent(ctx, q.TaskKpiParentParams{TenantID: p.TenantID, ID: *cur.KpiID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errParentDeleted("kpi_id")
		}
		if err != nil {
			return err
		}
		if err := authz.Require(ctx, authz.ActionTaskDelete, authz.Resource{DivisionID: cur.DivisionID,
			IsCreator: cur.CreatedBy == p.UserID, PastYear: progress.IsPastYear(int(k.Year), s.Today())}); err != nil {
			return err
		}
	}
	if parent == nil {
		return nil
	}
	archivedSince := parent.Archived && !cur.ArchivedAt.Valid
	if archivedSince || parent.ParentTaskID != nil || parent.DivisionID != cur.DivisionID ||
		!sameID(parent.KpiID, cur.KpiID) || !sameID(parent.ProjectID, cur.ProjectID) {
		return ErrVersionMismatch
	}
	return nil
}

func reattachSubtasks(ctx context.Context, tx pgx.Tx, qq *q.Queries, p authz.Principal, cur q.LockDeletedTaskRow) error {
	if cur.ParentTaskID != nil {
		return nil
	}
	rows, err := qq.ReattachReleasedSubtasks(ctx, q.ReattachReleasedSubtasksParams{TenantID: p.TenantID, ParentID: cur.ID,
		ActorID: p.UserID, ReleasedAt: cur.DeletedAt, DivisionID: cur.DivisionID, KpiID: cur.KpiID, ProjectID: cur.ProjectID,
		ArchivedAt: cur.ArchivedAt, ArchivedBy: cur.ArchivedBy})
	if err != nil {
		return err
	}
	for _, r := range rows {
		before := r.Version - 1
		if r.Deleted {
			before = r.Version
		}
		if err := audit.Record(ctx, tx, audit.Event{Action: "task.parent", EntityType: audit.EntityTask, EntityID: r.ID,
			Before: audit.Fields{"parent_task_id": nil, "version": before},
			After:  audit.Fields{"parent_task_id": cur.ID.String(), "version": r.Version}}); err != nil {
			return err
		}
		if r.Rearchived {
			if err := auditSubtaskArchive(ctx, tx, r.ID, true, r.Version); err != nil {
				return err
			}
		}
	}
	return nil
}
