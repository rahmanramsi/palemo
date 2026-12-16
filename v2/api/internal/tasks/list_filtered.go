package tasks

import (
	"context"
	"strconv"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

const (
	SortBoard  = "board"
	SortDue    = "due"
	SortNewest = "newest"
	SortTitle  = "title"
	DueNone    = "none"
)

type filterArgs struct {
	TenantID     uuid.UUID
	HideArchived bool
	Statuses     []string
	ByIds        bool
	MatchIds     []uuid.UUID
	ByText       bool
	Q            string
	ByDivision   bool
	DivisionIds  []uuid.UUID
	ByKpi        bool
	KpiID        *uuid.UUID
	ByProject    bool
	ProjectID    *uuid.UUID
	ByStandalone bool
	Standalone   bool
	OpenWork     bool
	ByAssignee   bool
	AssigneeID   *uuid.UUID
	Unassigned   bool
	DueFrom      pgtype.Date
	DueTo        pgtype.Date
	ByLabel      bool
	LabelID      *uuid.UUID
}

func filteredOrder(f ListFilter) string {
	switch {
	case f.Sort == SortNewest:
		return "newest_id"
	case f.Sort == SortTitle:
		return "title_id"
	case f.Sort == SortDue:
		return "due_id"
	case f.KpiID != nil:
		return "kpi_position_id"
	case f.ProjectID != nil && !f.Open:
		return "project_position_id"
	}
	return "due_id"
}

func needsFilteredQuery(f ListFilter) bool {
	return f.Sort != "" || f.Unassigned || f.Due != "" || (f.ProjectID != nil && f.Open)
}

func filteredKeyset(ctx context.Context, tx q.DBTX, order string, a filterArgs) (func(r taskRow) ([]string, uuid.UUID), pagination.KeysetResolve, pagination.KeysetFetch[taskRow]) {
	switch order {
	case "newest_id":
		newestFirst := pagination.Sort{Key: "created_at", Desc: true}
		key := func(r taskRow) ([]string, uuid.UUID) { return []string{pagination.TimeValue(r.CreatedAt)}, r.ID }
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			shape := newestFirst.ShapeOf(after == nil, backward)
			at, err := pagination.TimeBound(after, shape)
			if err != nil {
				return nil, err
			}
			if shape == pagination.After {
				rs, err := q.New(tx).ListTasksFilteredNewestAfter(ctx, newestAfterArgs(a, at, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredNewestAfterRow) taskRow { return taskRow(r) }), err
			}
			rs, err := q.New(tx).ListTasksFilteredNewest(ctx, newestArgs(a, at, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredNewestRow) taskRow { return taskRow(r) }), err
		}
		return key, nil, fetch
	case "title_id":
		key := func(r taskRow) ([]string, uuid.UUID) { return nil, r.ID }
		resolve := func(id uuid.UUID) ([]string, error) {
			k, err := q.New(tx).TaskTitleSortKey(ctx, q.TaskTitleSortKeyParams{TenantID: a.TenantID, ID: id, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds})
			if err != nil {
				return nil, pagination.ErrInvalidCursor
			}
			return []string{k}, nil
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			title, err := pagination.NameBound(after)
			if err != nil {
				return nil, err
			}
			if backward {
				rs, err := q.New(tx).ListTasksFilteredByTitleBefore(ctx, titleBeforeArgs(a, title, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByTitleBeforeRow) taskRow { return taskRow(r) }), err
			}
			rs, err := q.New(tx).ListTasksFilteredByTitle(ctx, titleArgs(a, title, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByTitleRow) taskRow { return taskRow(r) }), err
		}
		return key, resolve, fetch
	case "kpi_position_id", "project_position_id":
		key := func(r taskRow) ([]string, uuid.UUID) { return []string{strconv.Itoa(int(r.Position))}, r.ID }
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			pos := int64(-1)
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				var err error
				if pos, err = parseInt(after[0], 32); err != nil {
					return nil, err
				}
			}
			if backward {
				rs, err := q.New(tx).ListTasksFilteredByPositionBefore(ctx, positionBeforeArgs(a, int32(pos), id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByPositionBeforeRow) taskRow { return taskRow(r) }), err
			}
			rs, err := q.New(tx).ListTasksFilteredByPosition(ctx, positionArgs(a, int32(pos), id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByPositionRow) taskRow { return taskRow(r) }), err
		}
		return key, nil, fetch
	}
	key := func(r taskRow) ([]string, uuid.UUID) { return []string{dueKey(r.DueDate)}, r.ID }
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
		d := negInf
		if after != nil {
			if len(after) != 1 {
				return nil, pagination.ErrInvalidCursor
			}
			var err error
			if d, err = parseDueKey(after[0]); err != nil {
				return nil, err
			}
		}
		if backward {
			rs, err := q.New(tx).ListTasksFilteredByDueBefore(ctx, dueBeforeArgs(a, d, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByDueBeforeRow) taskRow { return taskRow(r) }), err
		}
		rs, err := q.New(tx).ListTasksFilteredByDue(ctx, dueArgs(a, d, id, limit))
		return convRows(rs, func(r q.ListTasksFilteredByDueRow) taskRow { return taskRow(r) }), err
	}
	return key, nil, fetch
}

func dueArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksFilteredByDueParams {
	return q.ListTasksFilteredByDueParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		AfterDue: d, AfterID: id, RowLimit: limit}
}

func dueBeforeArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksFilteredByDueBeforeParams {
	return q.ListTasksFilteredByDueBeforeParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		BeforeDue: d, BeforeID: id, RowLimit: limit}
}

func positionArgs(a filterArgs, pos int32, id uuid.UUID, limit int32) q.ListTasksFilteredByPositionParams {
	return q.ListTasksFilteredByPositionParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		AfterPosition: pos, AfterID: id, RowLimit: limit}
}

func positionBeforeArgs(a filterArgs, pos int32, id uuid.UUID, limit int32) q.ListTasksFilteredByPositionBeforeParams {
	return q.ListTasksFilteredByPositionBeforeParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		BeforePosition: pos, BeforeID: id, RowLimit: limit}
}

func newestArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredNewestParams {
	return q.ListTasksFilteredNewestParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func newestAfterArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredNewestAfterParams {
	return q.ListTasksFilteredNewestAfterParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func titleArgs(a filterArgs, title string, id uuid.UUID, limit int32) q.ListTasksFilteredByTitleParams {
	return q.ListTasksFilteredByTitleParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		AfterTitle: title, AfterID: id, RowLimit: limit}
}

func titleBeforeArgs(a filterArgs, title string, id uuid.UUID, limit int32) q.ListTasksFilteredByTitleBeforeParams {
	return q.ListTasksFilteredByTitleBeforeParams{TenantID: a.TenantID, HideArchived: a.HideArchived, Statuses: a.Statuses,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, ByDivision: a.ByDivision, DivisionIds: a.DivisionIds,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		BeforeTitle: title, BeforeID: id, RowLimit: limit}
}

func dueWindow(due string, today pgtype.Date) (pgtype.Date, pgtype.Date) {
	if due == DueNone {
		return posInf, posInf
	}
	return dueRange(due, today.Time)
}

func onlyOpen(statuses []string) []string {
	out := make([]string, 0, len(statuses))
	for _, st := range statuses {
		for _, o := range openStatuses {
			if st == o {
				out = append(out, st)
			}
		}
	}
	return out
}
