package tasks

import (
	"context"
	"errors"
	"math"
	"strconv"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/org"
	"github.com/palemo/palemo/api/internal/platform/apperr"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/pagination"
)

const (
	MyGroupNew      = "new"
	MyGroupToday    = "today"
	MyGroupNextWeek = "next_week"
	MyGroupLater    = "later"
)

var (
	MyGroups = []string{MyGroupNew, MyGroupToday, MyGroupNextWeek, MyGroupLater}

	errNothingToUndo = apperr.New(apperr.ErrValidation, collab.CodeUndoExpired, "There is nothing to undo.")

	lastID = uuid.Max()
)

type MyPlace struct {
	Group   string
	Version int32
}

type MyGroup struct {
	Group      string
	Total      int32
	Items      []Task
	Places     []MyPlace
	NextCursor *string
}

type MyListFilter struct {
	DivisionID uuid.UUID
	Group      string
	Q          *string
	Due        string
	LabelID    *uuid.UUID
	ProjectID  *uuid.UUID
}

type myScope struct {
	p          authz.Principal
	divisionID uuid.UUID
}

func myPlaceScope(ctx context.Context, divisionID uuid.UUID) (myScope, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return myScope{}, err
	}
	if _, err := authz.DivisionScope(ctx, divisionID); err != nil {
		return myScope{}, err
	}
	return myScope{p: p, divisionID: divisionID}, nil
}

func (s *Service) ListMine(ctx context.Context, f MyListFilter, lq org.ListQuery) ([]MyGroup, error) {
	sc, err := myPlaceScope(ctx, f.DivisionID)
	if err != nil {
		return nil, err
	}
	if err := authz.Require(ctx, authz.ActionTaskList, authz.Resource{DivisionID: sc.divisionID}); err != nil {
		return nil, err
	}
	dueFrom, dueTo := negInf, posInf
	if f.Due != "" {
		dueFrom, dueTo = dueWindow(f.Due, pgDate(s.Today()))
	}
	filters := pagination.Filters{"division_id": sc.divisionID.String(), "label_id": optID(f.LabelID), "project_id": optID(f.ProjectID),
		"due": f.Due, "due_from": dueKey(dueFrom), "due_to": dueKey(dueTo)}
	if f.Q != nil {
		filters["q"] = *f.Q
	}
	hashOf := func(group string) string {
		filters["group"] = group
		return pagination.FilterHash("my_tasks:position,id", filters)
	}
	groups := MyGroups
	afterPosition, afterID := math.Inf(-1), uuid.Nil()
	if f.Group != "" {
		groups = []string{f.Group}
		cur, err := pagination.Decode(lq.Cursor, hashOf(f.Group))
		if err != nil {
			return nil, err
		}
		if !cur.IsZero() {
			if cur.Dir != pagination.Next || len(cur.Values) != 1 {
				return nil, pagination.ErrInvalidCursor
			}
			if afterPosition, err = strconv.ParseFloat(cur.Values[0], 64); err != nil || math.IsNaN(afterPosition) {
				return nil, pagination.ErrInvalidCursor
			}
			afterID = cur.ID
		}
	}
	out := make([]MyGroup, 0, len(groups))
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := liveDivision(ctx, qq, sc.p.TenantID, sc.divisionID); err != nil {
			return err
		}
		ts, err := resolveSearch(ctx, qq, sc.p.TenantID, sc.divisionID, f.Q, true)
		if err != nil {
			return err
		}
		totals, err := qq.CountMyTaskGroups(ctx, q.CountMyTaskGroupsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
			DivisionID: sc.divisionID, ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q,
			ByProject: f.ProjectID != nil, ProjectID: f.ProjectID, ByLabel: f.LabelID != nil, LabelID: f.LabelID,
			DueFrom: dueFrom, DueTo: dueTo})
		if err != nil {
			return err
		}
		places, err := qq.ListMyTaskPlaces(ctx, q.ListMyTaskPlacesParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
			DivisionID: sc.divisionID, ByIds: ts.byIDs, MatchIds: ts.ids, ByText: ts.text, Q: ts.q,
			ByProject: f.ProjectID != nil, ProjectID: f.ProjectID, ByLabel: f.LabelID != nil, LabelID: f.LabelID,
			DueFrom: dueFrom, DueTo: dueTo, Groups: groups, AfterPosition: afterPosition, AfterID: afterID,
			RowLimit: intconv.SaturateInt32(lq.Limit + 1)})
		if err != nil {
			return err
		}
		pages := make(map[string][]q.ListMyTaskPlacesRow, len(groups))
		for _, r := range places {
			pages[r.TaskGroup] = append(pages[r.TaskGroup], r)
		}
		next := make(map[string]*string, len(groups))
		ids := make([]uuid.UUID, 0, len(places))
		for _, g := range groups {
			rows := pages[g]
			if len(rows) > lq.Limit {
				rows = rows[:lq.Limit]
				last := rows[len(rows)-1]
				c, err := pagination.Encode(pagination.Cursor{Dir: pagination.Next,
					Values: []string{strconv.FormatFloat(last.Position, 'g', -1, 64)}, ID: last.TaskID}, hashOf(g))
				if err != nil {
					return err
				}
				next[g], pages[g] = &c, rows
			}
			for _, r := range rows {
				ids = append(ids, r.TaskID)
			}
		}
		byID, err := s.tasksByID(ctx, qq, sc.p, sc.divisionID, ids)
		if err != nil {
			return err
		}
		for _, g := range groups {
			mg := MyGroup{Group: g, Items: []Task{}, NextCursor: next[g]}
			for _, t := range totals {
				if t.TaskGroup == g {
					mg.Total = t.Total
				}
			}
			for _, r := range pages[g] {
				if t, ok := byID[r.TaskID]; ok {
					mg.Items = append(mg.Items, t)
					mg.Places = append(mg.Places, MyPlace{Group: g, Version: r.Version})
				}
			}
			out = append(out, mg)
		}
		return nil
	})
	return out, err
}

