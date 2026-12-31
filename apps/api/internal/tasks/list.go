package tasks

import (
	"context"
	"errors"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/pagination"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	MaxQuery           = 200
	SearchCandidateCap = 1000
)

type titleSearch struct {
	q     string
	byIDs bool
	text  bool
	ids   []uuid.UUID
}

func resolveSearch(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, query *string, withSubtasks bool) (titleSearch, error) {
	if query == nil {
		return titleSearch{}, nil
	}
	if id, matched, err := keyMatch(ctx, qq, tenantID, divisionID, *query); err != nil || matched {
		ids := []uuid.UUID{}
		if id != nil {
			ids = append(ids, *id)
		}
		return titleSearch{q: *query, byIDs: true, ids: ids}, err
	}
	if withSubtasks {
		return titleSearch{q: *query, text: true}, nil
	}
	ids, err := qq.TaskSearchIDs(ctx, q.TaskSearchIDsParams{Q: *query, Cap: SearchCandidateCap, TenantID: tenantID})
	if err != nil {
		return titleSearch{}, err
	}
	if len(ids) >= SearchCandidateCap {
		return titleSearch{q: *query, text: true}, nil
	}
	if ids == nil {
		ids = []uuid.UUID{}
	}
	return titleSearch{q: *query, byIDs: true, ids: ids}, nil
}

