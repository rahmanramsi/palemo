package tasks

import (
	"context"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/org"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/pagination"
)

// Title search (listTasks / listMyTasks q, migration 000014).
const (
	// MaxQuery bounds q (characters, after trimming).
	MaxQuery = 200
	// SearchCandidateCap bounds the GIN candidate ids of one search
	// (task_search_ids); at the cap the lists fall back to the row filter.
	SearchCandidateCap = 1000
)

// titleSearch is a resolved q: off (no q), byIDs (candidate ids under the
// cap: the Search* queries drive from them by primary key) or text (cap
// reached, dense term: the keyset queries apply the by_text row filter).
type titleSearch struct {
	q     string
	byIDs bool
	text  bool
	ids   []uuid.UUID
}

func resolveSearch(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, query *string) (titleSearch, error) {
	if query == nil {
		return titleSearch{}, nil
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

func derefStr(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// Due filters of listMyTasks.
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

// dueKey encodes a nullable due date for a cursor ("" = no due date, which
// sorts last as 'infinity').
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

// dueRange maps the listMyTasks due filter to [from, to] over
// due_sort = coalesce(due_date, 'infinity'); week is the ISO week (Monday..Sunday) of today.
func dueRange(due string, today time.Time) (pgtype.Date, pgtype.Date) {
	switch due {
	case DueToday:
		return pgDate(today), pgDate(today)
	case DueOverdue:
		return negInf, pgDate(today.AddDate(0, 0, -1))
	case DueWeek:
		wd := (int(today.Weekday()) + 6) % 7 // Monday = 0
		mon := today.AddDate(0, 0, -wd)
		return pgDate(mon), pgDate(mon.AddDate(0, 0, 6))
	}
	return negInf, posInf
}

// ListMine lists the caller's open tasks of every division (J-S1): due
// NULLS LAST, priority urgent first, id. due is "", today, overdue or week;
// query is the validated title search (nil = none).
func (s *Service) ListMine(ctx context.Context, due string, query *string, lq org.ListQuery) (pagination.Page[Task], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Task]{}, err
	}
	if err := authz.Require(ctx, authz.ActionMyTasks, authz.Resource{}); err != nil {
		return pagination.Page[Task]{}, err
	}
	today := s.Today()
	from, to := dueRange(due, today)
	// "today" moves: bind the resolved range, not only the filter name.
	fh := pagination.FilterHash("my_tasks:due_priority_id", pagination.Filters{
		"due": due, "from": dueKey(from), "to": dueKey(to), "q": derefStr(query)})
	me := p.UserID
	var out pagination.Page[Task]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ts, err := resolveSearch(ctx, qq, p.TenantID, query)
		if err != nil {
			return err
		}
		key := func(r taskRow) ([]string, uuid.UUID) {
			return []string{dueKey(r.DueDate), strconv.Itoa(int(r.PriorityRank))}, r.ID
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			d, rank := negInf, int64(-1)
			if after != nil {
				if len(after) != 2 {
					return nil, pagination.ErrInvalidCursor
				}
				var err error
				if d, err = parseDueKey(after[0]); err != nil {
					return nil, err
				}
				if rank, err = parseInt(after[1], 16); err != nil {
					return nil, err
				}
			}
			switch {
			case ts.byIDs && !backward:
				rs, err := qq.SearchMyTasks(ctx, q.SearchMyTasksParams{TenantID: p.TenantID, MatchIds: ts.ids, AssigneeID: &me,
					DueFrom: from, DueTo: to, AfterDue: d, AfterRank: int16(rank), AfterID: id, RowLimit: limit})
				return convRows(rs, func(r q.SearchMyTasksRow) taskRow { return taskRow(r) }), err
			case ts.byIDs:
				rs, err := qq.SearchMyTasksBefore(ctx, q.SearchMyTasksBeforeParams{TenantID: p.TenantID, MatchIds: ts.ids, AssigneeID: &me,
					DueFrom: from, DueTo: to, BeforeDue: d, BeforeRank: int16(rank), BeforeID: id, RowLimit: limit})
				return convRows(rs, func(r q.SearchMyTasksBeforeRow) taskRow { return taskRow(r) }), err
			case !backward:
				rs, err := qq.ListMyTasks(ctx, q.ListMyTasksParams{TenantID: p.TenantID, AssigneeID: &me, DueFrom: from, DueTo: to,
					ByText: ts.text, Q: ts.q, AfterDue: d, AfterRank: int16(rank), AfterID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListMyTasksRow) taskRow { return taskRow(r) }), err
			}
			rs, err := qq.ListMyTasksBefore(ctx, q.ListMyTasksBeforeParams{TenantID: p.TenantID, AssigneeID: &me, DueFrom: from, DueTo: to,
				ByText: ts.text, Q: ts.q, BeforeDue: d, BeforeRank: int16(rank), BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListMyTasksBeforeRow) taskRow { return taskRow(r) }), err
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.taskFrom)
		return nil
	})
	return out, err
}

var allStatuses = []string{StatusTodo, StatusInProgress, StatusReview, StatusRevision, StatusDone, StatusRejected}

