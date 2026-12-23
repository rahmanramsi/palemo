package tasks

import (
	"context"
	"encoding/json/v2"
	"errors"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

var errUndoAlone = ruleErr(apperr.ErrValidation, httpx.CodeValidation, "undo_context_change",
	"Undo of a project or KPI change can’t be combined with review_required or parent_task_id.")

const auditBoardColumn = "board_column_id"

type contextMove struct {
	at     pgtype.Timestamptz
	column *uuid.UUID
}

func auditID(m map[string]any, key string, unchanged *uuid.UUID) (*uuid.UUID, error) {
	v, ok := m[key]
	if !ok {
		return unchanged, nil
	}
	s, ok := v.(string)
	if !ok {
		return nil, nil
	}
	id, err := uuid.Parse(s)
	if err != nil {
		return nil, err
	}
	return &id, nil
}

func auditFields(raw []byte) (map[string]any, error) {
	m := map[string]any{}
	if len(raw) == 0 {
		return m, nil
	}
	return m, json.Unmarshal(raw, &m)
}

func ownLastMove(ctx context.Context, qq *q.Queries, p authz.Principal, cur q.LockTaskRow, kpiID, projectID *uuid.UUID) (*contextMove, error) {
	ev, err := qq.LatestTaskUpdateEvent(ctx, q.LatestTaskUpdateEventParams{TenantID: p.TenantID, TaskID: &cur.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrVersionMismatch
	}
	if err != nil {
		return nil, err
	}
	before, err := auditFields(ev.Before)
	if err != nil {
		return nil, err
	}
	after, err := auditFields(ev.After)
	if err != nil {
		return nil, err
	}
	version, _ := after["version"].(float64)
	if ev.ActorID == nil || *ev.ActorID != p.UserID || version != float64(cur.Version) {
		return nil, ErrVersionMismatch
	}
	oldKpi, err := auditID(before, "kpi_id", cur.KpiID)
	if err != nil {
		return nil, err
	}
	oldProject, err := auditID(before, "project_id", cur.ProjectID)
	if err != nil {
		return nil, err
	}
	moved := !sameID(oldKpi, cur.KpiID) || !sameID(oldProject, cur.ProjectID)
	if !moved || !sameID(oldKpi, kpiID) || !sameID(oldProject, projectID) {
		return nil, ErrVersionMismatch
	}
	column, err := auditID(before, auditBoardColumn, nil)
	if err != nil {
		return nil, err
	}
	return &contextMove{at: ev.CreatedAt, column: column}, nil
}

func (m *contextMove) restoreColumn(ctx context.Context, qq *q.Queries, tenantID, taskID uuid.UUID) error {
	if m.column == nil {
		return nil
	}
	_, err := qq.RestoreTaskBoardColumns(ctx, q.RestoreTaskBoardColumnsParams{TenantID: tenantID,
		TaskIds: []uuid.UUID{taskID}, ColumnIds: []uuid.UUID{*m.column}})
	return err
}

func (m *contextMove) restoreSubtasks(ctx context.Context, qq *q.Queries, p authz.Principal, parentID uuid.UUID) (map[uuid.UUID]uuid.UUID, error) {
	rows, err := qq.SubtasksUnchangedSinceMove(ctx, q.SubtasksUnchangedSinceMoveParams{TenantID: p.TenantID, ParentID: &parentID,
		ActorID: &p.UserID, MovedAt: m.at})
	if err != nil {
		return nil, err
	}
	columns := make(map[uuid.UUID]uuid.UUID, len(rows))
	for _, r := range rows {
		before, err := auditFields(r.Before)
		if err != nil {
			return nil, err
		}
		column, err := auditID(before, auditBoardColumn, nil)
		if err != nil {
			return nil, err
		}
		if column != nil {
			columns[r.ID] = *column
		}
	}
	return columns, nil
}
