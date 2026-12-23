package server_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"slices"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/progress"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

type taskSeed struct {
	objective, kpi, project, task uuid.UUID
}

func (f *fixture) seedTaskWork(t *testing.T, tenant, division, by uuid.UUID, assignee *uuid.UUID) taskSeed {
	t.Helper()
	s := taskSeed{objective: uuid.NewV7(), kpi: uuid.NewV7(), project: uuid.NewV7(), task: uuid.NewV7()}
	today := progress.DateOf(time.Now(), progress.Location)
	year := today.Year()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{seedMissionSQL, []any{tenant, division}},
			{`INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id) VALUES ($1, $2, $3, $4, 'O', $5, ` + firstMissionSQL + `)`,
				[]any{s.objective, tenant, division, year, by}},
			{`INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, target, weight, created_by) VALUES ($1, $2, $3, $4, 'K', 10, 100, $5)`,
				[]any{s.kpi, tenant, division, s.objective, by}},
			{`INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, 'P', current_date, current_date + 30, $4)`,
				[]any{s.project, tenant, division, by}},
			{`INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, due_date, created_by, number) VALUES ($1, $2, $3, $4, 'Secret task', $5, $6, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
				[]any{s.task, tenant, division, s.project, assignee, today, by}},
		} {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		return nil
	})
	return s
}

func withIdemKey(r *http.Request) *http.Request {
	r.Header.Set("Idempotency-Key", uuid.NewV7().String())
	return r
}

func TestTaskCrossTenantIs404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	div := f.seedDivision(t, other, "Secret Division")
	s := f.seedTaskWork(t, other, div, otherAdmin, &otherAdmin)

	tp := "/api/v1/tasks/" + s.task.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, tp, f.cookie, ""),
		withIfMatch(http.MethodPatch, tp, f.cookie, `{"title":"pwned"}`, "1"),
		withIfMatch(http.MethodPatch, tp, f.cookie, `{"status":"in_progress"}`, "1"),
		withIfMatch(http.MethodDelete, tp, f.cookie, "", "1"),
		req(http.MethodDelete, tp, f.cookie, ""),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String()+"&project_id="+s.project.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	ownDiv := f.seedDivision(t, f.tenant, "Own")
	own := "/api/v1/tasks?division_id=" + ownDiv.String()
	for _, p := range []string{own, own + "&project_id=" + s.project.String(), own + "&q=secret", own + "&q=sec%20ta&project_id=" + s.project.String(),
		own + "&q=secret&assignee_id=" + f.admin.String(), own + "&q=secret&assignee_id=" + otherAdmin.String()} {
		if ids := listIDs(t, do(h, req(http.MethodGet, p, f.cookie, ""))); len(ids) != 0 {
			t.Fatalf("GET %s leaked %v", p, ids)
		}
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"x"}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	for _, parent := range []string{`"kpi_id":"` + s.kpi.String() + `"`, `"project_id":"` + s.project.String() + `"`} {
		problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
			`{"division_id":"`+ownDiv.String()+`","title":"x",`+parent+`}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}

	if n := f.countRows(t, other, `SELECT count(*) FROM tasks WHERE id = $1 AND title = 'Secret task' AND status = 'todo' AND version = 1 AND deleted_at IS NULL`, s.task); n != 1 {
		t.Fatal("tenant B's task changed")
	}
}