func keyMatch(ctx context.Context, qq *q.Queries, tenantID, divisionID uuid.UUID, text string) (*uuid.UUID, bool, error) {
	prefix, number, ok := tasknum.ParseKey(text)
	if !ok {
		return nil, false, nil
	}
	r, err := qq.TaskKeyInDivision(ctx, q.TaskKeyInDivisionParams{TaskPrefix: prefix, Number: number, TenantID: tenantID, DivisionID: divisionID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, false, apperr.ErrNotFound
	}
	if err != nil || !r.PrefixMatch {
		return nil, false, err
	}
	if r.TaskID == uuid.Nil() {
		return nil, true, nil
	}
	return &r.TaskID, true, nil
}

const (
	DueToday   = "today"
	DueOverdue = "overdue"
	DueWeek    = "week"
)

var (
	negInf = pgtype.Date{InfinityModifier: pgtype.NegativeInfinity, Valid: true}
	posInf = pgtype.Date{InfinityModifier: pgtype.Infinity, Valid: true}
)

func pgDate(t time.Time) pgtype.Date { return pgtype.Date{Time: t, Valid: true} }

func dueKey(d pgtype.Date) string {
	if !d.Valid || d.InfinityModifier != pgtype.Finite {
		return ""
	}
	return d.Time.Format(time.DateOnly)
}

func parseDueKey(s string) (pgtype.Date, error) {
	if s == "" {
		return posInf, nil
	}
	t, err := time.Parse(time.DateOnly, s)
	if err != nil {
		return pgtype.Date{}, pagination.ErrInvalidCursor
	}
	return pgDate(t), nil
}

func parseInt(s string, bits int) (int64, error) {
	n, err := strconv.ParseInt(s, 10, bits)
	if err != nil {
		return 0, pagination.ErrInvalidCursor
	}
	return n, nil
}

func dueRange(due string, today time.Time) (pgtype.Date, pgtype.Date) {
	switch due {
	case DueToday:
		return pgDate(today), pgDate(today)
	case DueOverdue:
		return negInf, pgDate(today.AddDate(0, 0, -1))
	case DueWeek:
		wd := (int(today.Weekday()) + 6) % 7
		mon := today.AddDate(0, 0, -wd)
		return pgDate(mon), pgDate(mon.AddDate(0, 0, 6))
	}
	return negInf, posInf
}

var allStatuses = []string{StatusBacklog, StatusTodo, StatusInProgress, StatusReview, StatusBlocked, StatusDone, StatusRejected}

type ListFilter struct {
	DivisionID uuid.UUID
	KpiID      *uuid.UUID
	ProjectID  *uuid.UUID
	AssigneeID *uuid.UUID
	Statuses   []string
	NoProject  bool
	Standalone *bool
	Q          *string
	Overdue    bool
	Open       bool
	Board      bool
	LabelID    *uuid.UUID
	Archived   *bool
	ColumnID   *uuid.UUID
	Sort       string
	Unassigned bool
	Due        string
	Followed   bool
	ParentID   *uuid.UUID
	Range      *DateRange

	IncludeSubtasks bool
}

func optID(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}

func (s *Service) List(ctx context.Context, f ListFilter, lq org.ListQuery) (pagination.Page[Task], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Task]{}, err
	}
	sc, ok := authz.ScopeFrom(ctx)
	if !ok || sc.DivisionID != f.DivisionID {
		return pagination.Page[Task]{}, apperr.ErrNotFound
	}
	divisionID := sc.DivisionID
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{DivisionID: divisionID}); err != nil {
		return pagination.Page[Task]{}, err
	}
	if f.ParentID != nil && f.Sort == "" {
		return s.listChildren(ctx, p, divisionID, *f.ParentID, f.Statuses, lq)
	}
	order := "due_id"
	switch {
	case f.Range != nil:
		order = orderRange
	case f.Board:
		order = "board_rank_id"
	case needsFilteredQuery(f):
		order = filteredOrder(f)
	case f.KpiID != nil:
		order = "kpi_position_id"
	case f.ProjectID != nil:
		order = "project_position_id"
	}
	generic := !f.Board && (f.Range != nil || needsFilteredQuery(f))
	if generic {
		order = "filtered:" + order
	}
	filters := pagination.Filters{
		"division_id": divisionID.String(), "kpi_id": optID(f.KpiID), "project_id": optID(f.ProjectID),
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
	today := s.Today()
	dueTo := posInf
	if f.Overdue {
		dueTo = overdueTo(today)
		filters["overdue"] = "true"
		filters["due_to"] = dueKey(dueTo)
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
	var follower *uuid.UUID
	if f.Followed {
		filters["followed"] = "true"
		follower = &p.UserID
	}
	dueFrom, windowTo := negInf, posInf
	if f.Due != "" {
		dueFrom, windowTo = dueWindow(f.Due, pgDate(today))
		filters["due"] = f.Due
		filters["due_from"] = dueKey(dueFrom)
		filters["due_window_to"] = dueKey(windowTo)
	}
	fh := pagination.FilterHash("tasks:"+order, filters)
	empty := (f.KpiID != nil && f.ProjectID != nil) ||
		(f.Standalone != nil && *f.Standalone && (f.KpiID != nil || f.ProjectID != nil))
	var status pgtype.Text
	if len(f.Statuses) == 1 {
		status = pgtype.Text{String: f.Statuses[0], Valid: true}
	}
	filtered := f.AssigneeID != nil || len(f.Statuses) > 0 || f.Standalone != nil || f.Overdue || f.Open
	openWork := f.Overdue || f.Open
	standalone := f.Standalone != nil && *f.Standalone
	onlyOpen := openWork || f.Due == DueOverdue
	statuses := allStatuses
	if len(f.Statuses) > 0 {
		statuses = f.Statuses
	}
	var out pagination.Page[Task]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		if f.ParentID != nil {
			visible, err := s.visibleParent(ctx, qq, p, *f.ParentID, divisionID)
			if err != nil {
				return err
			}
			empty = empty || !visible
		}
		if empty {
			out = pagination.Page[Task]{Items: []Task{}}
			_, err := pagination.Decode(lq.Cursor, fh)
			return err
		}
		ts, err := resolveSearch(ctx, qq, p.TenantID, divisionID, f.Q, f.IncludeSubtasks)
		if err != nil {
			return err
		}
		if f.LabelID != nil && order != "board_rank_id" && !generic {
			if ts, err = labelCandidates(ctx, qq, p.TenantID, *f.LabelID, ts); err != nil {
				return err
			}
		}
		if f.Followed && !f.IncludeSubtasks {
			if ts, err = followedCandidates(ctx, qq, p.TenantID, divisionID, p.UserID, ts); err != nil {
				return err
			}
		}
		col := boardColumnFilter{}
		if f.ColumnID != nil {
			if col, err = loadColumnFilter(ctx, qq, p.TenantID, *f.ColumnID, f.ProjectID); err != nil {
				return err
			}
			if !slices.Contains(statuses, col.status) {
				out = pagination.Page[Task]{Items: []Task{}}
				_, err := pagination.Decode(lq.Cursor, fh)
				return err
			}
			statuses = []string{col.status}
		}
		byArchived, archived := f.Archived != nil, f.Archived != nil && *f.Archived
		filtered := filtered || ts.text
		var key func(r taskRow) ([]string, uuid.UUID)
		var resolve pagination.KeysetResolve
		var fetch pagination.KeysetFetch[taskRow]
		if generic {
			key, resolve, fetch = filteredKeyset(ctx, tx, strings.TrimPrefix(order, "filtered:"), listArgs(f, p, divisionID, ts, today))
		}
		switch {
		case generic:
		case order == "board_rank_id":
			key = func(r taskRow) ([]string, uuid.UUID) { return []string{r.BoardRank}, r.ID }
			fetch = func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
				rank := ""
				if after != nil {
					if len(after) != 1 {
						return nil, pagination.ErrInvalidCursor
					}
					rank = after[0]
				}
				if backward {
					rs, err := qq.ListTasksByRankBefore(ctx, q.ListTasksByRankBeforeParams{TenantID: p.TenantID,
						Statuses: statuses, OnlyOpen: onlyOpen, ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q,
						DivisionID: divisionID, ByKpi: f.KpiID != nil, KpiID: f.KpiID,
						ByProject: f.ProjectID != nil, ProjectID: f.ProjectID, NoProject: f.NoProject, ByStandalone: f.Standalone != nil, Standalone: standalone,
						OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByColumn: col.by, ColumnID: col.id, DefaultColumnID: col.defaultID, ByArchived: byArchived, Archived: archived,
						ByLabel: f.LabelID != nil, LabelID: f.LabelID, ByFollowed: f.Followed, FollowerID: follower,
						Unassigned: f.Unassigned, DueFrom: dueFrom, DueTo: windowTo,
						BeforeRank: rank, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByRankBeforeRow) taskRow { return taskRow(r) }), err
				}
				rs, err := qq.ListTasksByRank(ctx, q.ListTasksByRankParams{TenantID: p.TenantID,
					Statuses: statuses, OnlyOpen: onlyOpen, ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q,
					DivisionID: divisionID, ByKpi: f.KpiID != nil, KpiID: f.KpiID,
					ByProject: f.ProjectID != nil, ProjectID: f.ProjectID, NoProject: f.NoProject, ByStandalone: f.Standalone != nil, Standalone: standalone,
					OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
					ByColumn: col.by, ColumnID: col.id, DefaultColumnID: col.defaultID, ByArchived: byArchived, Archived: archived,
					ByLabel: f.LabelID != nil, LabelID: f.LabelID, ByFollowed: f.Followed, FollowerID: follower,
					Unassigned: f.Unassigned, DueFrom: dueFrom, DueTo: windowTo,
					AfterRank: rank, AfterID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListTasksByRankRow) taskRow { return taskRow(r) }), err
			}
		case order == "due_id":
			key = func(r taskRow) ([]string, uuid.UUID) { return []string{dueKey(r.DueDate)}, r.ID }
			fetch = func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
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
				case ts.byIDs && !backward:
					rs, err := qq.SearchTasksByDue(ctx, q.SearchTasksByDueParams{TenantID: p.TenantID, DueTo: dueTo, MatchIds: ts.ids,
						DivisionID: divisionID, Statuses: statuses, OnlyOpen: onlyOpen, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueRow) taskRow { return taskRow(r) }), err
				case ts.byIDs:
					rs, err := qq.SearchTasksByDueBefore(ctx, q.SearchTasksByDueBeforeParams{TenantID: p.TenantID, DueTo: dueTo, MatchIds: ts.ids,
						DivisionID: divisionID, Statuses: statuses, OnlyOpen: onlyOpen, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueBeforeRow) taskRow { return taskRow(r) }), err
				case filtered && !backward:
					rs, err := qq.ListTasksByDueFiltered(ctx, q.ListTasksByDueFilteredParams{TenantID: p.TenantID, DivisionID: divisionID, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, OnlyOpen: onlyOpen, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredRow) taskRow { return taskRow(r) }), err
				case filtered:
					rs, err := qq.ListTasksByDueFilteredBefore(ctx, q.ListTasksByDueFilteredBeforeParams{TenantID: p.TenantID, DivisionID: divisionID, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, OnlyOpen: onlyOpen, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredBeforeRow) taskRow { return taskRow(r) }), err
				case !backward:
					rs, err := qq.ListTasksByDue(ctx, q.ListTasksByDueParams{TenantID: p.TenantID, DivisionID: divisionID, AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueRow) taskRow { return taskRow(r) }), err
				default:
					rs, err := qq.ListTasksByDueBefore(ctx, q.ListTasksByDueBeforeParams{TenantID: p.TenantID, DivisionID: divisionID, BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueBeforeRow) taskRow { return taskRow(r) }), err
				}
			}
		default:
			key = func(r taskRow) ([]string, uuid.UUID) { return []string{strconv.Itoa(int(r.Position))}, r.ID }
			fetch = func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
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
				p32 := int32(pos)
				switch {
				case ts.byIDs && !backward:
					rs, err := qq.SearchTasksByPosition(ctx, q.SearchTasksByPositionParams{TenantID: p.TenantID, MatchIds: ts.ids,
						DivisionID: divisionID, ByKpi: f.KpiID != nil, KpiID: f.KpiID, ByProject: f.KpiID == nil,
						ProjectID: f.ProjectID, Statuses: statuses, OnlyOpen: onlyOpen, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByPositionRow) taskRow { return taskRow(r) }), err
				case ts.byIDs:
					rs, err := qq.SearchTasksByPositionBefore(ctx, q.SearchTasksByPositionBeforeParams{TenantID: p.TenantID, MatchIds: ts.ids,
						DivisionID: divisionID, ByKpi: f.KpiID != nil, KpiID: f.KpiID, ByProject: f.KpiID == nil,
						ProjectID: f.ProjectID, Statuses: statuses, OnlyOpen: onlyOpen, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByPositionBeforeRow) taskRow { return taskRow(r) }), err
				case f.KpiID != nil && !backward:
					rs, err := qq.ListKpiTasks(ctx, q.ListKpiTasksParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, KpiID: f.KpiID, DivisionID: divisionID,
						AssigneeID: f.AssigneeID, Status: status, AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListKpiTasksRow) taskRow { return taskRow(r) }), err
				case f.KpiID != nil:
					rs, err := qq.ListKpiTasksBefore(ctx, q.ListKpiTasksBeforeParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, KpiID: f.KpiID, DivisionID: divisionID,
						AssigneeID: f.AssigneeID, Status: status, BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListKpiTasksBeforeRow) taskRow { return taskRow(r) }), err
				case !backward:
					rs, err := qq.ListProjectTasks(ctx, q.ListProjectTasksParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, ProjectID: f.ProjectID, DivisionID: divisionID,
						AssigneeID: f.AssigneeID, Status: status, AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListProjectTasksRow) taskRow { return taskRow(r) }), err
				default:
					rs, err := qq.ListProjectTasksBefore(ctx, q.ListProjectTasksBeforeParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, ProjectID: f.ProjectID, DivisionID: divisionID,
						AssigneeID: f.AssigneeID, Status: status, BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListProjectTasksBeforeRow) taskRow { return taskRow(r) }), err
				}
			}
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, resolve, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.taskFrom)
		if err := s.attachAssignees(ctx, qq, p.TenantID, out.Items); err != nil || !f.IncludeSubtasks {
			return err
		}
		return attachParents(ctx, qq, p, out.Items)
	})
	return out, err
}

