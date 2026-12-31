package tasks

import (
	"context"
	"slices"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	boardOrder        = "board_rank_id"
	MaxBoardLanes     = 12
	MaxBoardLaneLimit = 50
)

type BoardLane struct {
	Status   string
	ColumnID *uuid.UUID
	Page     pagination.Page[Task]
}

func cursorFilters(f ListFilter, today time.Time) pagination.Filters {
	filters := pagination.Filters{
		"division_id": f.DivisionID.String(), "kpi_id": optID(f.KpiID), "project_id": optID(f.ProjectID),
		"assignee_id": optID(f.AssigneeID),
	}
	if len(f.Statuses) > 0 {
		filters["status"] = statusKey(f.Statuses)
	}
	if f.NoProject {
		filters["no_project"] = "true"
	}
	if f.Standalone != nil {
		filters["standalone"] = strconv.FormatBool(*f.Standalone)
	}
	if f.Q != nil {
		filters["q"] = *f.Q
	}
	if f.Overdue {
		filters["overdue"] = "true"
		filters["due_to"] = dueKey(overdueTo(today))
	}
	if f.Open {
		filters["open"] = "true"
	}
	if f.LabelID != nil {
		filters["label_id"] = f.LabelID.String()
	}
	if f.Archived != nil {
		filters["archived"] = strconv.FormatBool(*f.Archived)
	}
	if f.ColumnID != nil {
		filters["board_column_id"] = f.ColumnID.String()
	}
	if f.Unassigned {
		filters["unassigned"] = "true"
	}
	if f.Range != nil {
		filters["range_from"], filters["range_to"] = dueKey(pgDate(f.Range.From)), dueKey(pgDate(f.Range.To))
		filters["include_subtasks"] = strconv.FormatBool(f.IncludeSubtasks)
	}
	if f.ParentID != nil {
		filters["parent_id"] = f.ParentID.String()
	}
	if f.Followed {
		filters["followed"] = "true"
	}
	if f.Due != "" {
		dueFrom, windowTo := dueWindow(f.Due, pgDate(today))
		filters["due"] = f.Due
		filters["due_from"] = dueKey(dueFrom)
		filters["due_window_to"] = dueKey(windowTo)
	}
	return filters
}

func rankKeyset(ctx context.Context, qq *q.Queries, a filterArgs, statuses []string, col boardColumnFilter, archived *bool) (func(taskRow) ([]string, uuid.UUID), pagination.KeysetFetch[taskRow]) {
	key := func(r taskRow) ([]string, uuid.UUID) { return []string{r.BoardRank}, r.ID }
	byArchived, onlyArchived := archived != nil, archived != nil && *archived
	fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
		rank := ""
		if after != nil {
			if len(after) != 1 {
				return nil, pagination.ErrInvalidCursor
			}
			rank = after[0]
		}
		if backward {
			rs, err := qq.ListTasksByRankBefore(ctx, q.ListTasksByRankBeforeParams{TenantID: a.TenantID,
				Statuses: statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
				DivisionID: a.DivisionID, ByKpi: a.ByKpi, KpiID: a.KpiID,
				ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone, Standalone: a.Standalone,
				OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
				ByColumn: col.by, ColumnID: col.id, DefaultColumnID: col.defaultID, ByArchived: byArchived, Archived: onlyArchived,
				ByLabel: a.ByLabel, LabelID: a.LabelID, ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
				Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo,
				BeforeRank: rank, BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListTasksByRankBeforeRow) taskRow { return taskRow(r) }), err
		}
		rs, err := qq.ListTasksByRank(ctx, q.ListTasksByRankParams{TenantID: a.TenantID,
			Statuses: statuses, OnlyOpen: a.OnlyOpen, ByIds: a.ByIds, MatchIds: a.MatchIds, ByText: a.ByText, Q: a.Q,
			DivisionID: a.DivisionID, ByKpi: a.ByKpi, KpiID: a.KpiID,
			ByProject: a.ByProject, ProjectID: a.ProjectID, NoProject: a.NoProject, ByStandalone: a.ByStandalone, Standalone: a.Standalone,
			OpenWork: a.OpenWork, ByAssignee: a.ByAssignee, AssigneeID: a.AssigneeID,
			ByColumn: col.by, ColumnID: col.id, DefaultColumnID: col.defaultID, ByArchived: byArchived, Archived: onlyArchived,
			ByLabel: a.ByLabel, LabelID: a.LabelID, ByFollowed: a.ByFollowed, FollowerID: a.FollowerID,
			Unassigned: a.Unassigned, DueFrom: a.DueFrom, DueTo: a.DueTo,
			AfterRank: rank, AfterID: id, RowLimit: limit})
		return convRows(rs, func(r q.ListTasksByRankRow) taskRow { return taskRow(r) }), err
	}
	return key, fetch
}

