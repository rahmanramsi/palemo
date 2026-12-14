package tasks

import (
	"context"
	"errors"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

var errChecklistLimit = apperr.New(apperr.ErrValidation, CodeChecklistLimitReached,
	"A task holds at most 200 checklist items.")

func itemFields(i ChecklistItem) audit.Fields {
	return audit.Fields{"task_id": i.TaskID.String(), "title": i.Title, "done": i.Done, "position": i.Position, "version": i.Version}
}

// lockOpenTask locks the task, authorizes a checklist change (task update
// rights: creator, assignee, division supervisor, manager, admin) and
// refuses closed tasks, tasks in review (409 task_in_review) and tasks of completed/cancelled projects (409
// project_closed). The task lock serializes the 200-item cap.
func lockOpenTask(ctx context.Context, qq *q.Queries, p authz.Principal, taskID uuid.UUID) error {
	cur, err := lockFor(ctx, qq, p, taskID, authz.ActionTaskUpdate)
	if err != nil {
		return err
	}
	if closed(cur.Status) {
		return errTaskClosed
	}
	// The checklist is part of the submitted work: frozen while in review.
	if cur.Status == StatusReview {
		return errTaskInReview
	}
	return requireProjectOpen(ctx, qq, p.TenantID, cur.ProjectID)
}

// CreateItem adds a checklist item (idempotent, audited). position nil =
// after the last item.
func (s *Service) CreateItem(ctx context.Context, taskID uuid.UUID, title string, position *int32) (ChecklistItem, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return ChecklistItem{}, err
	}
	var it ChecklistItem
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockOpenTask(ctx, qq, p, taskID); err != nil {
			return err
		}
		st, err := qq.TaskChecklistStats(ctx, q.TaskChecklistStatsParams{TenantID: p.TenantID, TaskID: taskID})
		if err != nil {
			return err
		}
		if st.Total >= MaxChecklistItems {
			return errChecklistLimit
		}
		pos := min(st.NextPosition, MaxItemPosition)
		if position != nil {
			pos = *position
		}
		r, err := qq.CreateChecklistItem(ctx, q.CreateChecklistItemParams{TenantID: p.TenantID, TaskID: taskID, Title: title, Position: pos})
		if err != nil {
			return err
		}
		it = itemFrom(q.ListTaskChecklistRow(r))
		return audit.Record(ctx, tx, audit.Event{Action: "checklist_item.create", EntityType: audit.EntityChecklistItem, EntityID: r.ID,
			After: itemFields(it)})
	})
	return it, err
}

// ItemPatch is a validated updateChecklistItem body.
type ItemPatch struct {
	Title    *string
	Done     *bool
	Position *int32
}

// UpdateItem renames, reorders or ticks an item (If-Match on the item
// version; audited). Ticking records done_at/done_by (J-S4).
func (s *Service) UpdateItem(ctx context.Context, taskID, itemID uuid.UUID, version int32, in ItemPatch) (ChecklistItem, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return ChecklistItem{}, err
	}
	var it ChecklistItem
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockOpenTask(ctx, qq, p, taskID); err != nil {
			return err
		}
		cur, err := qq.GetChecklistItem(ctx, q.GetChecklistItemParams{TenantID: p.TenantID, TaskID: taskID, ID: itemID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if cur.Version != version {
			return ErrVersionMismatch
		}
		m := q.UpdateChecklistItemParams{TenantID: p.TenantID, TaskID: taskID, ID: itemID, Version: version, ActorID: p.UserID,
			Title: cur.Title, Position: cur.Position, IsDone: cur.IsDone}
		if in.Title != nil {
			m.Title = *in.Title
		}
		if in.Position != nil {
			m.Position = *in.Position
		}
		if in.Done != nil {
			m.IsDone = *in.Done
		}
		r, err := qq.UpdateChecklistItem(ctx, m)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrVersionMismatch
		}
		if err != nil {
			return err
		}
		it = itemFrom(q.ListTaskChecklistRow(r))
		return audit.Record(ctx, tx, audit.Event{Action: "checklist_item.update", EntityType: audit.EntityChecklistItem, EntityID: itemID,
			Before: itemFields(itemFrom(q.ListTaskChecklistRow(cur))), After: itemFields(it)})
	})
	return it, err
}

// DeleteItem deletes an item (optional If-Match; audited).
func (s *Service) DeleteItem(ctx context.Context, taskID, itemID uuid.UUID, version int32, checkVersion bool) error {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := lockOpenTask(ctx, qq, p, taskID); err != nil {
			return err
		}
		cur, err := qq.GetChecklistItem(ctx, q.GetChecklistItemParams{TenantID: p.TenantID, TaskID: taskID, ID: itemID})
		if err != nil {
			return notFoundIfNoRows(err)
		}
		if checkVersion && cur.Version != version {
			return ErrVersionMismatch
		}
		if _, err := qq.DeleteChecklistItem(ctx, q.DeleteChecklistItemParams{TenantID: p.TenantID, TaskID: taskID, ID: itemID, Version: cur.Version}); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrVersionMismatch
			}
			return err
		}
		return audit.Record(ctx, tx, audit.Event{Action: "checklist_item.delete", EntityType: audit.EntityChecklistItem, EntityID: itemID,
			Before: itemFields(itemFrom(q.ListTaskChecklistRow(cur)))})
	})
}
