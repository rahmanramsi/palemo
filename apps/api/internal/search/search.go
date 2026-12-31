package search

import (
	"context"
	"strings"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const (
	MinQuery     = 2
	MaxQuery     = 100
	PerKind      = 5
	candidateCap = 5000
)

type Service struct {
	InTx func(ctx context.Context, fn func(tx pgx.Tx) error) error
}

type Division struct {
	ID   uuid.UUID
	Name string
}

type Task struct {
	ID       uuid.UUID
	Key      string
	Title    string
	Status   string
	Division Division
}

type Project struct {
	ID       uuid.UUID
	Name     string
	Status   string
	Division Division
}

type KPI struct {
	ID          uuid.UUID
	Name        string
	ObjectiveID uuid.UUID
	Year        int16
	Division    Division
}

type Person struct {
	ID       uuid.UUID
	Name     string
	Division *Division
}

type Knowledge struct {
	ID       uuid.UUID
	Title    string
	Kind     string
	Status   string
	Division Division
}

type Result struct {
	Tasks     []Task
	Projects  []Project
	KPIs      []KPI
	People    []Person
	Knowledge []Knowledge
}

type query struct {
	p         authz.Principal
	text      string
	lower     string
	all       bool
	divisions []uuid.UUID
}

func (s *Service) Search(ctx context.Context, text string) (Result, error) {
	p, err := authz.MustPrincipal(ctx)
	if err != nil {
		return Result{}, err
	}
	if err := authz.Require(ctx, authz.ActionSearch, authz.Resource{}); err != nil {
		return Result{}, err
	}
	sq := query{p: p, text: text, lower: strings.ToLower(text), all: p.SeesAllDivisions(), divisions: []uuid.UUID{}}
	for _, m := range p.Memberships {
		sq.divisions = append(sq.divisions, m.DivisionID)
	}
	var out Result
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if out.Tasks, err = sq.tasks(ctx, qq); err != nil {
			return err
		}
		if out.Projects, err = sq.projects(ctx, qq); err != nil {
			return err
		}
		if out.KPIs, err = sq.kpis(ctx, qq); err != nil {
			return err
		}
		if out.People, err = sq.people(ctx, qq); err != nil {
			return err
		}
		out.Knowledge, err = sq.knowledge(ctx, qq)
		return err
	})
	return out, err
}

func conv[A, B any](in []A, f func(A) B) []B {
	out := make([]B, 0, len(in))
	for _, a := range in {
		out = append(out, f(a))
	}
	return out
}

func taskFrom(r q.SearchTasksByIDsRow) Task {
	return Task{ID: r.ID, Key: tasknum.Key(r.TaskPrefix, r.Number), Title: r.Title, Status: r.Status,
		Division: Division{ID: r.DivisionID, Name: r.DivisionName}}
}

func (s query) tasks(ctx context.Context, qq *q.Queries) ([]Task, error) {
	if prefix, number, ok := tasknum.ParseKey(s.text); ok {
		rows, err := qq.SearchTaskByKey(ctx, q.SearchTaskByKeyParams{TenantID: s.p.TenantID, Number: number, TaskPrefix: prefix,
			AllDivisions: s.all, DivisionIds: s.divisions, RowLimit: PerKind})
		if err != nil {
			return nil, err
		}
		if len(rows) > 0 {
			return conv(rows, func(r q.SearchTaskByKeyRow) Task { return taskFrom(q.SearchTasksByIDsRow(r)) }), nil
		}
	}
	ids, err := qq.TaskSearchIDs(ctx, q.TaskSearchIDsParams{Q: s.text, Cap: candidateCap, TenantID: s.p.TenantID})
	if err != nil {
		return nil, err
	}
	if ownTasksMayBeCutOff := len(ids) >= candidateCap && !s.all; ownTasksMayBeCutOff {
		rows, err := qq.SearchTasksInDivisions(ctx, q.SearchTasksInDivisionsParams{TenantID: s.p.TenantID,
			DivisionIds: s.divisions, Q: s.text, RowLimit: PerKind})
		return conv(rows, func(r q.SearchTasksInDivisionsRow) Task { return taskFrom(q.SearchTasksByIDsRow(r)) }), err
	}
	rows, err := qq.SearchTasksByIDs(ctx, q.SearchTasksByIDsParams{TenantID: s.p.TenantID, MatchIds: ids,
		AllDivisions: s.all, DivisionIds: s.divisions, RowLimit: PerKind})
	return conv(rows, taskFrom), err
}