func (s *Service) tasksByID(ctx context.Context, qq *q.Queries, p authz.Principal, divisionID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]Task, error) {
	if len(ids) == 0 {
		return map[uuid.UUID]Task{}, nil
	}
	rows, err := qq.ListTasksByIDs(ctx, q.ListTasksByIDsParams{TenantID: p.TenantID, Ids: ids, DivisionID: divisionID})
	if err != nil {
		return nil, err
	}
	ts := make([]Task, 0, len(rows))
	for _, r := range rows {
		ts = append(ts, s.taskFrom(taskRow(r)))
	}
	if err := s.attachAssignees(ctx, qq, p.TenantID, ts); err != nil {
		return nil, err
	}
	if err := attachParents(ctx, qq, p, ts); err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]Task, len(ts))
	for _, t := range ts {
		out[t.ID] = t
	}
	return out, nil
}

type MyMove struct {
	TaskID   uuid.UUID
	Version  int32
	Group    string
	AfterID  *uuid.UUID
	BeforeID *uuid.UUID
}

type spot struct {
	position float64
	id       uuid.UUID
}

func (a spot) before(b spot) bool {
	return a.position < b.position || a.position == b.position && a.id.Compare(b.id) < 0
}

func (sc myScope) place(ctx context.Context, qq *q.Queries, taskID uuid.UUID, version int32) (q.MyTaskPlacesByIDsRow, error) {
	rows, err := qq.MyTaskPlacesByIDs(ctx, q.MyTaskPlacesByIDsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, Ids: []uuid.UUID{taskID}})
	if err != nil {
		return q.MyTaskPlacesByIDsRow{}, err
	}
	if len(rows) != 1 {
		return q.MyTaskPlacesByIDsRow{}, apperr.ErrNotFound
	}
	if rows[0].Version != version {
		return q.MyTaskPlacesByIDsRow{}, ErrVersionMismatch
	}
	return rows[0], nil
}

func (sc myScope) lock(ctx context.Context, qq *q.Queries) error {
	if err := liveDivision(ctx, qq, sc.p.TenantID, sc.divisionID); err != nil {
		return err
	}
	return qq.LockMyTaskPlaces(ctx, q.LockMyTaskPlacesParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID, DivisionID: sc.divisionID})
}

func (sc myScope) neighbour(ctx context.Context, qq *q.Queries, in MyMove, id *uuid.UUID, field string) (*spot, error) {
	if id == nil {
		return nil, nil
	}
	if *id == in.TaskID {
		return nil, fieldNotFound(field)
	}
	rows, err := qq.MyTaskPlacesByIDs(ctx, q.MyTaskPlacesByIDsParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, Ids: []uuid.UUID{*id}})
	if err != nil {
		return nil, err
	}
	if len(rows) != 1 || rows[0].TaskGroup != in.Group {
		return nil, fieldNotFound(field)
	}
	return &spot{position: rows[0].Position, id: rows[0].TaskID}, nil
}

func (sc myScope) above(ctx context.Context, qq *q.Queries, in MyMove, at spot) (*spot, error) {
	r, err := qq.MyTaskPlaceAbove(ctx, q.MyTaskPlaceAboveParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, TaskGroup: in.Group, ExcludeID: in.TaskID, Position: at.position, TaskID: at.id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &spot{position: r.Position, id: r.TaskID}, err
}

func (sc myScope) below(ctx context.Context, qq *q.Queries, in MyMove, at spot) (*spot, error) {
	r, err := qq.MyTaskPlaceBelow(ctx, q.MyTaskPlaceBelowParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, TaskGroup: in.Group, ExcludeID: in.TaskID, Position: at.position, TaskID: at.id})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	return &spot{position: r.Position, id: r.TaskID}, err
}