func minDate(a, b pgtype.Date) pgtype.Date {
	if a.InfinityModifier == pgtype.Infinity {
		return b
	}
	if b.InfinityModifier == pgtype.Infinity || a.Time.Before(b.Time) {
		return a
	}
	return b
}

func liveDivision(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID) error {
	rows, err := qq.RefDivisions(ctx, q.RefDivisionsParams{TenantID: tenantID, Ids: []uuid.UUID{id}})
	if err != nil {
		return err
	}
	if len(rows) == 0 {
		return apperr.ErrNotFound
	}
	return nil
}

type boardColumnFilter struct {
	by        bool
	id        uuid.UUID
	defaultID uuid.UUID
	status    string
}

func loadColumnFilter(ctx context.Context, qq *q.Queries, tenantID, id uuid.UUID, project *uuid.UUID) (boardColumnFilter, error) {
	c, err := qq.GetBoardColumn(ctx, q.GetBoardColumnParams{TenantID: tenantID, ID: id})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return boardColumnFilter{}, fieldNotFound("board_column_id")
		}
		return boardColumnFilter{}, err
	}
	if project == nil || *project != c.ProjectID {
		return boardColumnFilter{}, fieldNotFound("board_column_id")
	}
	f := boardColumnFilter{by: true, id: c.ID, defaultID: uuid.Nil(), status: c.Category}
	if c.IsDefault.Bool {
		f.defaultID = c.ID
	}
	return f, nil
}
