package tasks

import (
	"context"
	"strconv"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	SortBoard    = "board"
	SortDue      = "due"
	SortNewest   = "newest"
	SortTitle    = "title"
	SortUpdated  = "updated"
	SortPriority = "priority"
	SortStatus   = "status"
	DueNone      = "none"
)

type filterArgs struct {
	TenantID     uuid.UUID
	Statuses     []string
	OnlyOpen     bool
	ByIds        bool
	MatchIds     []uuid.UUID
	ByText       bool
	Q            string
	DivisionID   uuid.UUID
	ByKpi        bool
	KpiID        *uuid.UUID
	ByProject    bool
	NoProject    bool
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
	ByFollowed   bool
	FollowerID   *uuid.UUID
	ByParent     bool
	ParentID     *uuid.UUID
	RangeFrom    pgtype.Date
	RangeTo      pgtype.Date

	IncludeSubtasks bool
}

func filteredOrder(f ListFilter) string {
	switch {
	case f.Sort == SortNewest:
		return "newest_id"
	case f.Sort == SortTitle:
		return "title_id"
	case f.Sort == SortDue:
		return "due_id"
	case f.Sort == SortUpdated:
		return "updated_id"
	case f.Sort == SortPriority:
		return "priority_id"
	case f.Sort == SortStatus:
		return "status_id"
	case f.KpiID != nil:
		return "kpi_position_id"
	case f.ProjectID != nil && !f.Open:
		return "project_position_id"
	}
	return "due_id"
}

func needsFilteredQuery(f ListFilter) bool {
	return f.Sort != "" || f.Unassigned || f.Due != "" || f.Followed || (f.ProjectID != nil && f.Open) ||
		len(f.Statuses) > 1 || f.NoProject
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
			k, err := q.New(tx).TaskTitleSortKey(ctx, q.TaskTitleSortKeyParams{TenantID: a.TenantID, ID: id, DivisionID: a.DivisionID})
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
	case "updated_id":
		recentFirst := pagination.Sort{Key: "updated_at", Desc: true}
		key := func(r taskRow) ([]string, uuid.UUID) { return []string{pagination.TimeValue(r.UpdatedAt)}, r.ID }
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			shape := recentFirst.ShapeOf(after == nil, backward)
			at, err := pagination.TimeBound(after, shape)
			if err != nil {
				return nil, err
			}
			if shape == pagination.After {
				rs, err := q.New(tx).ListTasksFilteredByUpdatedAfter(ctx, updatedAfterArgs(a, at, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByUpdatedAfterRow) taskRow { return taskRow(r) }), err
			}
			rs, err := q.New(tx).ListTasksFilteredByUpdated(ctx, updatedArgs(a, at, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByUpdatedRow) taskRow { return taskRow(r) }), err
		}
		return key, nil, fetch
	case "priority_id", "status_id":
		byStatus := order == "status_id"
		key := func(r taskRow) ([]string, uuid.UUID) {
			if byStatus {
				return []string{strconv.Itoa(statusRank(r.Status))}, r.ID
			}
			return []string{strconv.Itoa(int(r.PriorityRank))}, r.ID
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			rank := int64(-1)
			if after != nil {
				if len(after) != 1 {
					return nil, pagination.ErrInvalidCursor
				}
				var err error
				if rank, err = parseInt(after[0], 16); err != nil {
					return nil, err
				}
			}
			r16 := int16(rank)
			switch {
			case byStatus && backward:
				rs, err := q.New(tx).ListTasksFilteredByStatusBefore(ctx, statusBeforeArgs(a, r16, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByStatusBeforeRow) taskRow { return taskRow(r) }), err
			case byStatus:
				rs, err := q.New(tx).ListTasksFilteredByStatus(ctx, statusArgs(a, r16, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByStatusRow) taskRow { return taskRow(r) }), err
			case backward:
				rs, err := q.New(tx).ListTasksFilteredByPriorityBefore(ctx, priorityBeforeArgs(a, r16, id, limit))
				return convRows(rs, func(r q.ListTasksFilteredByPriorityBeforeRow) taskRow { return taskRow(r) }), err
			}
			rs, err := q.New(tx).ListTasksFilteredByPriority(ctx, priorityArgs(a, r16, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByPriorityRow) taskRow { return taskRow(r) }), err
		}
		return key, nil, fetch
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
		switch {
		case order == orderRange && backward:
			rs, err := q.New(tx).ListTasksInRangeBefore(ctx, rangeBeforeArgs(a, d, id, limit))
			return convRows(rs, func(r q.ListTasksInRangeBeforeRow) taskRow { return taskRow(r) }), err
		case order == orderRange:
			rs, err := q.New(tx).ListTasksInRange(ctx, rangeArgs(a, d, id, limit))
			return convRows(rs, func(r q.ListTasksInRangeRow) taskRow { return taskRow(r) }), err
		case backward:
			rs, err := q.New(tx).ListTasksFilteredByDueBefore(ctx, dueBeforeArgs(a, d, id, limit))
			return convRows(rs, func(r q.ListTasksFilteredByDueBeforeRow) taskRow { return taskRow(r) }), err
		}
		rs, err := q.New(tx).ListTasksFilteredByDue(ctx, dueArgs(a, d, id, limit))
		return convRows(rs, func(r q.ListTasksFilteredByDueRow) taskRow { return taskRow(r) }), err
	}
	return key, nil, fetch
}

func dueArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksFilteredByDueParams {
	return q.ListTasksFilteredByDueParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		AfterDue: d, AfterID: id, RowLimit: limit}
}

func dueBeforeArgs(a filterArgs, d pgtype.Date, id uuid.UUID, limit int32) q.ListTasksFilteredByDueBeforeParams {
	return q.ListTasksFilteredByDueBeforeParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BeforeDue: d, BeforeID: id, RowLimit: limit}
}

func positionArgs(a filterArgs, pos int32, id uuid.UUID, limit int32) q.ListTasksFilteredByPositionParams {
	return q.ListTasksFilteredByPositionParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		AfterPosition: pos, AfterID: id, RowLimit: limit}
}

func positionBeforeArgs(a filterArgs, pos int32, id uuid.UUID, limit int32) q.ListTasksFilteredByPositionBeforeParams {
	return q.ListTasksFilteredByPositionBeforeParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BeforePosition: pos, BeforeID: id, RowLimit: limit}
}

func newestArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredNewestParams {
	return q.ListTasksFilteredNewestParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func newestAfterArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredNewestAfterParams {
	return q.ListTasksFilteredNewestAfterParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func titleArgs(a filterArgs, title string, id uuid.UUID, limit int32) q.ListTasksFilteredByTitleParams {
	return q.ListTasksFilteredByTitleParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		AfterTitle: title, AfterID: id, RowLimit: limit}
}

func titleBeforeArgs(a filterArgs, title string, id uuid.UUID, limit int32) q.ListTasksFilteredByTitleBeforeParams {
	return q.ListTasksFilteredByTitleBeforeParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BeforeTitle: title, BeforeID: id, RowLimit: limit}
}

func updatedArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredByUpdatedParams {
	return q.ListTasksFilteredByUpdatedParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func updatedAfterArgs(a filterArgs, at pgtype.Timestamptz, id uuid.UUID, limit int32) q.ListTasksFilteredByUpdatedAfterParams {
	return q.ListTasksFilteredByUpdatedAfterParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BoundAt: at, BoundID: id, RowLimit: limit}
}

func priorityArgs(a filterArgs, rank int16, id uuid.UUID, limit int32) q.ListTasksFilteredByPriorityParams {
	return q.ListTasksFilteredByPriorityParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		AfterPriority: rank, AfterID: id, RowLimit: limit}
}

func priorityBeforeArgs(a filterArgs, rank int16, id uuid.UUID, limit int32) q.ListTasksFilteredByPriorityBeforeParams {
	return q.ListTasksFilteredByPriorityBeforeParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BeforePriority: rank, BeforeID: id, RowLimit: limit}
}

func statusArgs(a filterArgs, rank int16, id uuid.UUID, limit int32) q.ListTasksFilteredByStatusParams {
	return q.ListTasksFilteredByStatusParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		AfterStatusRank: rank, AfterID: id, RowLimit: limit}
}

func statusBeforeArgs(a filterArgs, rank int16, id uuid.UUID, limit int32) q.ListTasksFilteredByStatusBeforeParams {
	return q.ListTasksFilteredByStatusBeforeParams{TenantID: a.TenantID, Statuses: a.Statuses, OnlyOpen: a.OnlyOpen,
		ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q, DivisionID: a.DivisionID,
		ByKpi: a.ByKpi, KpiID: a.KpiID, ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone,
		Standalone: a.Standalone, OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
		Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo, ByLabel: a.ByLabel, LabelID: a.LabelID,
		ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
		ByParent: a.ByParent, ParentID: a.ParentID,
		BeforeStatusRank: rank, BeforeID: id, RowLimit: limit}
}

func dueWindow(due string, today pgtype.Date) (pgtype.Date, pgtype.Date) {
	if due == DueNone {
		return posInf, posInf
	}
	return dueRange(due, today.Time)
}