func (sc myScope) bounds(ctx context.Context, qq *q.Queries, in MyMove) (lower, upper *spot, err error) {
	after, err := sc.neighbour(ctx, qq, in, in.AfterID, "after_id")
	if err != nil {
		return nil, nil, err
	}
	before, err := sc.neighbour(ctx, qq, in, in.BeforeID, "before_id")
	if err != nil {
		return nil, nil, err
	}
	switch {
	case after != nil:
		if before != nil && !after.before(*before) {
			return nil, nil, fieldNotFound("before_id")
		}
		upper, err = sc.below(ctx, qq, in, *after)
		return after, upper, err
	case before != nil:
		lower, err = sc.above(ctx, qq, in, *before)
		return lower, before, err
	}
	lower, err = sc.above(ctx, qq, in, spot{position: math.Inf(1), id: lastID})
	return lower, nil, err
}

func between(lower, upper *spot) (float64, bool) {
	switch {
	case lower != nil && upper != nil:
		mid := lower.position + (upper.position-lower.position)/2
		return mid, mid > lower.position && mid < upper.position
	case lower != nil:
		return lower.position + 1, true
	case upper != nil:
		return upper.position - 1, true
	}
	return 0, true
}

func (sc myScope) save(ctx context.Context, qq *q.Queries, a q.SaveMyTaskPlaceParams) (MyPlace, error) {
	a.TenantID, a.UserID = sc.p.TenantID, sc.p.UserID
	v, err := qq.SaveMyTaskPlace(ctx, a)
	return MyPlace{Group: a.TaskGroup, Version: v}, err
}

func (sc myScope) renumber(ctx context.Context, qq *q.Queries, group string) error {
	if _, err := qq.RenumberMyTaskGroup(ctx, q.RenumberMyTaskGroupParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, TaskGroup: group}); err != nil {
		return err
	}
	_, err := qq.ForgetMyTaskUndoIn(ctx, q.ForgetMyTaskUndoInParams{TenantID: sc.p.TenantID, UserID: sc.p.UserID,
		DivisionID: sc.divisionID, TaskGroup: group})
	return err
}

func (s *Service) MoveMine(ctx context.Context, divisionID uuid.UUID, in MyMove) (MyPlace, error) {
	sc, err := myPlaceScope(ctx, divisionID)
	if err != nil {
		return MyPlace{}, err
	}
	var out MyPlace
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.lock(ctx, qq); err != nil {
			return err
		}
		cur, err := sc.place(ctx, qq, in.TaskID, in.Version)
		if err != nil {
			return err
		}
		lower, upper, err := sc.bounds(ctx, qq, in)
		if err != nil {
			return err
		}
		here := spot{position: cur.Position, id: cur.TaskID}
		if cur.TaskGroup == in.Group && (lower == nil || lower.before(here)) && (upper == nil || here.before(*upper)) {
			out = MyPlace{Group: cur.TaskGroup, Version: cur.Version}
			return nil
		}
		position, fits := between(lower, upper)
		if !fits {
			if err := sc.renumber(ctx, qq, in.Group); err != nil {
				return err
			}
			if cur, err = sc.place(ctx, qq, in.TaskID, in.Version); err != nil {
				return err
			}
			if lower, upper, err = sc.bounds(ctx, qq, in); err != nil {
				return err
			}
			if position, fits = between(lower, upper); !fits {
				return errors.New("tasks: no room between neighbours after renumbering")
			}
		}
		out, err = sc.save(ctx, qq, q.SaveMyTaskPlaceParams{TaskID: in.TaskID, TaskGroup: in.Group,
			PlacePosition: pgtype.Float8{Float64: position, Valid: true},
			PreviousGroup: pgtype.Text{String: cur.TaskGroup, Valid: true}, PreviousPosition: cur.SavedPosition,
			NextVersion: cur.Version + 1})
		return err
	})
	return out, err
}

func (s *Service) UndoMineMove(ctx context.Context, divisionID, taskID uuid.UUID, version int32) (MyPlace, error) {
	sc, err := myPlaceScope(ctx, divisionID)
	if err != nil {
		return MyPlace{}, err
	}
	var out MyPlace
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := sc.lock(ctx, qq); err != nil {
			return err
		}
		cur, err := sc.place(ctx, qq, taskID, version)
		if err != nil {
			return err
		}
		if !cur.PreviousGroup.Valid {
			return errNothingToUndo
		}
		out, err = sc.save(ctx, qq, q.SaveMyTaskPlaceParams{TaskID: taskID, TaskGroup: cur.PreviousGroup.String,
			PlacePosition: cur.PreviousPosition, NextVersion: cur.Version + 1})
		return err
	})
	return out, err
}