func TestTaskDivisionVisibility(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, divA, "Team A", staff)
	f.seedSupervisor(t, f.tenant, divB, sup, f.admin)
	staffCookie, supCookie := f.login(t, staff), f.login(t, sup)

	a := f.seedTaskWork(t, f.tenant, divA, f.admin, &staff)
	b := f.seedTaskWork(t, f.tenant, divB, f.admin, nil)
	bMine := f.seedTaskWork(t, f.tenant, divB, f.admin, &staff)

	if w := do(h, req(http.MethodGet, "/api/v1/tasks/"+a.task.String(), staffCookie, "")); w.Code != http.StatusOK {
		t.Fatalf("staff GET own-division task = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+b.task.String(), staffCookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+b.task.String(), staffCookie, `{"title":"x"}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+bMine.task.String(), staffCookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	listA := "/api/v1/tasks?division_id=" + divA.String()
	if got, want := listIDs(t, do(h, req(http.MethodGet, listA, staffCookie, ""))), sortedStrings(a.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /tasks = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, listA+"&q=SECRET%20t", staffCookie, ""))), sortedStrings(a.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /tasks?q = %v, want %v (not B's task)", got, want)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String(), staffCookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks", staffCookie, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	if got := listIDs(t, do(h, req(http.MethodGet, listA+"&project_id="+b.project.String(), staffCookie, ""))); len(got) != 0 {
		t.Fatalf("staff GET /tasks?project_id=B = %v", got)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String(), supCookie, ""))), sortedStrings(b.task, bMine.task); !slices.Equal(got, want) {
		t.Fatalf("supervisor GET /tasks = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, listA+"&due=today&assignee_id="+staff.String(), staffCookie, ""))), sortedStrings(a.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /tasks?assignee_id=me = %v, want %v", got, want)
	}

	w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divA.String()+`","title":"Mine","assignee_id":"`+staff.String()+`"}`)))
	if w.Code != http.StatusCreated {
		t.Fatalf("staff create in A = %d %s", w.Code, w.Body)
	}
	var created struct {
		ID      string `json:"id"`
		Context struct {
			Type string `json:"type"`
		} `json:"context"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || created.Context.Type != "standalone" {
		t.Fatalf("create body: %v %s", err, w.Body)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divB.String()+`","title":"No"}`))), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", supCookie,
		`{"division_id":"`+divB.String()+`","title":"No","assignee_id":"`+staff.String()+`"}`))), http.StatusUnprocessableEntity, tasks.CodeAssigneeNotInDivision)
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divA.String()+`","title":"No","kpi_id":"`+b.kpi.String()+`"}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)

	cp := problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divA.String()+`","title":"Old","checklist":[{"title":"one"}]}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	if len(cp.Errors) != 1 || cp.Errors[0].Field != "checklist" || cp.Errors[0].Code != "unknown_field" {
		t.Fatalf("create with checklist errors = %+v", cp.Errors)
	}
	for _, r := range []*http.Request{
		withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+created.ID+"/checklist", staffCookie, `{"title":"x"}`)),
		withIfMatch(http.MethodPatch, "/api/v1/tasks/"+created.ID+"/checklist/"+uuid.NewV7().String(), staffCookie, `{"done":true}`, "1"),
	} {
		if w := do(h, r); w.Code != http.StatusNotFound && w.Code != http.StatusMethodNotAllowed {
			t.Fatalf("%s %s = %d, want no checklist route", r.Method, r.URL.Path, w.Code)
		}
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+created.ID, staffCookie, `{"status":"done"}`, "1")),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
}

func TestTaskSingleParent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)

	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"Both","kpi_id":"`+s.kpi.String()+`","project_id":"`+s.project.String()+`"}`))),
		http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie, `{"kpi_id":"`+s.kpi.String()+`"}`, "1")),
		http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie,
		`{"kpi_id":"`+s.kpi.String()+`","project_id":null}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("move to KPI = %d %s", w.Code, w.Body)
	}

	ctx := context.Background()
	err := pgx.BeginFunc(ctx, f.db.App, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, f.tenant.String()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO tasks (tenant_id, division_id, kpi_id, project_id, title, created_by, number) VALUES ($1, $2, $3, $4, 'Both', $5, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
			f.tenant, div, s.kpi, s.project, f.admin)
		return err
	})
	pgErr, ok := errors.AsType[*pgconn.PgError](err)
	if !ok || pgErr.Code != "23514" {
		t.Fatalf("direct insert with two parents: err = %v, want check_violation 23514", err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE title = 'Both'`); n != 0 {
		t.Fatalf("%d task(s) with two parents exist", n)
	}
}

func TestTaskKpiDeleteAndAssigneeRules(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffC, supC := f.login(t, staff), f.login(t, sup)

	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	kpiTask := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `UPDATE objectives SET year = year - 1 WHERE id = $1`, s.objective); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, created_by, number) VALUES ($1, $2, $3, $4, 'KPI task', $5, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
			kpiTask, f.tenant, div, s.kpi, sup)
		return err
	})
	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/tasks/"+kpiTask.String(), supC, "")), http.StatusForbidden, "objective_year_closed")
	if w := do(h, req(http.MethodDelete, "/api/v1/tasks/"+kpiTask.String(), f.cookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("admin delete past-year KPI task = %d %s", w.Code, w.Body)
	}

	task := "/api/v1/tasks/" + s.task.String()
	if w := do(h, withIfMatch(http.MethodPatch, task, staffC, `{"title":"x"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("assignee title change = %d %s", w.Code, w.Body)
	}
	if w := do(h, withIfMatch(http.MethodPatch, task, staffC, `{"status":"in_progress"}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("assignee status change = %d %s", w.Code, w.Body)
	}
}