func laneFilter(f ListFilter, status string) ListFilter {
	f.Board, f.Sort = true, SortBoard
	if status == StatusDone || status == StatusRejected {
		shown := false
		f.Open, f.Archived = false, &shown
	}
	return f
}

func (s *Service) Board(ctx context.Context, f ListFilter, columnIDs []uuid.UUID, limit int) ([]BoardLane, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return nil, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok || sc.DivisionID != f.DivisionID {
		return nil, apperr.ErrNotFound
	}
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{DivisionID: sc.DivisionID}); err != nil {
		return nil, err
	}
	today := s.Today()
	var lanes []BoardLane
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, f.DivisionID); err != nil {
			return err
		}
		ts, err := resolveSearch(ctx, qq, p.TenantID, f.DivisionID, f.Q, false)
		if err != nil {
			return err
		}
		if f.Followed {
			if ts, err = followedCandidates(ctx, qq, p.TenantID, f.DivisionID, p.UserID, ts); err != nil {
				return err
			}
		}
		columns, err := laneColumns(ctx, qq, p.TenantID, f, columnIDs)
		if err != nil {
			return err
		}
		var shown []Task
		for _, col := range columns {
			lane := laneFilter(f, col.status)
			lane.Statuses = nil
			out := BoardLane{Status: col.status}
			if col.by {
				lane.ColumnID, out.ColumnID = &col.id, &col.id
			} else {
				lane.Statuses = []string{col.status}
			}
			key, fetch := rankKeyset(ctx, qq, listArgs(lane, p, f.DivisionID, ts, today), []string{col.status}, col, lane.Archived)
			page, err := pagination.Keyset(nil, limit, pagination.FilterHash("tasks:"+boardOrder, cursorFilters(lane, today)), key, nil, fetch)
			if err != nil {
				return err
			}
			out.Page = pagination.MapPage(page, s.taskFrom)
			shown = append(shown, out.Page.Items...)
			lanes = append(lanes, out)
		}
		if err := s.attachAssignees(ctx, qq, p.TenantID, shown); err != nil {
			return err
		}
		for i := range lanes {
			n := len(lanes[i].Page.Items)
			lanes[i].Page.Items, shown = shown[:n:n], shown[n:]
		}
		return nil
	})
	return lanes, err
}

func laneColumns(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, f ListFilter, ids []uuid.UUID) ([]boardColumnFilter, error) {
	out := make([]boardColumnFilter, 0, len(f.Statuses)+len(ids))
	for _, status := range f.Statuses {
		out = append(out, boardColumnFilter{status: status})
	}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := qq.GetBoardColumns(ctx, q.GetBoardColumnsParams{TenantID: tenantID, Ids: ids})
	if err != nil {
		return nil, err
	}
	for _, id := range ids {
		i := slices.IndexFunc(rows, func(c q.GetBoardColumnsRow) bool { return c.ID == id })
		if i < 0 || f.ProjectID == nil || rows[i].ProjectID != *f.ProjectID {
			return nil, fieldNotFound("board_column_id")
		}
		out = append(out, columnFilter(rows[i].ID, rows[i].Category, rows[i].IsDefault.Bool))
	}
	return out, nil
}

func columnFilter(id uuid.UUID, category string, isDefault bool) boardColumnFilter {
	f := boardColumnFilter{by: true, id: id, defaultID: uuid.Nil(), status: category}
	if isDefault {
		f.defaultID = id
	}
	return f
}