// openStatuses are the statuses of an open task (overdue filter, dashboard).
var openStatuses = []string{StatusTodo, StatusInProgress, StatusReview, StatusRevision}

// ListFilter holds the listTasks query filters (nil = absent).
type ListFilter struct {
	DivisionID *uuid.UUID
	KpiID      *uuid.UUID
	ProjectID  *uuid.UUID
	AssigneeID *uuid.UUID
	Status     *string
	Standalone *bool
	Q          *string // validated title search
	// Overdue: only open tasks with due_date before today (organization
	// time zone), due order. The handler rejects it with kpi_id/project_id.
	Overdue bool
}

func optID(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}

// List lists tasks of the divisions the caller may read (PLAN §2c G2,
// filtered in SQL). With kpi_id or project_id the order is position, id;
// otherwise due date (NULLS LAST), id.
func (s *Service) List(ctx context.Context, f ListFilter, lq org.ListQuery) (pagination.Page[Task], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Task]{}, err
	}
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{}); err != nil {
		return pagination.Page[Task]{}, err
	}
	vis := authz.ReadableDivisions(p)
	if f.DivisionID != nil {
		// An unreadable ?division_id= is 404, like the division's own GET
		// (unknown and other-tenant ids are checked in the transaction).
		var ok bool
		if vis, ok = vis.Intersect(*f.DivisionID); !ok {
			return pagination.Page[Task]{}, apperr.ErrNotFound
		}
	}
	var divIDs []uuid.UUID // nil = every division
	visKey := "all"
	if !vis.All {
		divIDs = slices.Clone(vis.IDs)
		if divIDs == nil {
			divIDs = []uuid.UUID{}
		}
		ss := make([]string, 0, len(divIDs))
		for _, d := range divIDs {
			ss = append(ss, d.String())
		}
		slices.Sort(ss)
		visKey = strings.Join(ss, ",")
	}
	order := "due_id"
	switch {
	case f.KpiID != nil:
		order = "kpi_position_id"
	case f.ProjectID != nil:
		order = "project_position_id"
	}
	filters := pagination.Filters{
		"division_id": optID(f.DivisionID), "kpi_id": optID(f.KpiID), "project_id": optID(f.ProjectID),
		"assignee_id": optID(f.AssigneeID), "visible": visKey,
	}
	if f.Status != nil {
		filters["status"] = *f.Status
	}
	if f.Standalone != nil {
		filters["standalone"] = strconv.FormatBool(*f.Standalone)
	}
	if f.Q != nil {
		filters["q"] = *f.Q
	}
	dueTo := posInf // no bound: NULL due dates sort as 'infinity' and stay in the list
	if f.Overdue {
		// "today" moves: bind the resolved bound, not only the flag (as ListMine).
		dueTo = pgDate(s.Today().AddDate(0, 0, -1))
		filters["overdue"] = "true"
		filters["due_to"] = dueKey(dueTo)
	}
	fh := pagination.FilterHash("tasks:"+order, filters)
	// Archived divisions (000034) are hidden unless the list is scoped to one
	// division, KPI or project.
	hide := f.DivisionID == nil && f.KpiID == nil && f.ProjectID == nil
	// Contradictory filters or no readable division: always empty.
	empty := (divIDs != nil && len(divIDs) == 0) ||
		(f.KpiID != nil && f.ProjectID != nil) ||
		(f.Standalone != nil && *f.Standalone && (f.KpiID != nil || f.ProjectID != nil)) ||
		(f.Overdue && f.Status != nil && !slices.Contains(openStatuses, *f.Status))
	if empty && f.DivisionID == nil {
		if _, err := pagination.Decode(lq.Cursor, fh); err != nil {
			return pagination.Page[Task]{}, err
		}
		return pagination.Page[Task]{Items: []Task{}}, nil
	}
	status := ptrText(f.Status)
	filtered := f.AssigneeID != nil || f.Status != nil || f.Standalone != nil || f.Overdue
	standalone := f.Standalone != nil && *f.Standalone
	statuses := allStatuses // due-order queries: status = ANY (leakproof, index-friendly)
	if f.Overdue {
		statuses = openStatuses
	}
	if f.Status != nil {
		statuses = []string{*f.Status}
	}
	byDivision, divParam := divIDs != nil, divIDs
	if divParam == nil {
		divParam = []uuid.UUID{}
	}
	var out pagination.Page[Task]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if f.DivisionID != nil {
			if err := liveDivision(ctx, qq, p.TenantID, *f.DivisionID); err != nil {
				return err
			}
			if empty {
				out = pagination.Page[Task]{Items: []Task{}}
				_, err := pagination.Decode(lq.Cursor, fh)
				return err
			}
		}
		ts, err := resolveSearch(ctx, qq, p.TenantID, f.Q)
		if err != nil {
			return err
		}
		// A dense term (cap reached) uses the filtered queries' row filter.
		filtered := filtered || ts.text
		var key func(r taskRow) ([]string, uuid.UUID)
		var fetch pagination.KeysetFetch[taskRow]
		if order == "due_id" {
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
				// Hot shapes without optional filters use dedicated queries (no
				// catch-all predicates) so the planner walks the due indexes.
				switch {
				case ts.byIDs && !backward:
					rs, err := qq.SearchTasksByDue(ctx, q.SearchTasksByDueParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueRow) taskRow { return taskRow(r) }), err
				case ts.byIDs:
					rs, err := qq.SearchTasksByDueBefore(ctx, q.SearchTasksByDueBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueBeforeRow) taskRow { return taskRow(r) }), err
				case filtered && divIDs != nil && !backward:
					rs, err := qq.ListTasksByDueFilteredInDivisions(ctx, q.ListTasksByDueFilteredInDivisionsParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q, DivisionIds: divIDs,
						Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredInDivisionsRow) taskRow { return taskRow(r) }), err
				case filtered && divIDs != nil:
					rs, err := qq.ListTasksByDueFilteredInDivisionsBefore(ctx, q.ListTasksByDueFilteredInDivisionsBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q, DivisionIds: divIDs,
						Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredInDivisionsBeforeRow) taskRow { return taskRow(r) }), err
				case filtered && !backward:
					rs, err := qq.ListTasksByDueFiltered(ctx, q.ListTasksByDueFilteredParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredRow) taskRow { return taskRow(r) }), err
				case filtered:
					rs, err := qq.ListTasksByDueFilteredBefore(ctx, q.ListTasksByDueFilteredBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredBeforeRow) taskRow { return taskRow(r) }), err
				case divIDs != nil && !backward:
					rs, err := qq.ListTasksByDueInDivisions(ctx, q.ListTasksByDueInDivisionsParams{TenantID: p.TenantID, HideArchived: hide, DivisionIds: divIDs,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueInDivisionsRow) taskRow { return taskRow(r) }), err
				case divIDs != nil:
					rs, err := qq.ListTasksByDueInDivisionsBefore(ctx, q.ListTasksByDueInDivisionsBeforeParams{TenantID: p.TenantID, HideArchived: hide, DivisionIds: divIDs,
						BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueInDivisionsBeforeRow) taskRow { return taskRow(r) }), err
				case !backward:
					rs, err := qq.ListTasksByDue(ctx, q.ListTasksByDueParams{TenantID: p.TenantID, HideArchived: hide, AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueRow) taskRow { return taskRow(r) }), err
				default:
					rs, err := qq.ListTasksByDueBefore(ctx, q.ListTasksByDueBeforeParams{TenantID: p.TenantID, HideArchived: hide, BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueBeforeRow) taskRow { return taskRow(r) }), err
				}
			}
		} else {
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
					rs, err := qq.SearchTasksByPosition(ctx, q.SearchTasksByPositionParams{TenantID: p.TenantID, HideArchived: hide, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, ByKpi: f.KpiID != nil, KpiID: f.KpiID, ByProject: f.KpiID == nil,
						ProjectID: f.ProjectID, Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByPositionRow) taskRow { return taskRow(r) }), err
				case ts.byIDs:
					rs, err := qq.SearchTasksByPositionBefore(ctx, q.SearchTasksByPositionBeforeParams{TenantID: p.TenantID, HideArchived: hide, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, ByKpi: f.KpiID != nil, KpiID: f.KpiID, ByProject: f.KpiID == nil,
						ProjectID: f.ProjectID, Statuses: statuses, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByPositionBeforeRow) taskRow { return taskRow(r) }), err
				case f.KpiID != nil && !backward:
					rs, err := qq.ListKpiTasks(ctx, q.ListKpiTasksParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, KpiID: f.KpiID, DivisionIds: divIDs,
						AssigneeID: f.AssigneeID, Status: status, AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListKpiTasksRow) taskRow { return taskRow(r) }), err
				case f.KpiID != nil:
					rs, err := qq.ListKpiTasksBefore(ctx, q.ListKpiTasksBeforeParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, KpiID: f.KpiID, DivisionIds: divIDs,
						AssigneeID: f.AssigneeID, Status: status, BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListKpiTasksBeforeRow) taskRow { return taskRow(r) }), err
				case !backward:
					rs, err := qq.ListProjectTasks(ctx, q.ListProjectTasksParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, ProjectID: f.ProjectID, DivisionIds: divIDs,
						AssigneeID: f.AssigneeID, Status: status, AfterPosition: p32, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListProjectTasksRow) taskRow { return taskRow(r) }), err
				default:
					rs, err := qq.ListProjectTasksBefore(ctx, q.ListProjectTasksBeforeParams{TenantID: p.TenantID, ByText: ts.text, Q: ts.q, ProjectID: f.ProjectID, DivisionIds: divIDs,
						AssigneeID: f.AssigneeID, Status: status, BeforePosition: p32, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListProjectTasksBeforeRow) taskRow { return taskRow(r) }), err
				}
			}
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.taskFrom)
		return nil
	})
	return out, err
}

// liveDivision is 404 unless id is a live division of the tenant (a
// ?division_id= of a readable-all caller may still be unknown).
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
