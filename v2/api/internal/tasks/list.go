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
				rs, err := qq.SearchMyTasks(ctx, q.SearchMyTasksParams{TenantID: p.TenantID, MatchIds: ts.ids, AssigneeID: me,
					DueFrom: from, DueTo: to, AfterDue: d, AfterRank: int16(rank), AfterID: id, RowLimit: limit})
				return convRows(rs, func(r q.SearchMyTasksRow) taskRow { return taskRow(r) }), err
			case ts.byIDs:
				rs, err := qq.SearchMyTasksBefore(ctx, q.SearchMyTasksBeforeParams{TenantID: p.TenantID, MatchIds: ts.ids, AssigneeID: me,
					DueFrom: from, DueTo: to, BeforeDue: d, BeforeRank: int16(rank), BeforeID: id, RowLimit: limit})
				return convRows(rs, func(r q.SearchMyTasksBeforeRow) taskRow { return taskRow(r) }), err
			case !backward:
				rs, err := qq.ListMyTasks(ctx, q.ListMyTasksParams{TenantID: p.TenantID, AssigneeID: me, DueFrom: from, DueTo: to,
					ByText: ts.text, Q: ts.q, AfterDue: d, AfterRank: int16(rank), AfterID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListMyTasksRow) taskRow { return taskRow(r) }), err
			}
			rs, err := qq.ListMyTasksBefore(ctx, q.ListMyTasksBeforeParams{TenantID: p.TenantID, AssigneeID: me, DueFrom: from, DueTo: to,
				ByText: ts.text, Q: ts.q, BeforeDue: d, BeforeRank: int16(rank), BeforeID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListMyTasksBeforeRow) taskRow { return taskRow(r) }), err
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.taskFrom)
		return s.attachAssignees(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

func (s *Service) ListMineClosed(ctx context.Context, query *string, lq org.ListQuery) (pagination.Page[Task], error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return pagination.Page[Task]{}, err
	}
	if err := authz.Require(ctx, authz.ActionMyTasks, authz.Resource{}); err != nil {
		return pagination.Page[Task]{}, err
	}
	fh := pagination.FilterHash("my_tasks:updated_desc_id", pagination.Filters{"state": "closed", "q": derefStr(query)})
	me := p.UserID
	newestFirst := pagination.Sort{Key: "updated_at", Desc: true}
	var out pagination.Page[Task]
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		ts, err := resolveSearch(ctx, qq, p.TenantID, query)
		if err != nil {
			return err
		}
		key := func(r taskRow) ([]string, uuid.UUID) {
			return []string{pagination.TimeValue(r.UpdatedAt)}, r.ID
		}
		fetch := func(after []string, id uuid.UUID, limit int32, backward bool) ([]taskRow, error) {
			shape := newestFirst.ShapeOf(after == nil, backward)
			at, err := pagination.TimeBound(after, shape)
			if err != nil {
				return nil, err
			}
			if shape == pagination.After {
				rs, err := qq.ListMyClosedTasksAfter(ctx, q.ListMyClosedTasksAfterParams{TenantID: p.TenantID, AssigneeID: me,
					ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q, BoundAt: at, BoundID: id, RowLimit: limit})
				return convRows(rs, func(r q.ListMyClosedTasksAfterRow) taskRow { return taskRow(r) }), err
			}
			rs, err := qq.ListMyClosedTasks(ctx, q.ListMyClosedTasksParams{TenantID: p.TenantID, AssigneeID: me,
				ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q, BoundAt: at, BoundID: id, RowLimit: limit})
			return convRows(rs, func(r q.ListMyClosedTasksRow) taskRow { return taskRow(r) }), err
		}
		page, err := pagination.Keyset(lq.Cursor, lq.Limit, fh, key, nil, fetch)
		if err != nil {
			return err
		}
		out = pagination.MapPage(page, s.taskFrom)
		return s.attachAssignees(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
}

var allStatuses = []string{StatusTodo, StatusInProgress, StatusReview, StatusRevision, StatusDone, StatusRejected}

var openStatuses = []string{StatusTodo, StatusInProgress, StatusReview, StatusRevision}

type ListFilter struct {
	DivisionID *uuid.UUID
	KpiID      *uuid.UUID
	ProjectID  *uuid.UUID
	AssigneeID *uuid.UUID
	Status     *string
	Standalone *bool
	Q          *string
	Overdue    bool
	Open       bool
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
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{}); err != nil {
		return pagination.Page[Task]{}, err
	}
	vis := authz.ReadableDivisions(p)
	if f.DivisionID != nil {
		var ok bool
		if vis, ok = vis.Intersect(*f.DivisionID); !ok {
			return pagination.Page[Task]{}, apperr.ErrNotFound
		}
	}
	var divIDs []uuid.UUID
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
	dueTo := posInf
	if f.Overdue {
		dueTo = pgDate(s.Today().AddDate(0, 0, -1))
		filters["overdue"] = "true"
		filters["due_to"] = dueKey(dueTo)
	}
	if f.Open {
		filters["open"] = "true"
	}
	fh := pagination.FilterHash("tasks:"+order, filters)
	hide := f.DivisionID == nil && f.KpiID == nil && f.ProjectID == nil
	empty := (divIDs != nil && len(divIDs) == 0) ||
		(f.KpiID != nil && f.ProjectID != nil) ||
		(f.Standalone != nil && *f.Standalone && (f.KpiID != nil || f.ProjectID != nil)) ||
		((f.Overdue || f.Open) && f.Status != nil && !slices.Contains(openStatuses, *f.Status))
	if empty && f.DivisionID == nil {
		if _, err := pagination.Decode(lq.Cursor, fh); err != nil {
			return pagination.Page[Task]{}, err
		}
		return pagination.Page[Task]{Items: []Task{}}, nil
	}
	status := ptrText(f.Status)
	filtered := f.AssigneeID != nil || f.Status != nil || f.Standalone != nil || f.Overdue || f.Open
	openWork := f.Overdue || f.Open
	standalone := f.Standalone != nil && *f.Standalone
	statuses := allStatuses
	if openWork {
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
				switch {
				case ts.byIDs && !backward:
					rs, err := qq.SearchTasksByDue(ctx, q.SearchTasksByDueParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueRow) taskRow { return taskRow(r) }), err
				case ts.byIDs:
					rs, err := qq.SearchTasksByDueBefore(ctx, q.SearchTasksByDueBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, MatchIds: ts.ids,
						ByDivision: byDivision, DivisionIds: divParam, Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID,
						ByStandalone: f.Standalone != nil, Standalone: standalone, BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.SearchTasksByDueBeforeRow) taskRow { return taskRow(r) }), err
				case filtered && divIDs != nil && !backward:
					rs, err := qq.ListTasksByDueFilteredInDivisions(ctx, q.ListTasksByDueFilteredInDivisionsParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q, DivisionIds: divIDs,
						Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredInDivisionsRow) taskRow { return taskRow(r) }), err
				case filtered && divIDs != nil:
					rs, err := qq.ListTasksByDueFilteredInDivisionsBefore(ctx, q.ListTasksByDueFilteredInDivisionsBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q, DivisionIds: divIDs,
						Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						BeforeDue: d, BeforeID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredInDivisionsBeforeRow) taskRow { return taskRow(r) }), err
				case filtered && !backward:
					rs, err := qq.ListTasksByDueFiltered(ctx, q.ListTasksByDueFilteredParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
						AfterDue: d, AfterID: id, RowLimit: limit})
					return convRows(rs, func(r q.ListTasksByDueFilteredRow) taskRow { return taskRow(r) }), err
				case filtered:
					rs, err := qq.ListTasksByDueFilteredBefore(ctx, q.ListTasksByDueFilteredBeforeParams{TenantID: p.TenantID, HideArchived: hide, DueTo: dueTo, ByText: ts.text, Q: ts.q,
						Statuses: statuses, OpenWork: openWork, ByAssignee: f.AssigneeID != nil, AssigneeID: f.AssigneeID, ByStandalone: f.Standalone != nil, Standalone: standalone,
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
		return s.attachAssignees(ctx, qq, p.TenantID, out.Items)
	})
	return out, err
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
