package activity

import (
	"context"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

func taskScope(ctx context.Context, tx pgx.Tx, p authz.Principal, id uuid.UUID) (*scope, error) {
	qq := q.New(tx)
	t, err := qq.ActivityTask(ctx, q.ActivityTaskParams{TenantID: p.TenantID, ID: id})
	if err != nil {
		return nil, notFoundIfNoRows(err)
	}
	if err := authz.Require(ctx, authz.ActionTaskRead, authz.Resource{DivisionID: t.DivisionID,
		IsAssignee: t.AssigneeID != nil && *t.AssigneeID == p.UserID, IsCreator: t.CreatedBy == p.UserID}); err != nil {
		return nil, err
	}
	sc := newScope()
	sc.add(audit.EntityTask, t.ID, strPtr(t.Title))
	children, err := qq.ActivityTaskChildren(ctx, q.ActivityTaskChildrenParams{TenantID: p.TenantID, TaskID: id, RowLimit: maxChildren})
	if err != nil {
		return nil, err
	}
	for _, c := range children {
		sc.add(c.EntityType, c.EntityID, strPtr(c.Name))
	}
	return sc, nil
}

const reorderAction = "task.reorder"

func TaskEventsBefore(ctx context.Context, tx pgx.Tx, p authz.Principal, taskID uuid.UUID, at pgtype.Timestamptz, id uuid.UUID, limit int32) ([]Entry, error) {
	sc, err := taskScope(ctx, tx, p, taskID)
	if err != nil {
		return nil, err
	}
	rows, err := q.New(tx).ListRecordActivity(ctx, q.ListRecordActivityParams{TenantID: p.TenantID, EntityTypes: sc.types,
		EntityIds: sc.ids, AfterAt: at, AfterID: id, RowLimit: limit, HiddenActions: append(sc.hiddenActions(), reorderAction)})
	if err != nil {
		return nil, err
	}
	out := make([]Entry, 0, len(rows))
	for _, r := range rows {
		out = append(out, entryFrom(r, sc))
	}
	return out, nil
}

func ResolveNames(ctx context.Context, tx pgx.Tx, p authz.Principal, entries []Entry) error {
	return nameRefs(ctx, q.New(tx), p, entries)
}