func (s query) projects(ctx context.Context, qq *q.Queries) ([]Project, error) {
	rows, err := qq.SearchProjects(ctx, q.SearchProjectsParams{TenantID: s.p.TenantID, AllDivisions: s.all,
		DivisionIds: s.divisions, Q: s.lower, RowLimit: PerKind})
	return conv(rows, func(r q.SearchProjectsRow) Project {
		return Project{ID: r.ID, Name: r.Name, Status: r.Status, Division: Division{ID: r.DivisionID, Name: r.DivisionName}}
	}), err
}

func (s query) kpis(ctx context.Context, qq *q.Queries) ([]KPI, error) {
	rows, err := qq.SearchKpis(ctx, q.SearchKpisParams{TenantID: s.p.TenantID, AllDivisions: s.all,
		DivisionIds: s.divisions, Q: s.lower, RowLimit: PerKind})
	return conv(rows, func(r q.SearchKpisRow) KPI {
		return KPI{ID: r.ID, Name: r.Name, ObjectiveID: r.ObjectiveID, Year: r.Year,
			Division: Division{ID: r.DivisionID, Name: r.DivisionName}}
	}), err
}

func (s query) people(ctx context.Context, qq *q.Queries) ([]Person, error) {
	var rows []q.ListPeopleRow
	var err error
	if s.all {
		rows, err = qq.ListPeople(ctx, q.ListPeopleParams{TenantID: s.p.TenantID, Q: s.lower, RowLimit: PerKind})
	} else {
		var shared []q.ListPeopleSharingDivisionsRow
		shared, err = qq.ListPeopleSharingDivisions(ctx, q.ListPeopleSharingDivisionsParams{TenantID: s.p.TenantID,
			Q: s.lower, ViewerID: s.p.UserID, RowLimit: PerKind})
		rows = conv(shared, func(r q.ListPeopleSharingDivisionsRow) q.ListPeopleRow { return q.ListPeopleRow(r) })
	}
	if err != nil || len(rows) == 0 {
		return []Person{}, err
	}
	first, err := qq.SearchPeopleDivisions(ctx, q.SearchPeopleDivisionsParams{TenantID: s.p.TenantID,
		UserIds:      conv(rows, func(r q.ListPeopleRow) uuid.UUID { return r.ID }),
		AllDivisions: s.all, DivisionIds: s.divisions})
	if err != nil {
		return nil, err
	}
	by := make(map[uuid.UUID]*Division, len(first))
	for _, r := range first {
		by[r.UserID] = &Division{ID: r.DivisionID, Name: r.DivisionName}
	}
	return conv(rows, func(r q.ListPeopleRow) Person { return Person{ID: r.ID, Name: r.DisplayName, Division: by[r.ID]} }), nil
}

func knowledgeFrom(r q.SearchKnowledgeRow) Knowledge {
	return Knowledge{ID: r.ID, Title: r.Title, Kind: r.Kind, Status: r.Status,
		Division: Division{ID: r.DivisionID, Name: r.DivisionName}}
}

func (s query) knowledge(ctx context.Context, qq *q.Queries) ([]Knowledge, error) {
	ids, err := qq.KnowledgeSearchIDs(ctx, q.KnowledgeSearchIDsParams{Q: s.text, Cap: candidateCap, TenantID: s.p.TenantID})
	if err != nil {
		return nil, err
	}
	if ids == nil {
		ids = []uuid.UUID{}
	}
	if ownItemsMayBeCutOff := len(ids) >= candidateCap && !s.all; ownItemsMayBeCutOff {
		rows, err := qq.SearchReadableKnowledge(ctx, q.SearchReadableKnowledgeParams{TenantID: s.p.TenantID, DivisionIds: s.divisions,
			ViewerID: s.p.UserID, Q: s.lower, SearchText: s.text, RowLimit: PerKind})
		return conv(rows, func(r q.SearchReadableKnowledgeRow) Knowledge { return knowledgeFrom(q.SearchKnowledgeRow(r)) }), err
	}
	rows, err := qq.SearchKnowledge(ctx, q.SearchKnowledgeParams{TenantID: s.p.TenantID, Q: s.lower, MatchIds: ids,
		AllDivisions: s.all, ViewerID: s.p.UserID, DivisionIds: s.divisions, RowLimit: PerKind})
	return conv(rows, knowledgeFrom), err
}
