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

// Wave-3 tasks security tests (PLAN §7, lean): cross-tenant 404 for tasks
// and checklist items, division read visibility (§2c G2) for tasks, and the
// single-parent rule (API 422 task_parent_conflict + DB CHECK).

type taskSeed struct {
	objective, kpi, project, task, item uuid.UUID
}

// seedTaskWork seeds an objective + KPI, a project, and one task (with one
// checklist item) in division (owner role, app.tenant_id set).
func (f *fixture) seedTaskWork(t *testing.T, tenant, division, by uuid.UUID, assignee *uuid.UUID) taskSeed {
	t.Helper()
	s := taskSeed{objective: uuid.NewV7(), kpi: uuid.NewV7(), project: uuid.NewV7(), task: uuid.NewV7(), item: uuid.NewV7()}
	today := progress.DateOf(time.Now(), progress.Location) // organization calendar day (handlers.Deps.Today)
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
			{`INSERT INTO tasks (id, tenant_id, division_id, project_id, title, assignee_id, due_date, created_by) VALUES ($1, $2, $3, $4, 'Secret task', $5, $6, $7)`,
				[]any{s.task, tenant, division, s.project, assignee, today, by}},
			{`INSERT INTO checklist_items (id, tenant_id, task_id, title) VALUES ($1, $2, $3, 'Step')`,
				[]any{s.item, tenant, s.task}},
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

// Another tenant's task and checklist item: read, update, delete and
// checklist create/update/delete → 404; nothing changes in tenant B.
func TestTaskCrossTenantIs404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	div := f.seedDivision(t, other, "Secret Division")
	s := f.seedTaskWork(t, other, div, otherAdmin, &otherAdmin)

	tp := "/api/v1/tasks/" + s.task.String()
	ip := tp + "/checklist/" + s.item.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, tp, f.cookie, ""),
		withIfMatch(http.MethodPatch, tp, f.cookie, `{"title":"pwned"}`, "1"),
		withIfMatch(http.MethodPatch, tp, f.cookie, `{"status":"in_progress"}`, "1"),
		withIfMatch(http.MethodDelete, tp, f.cookie, "", "1"),
		req(http.MethodDelete, tp, f.cookie, ""),
		withIdemKey(req(http.MethodPost, tp+"/checklist", f.cookie, `{"title":"x"}`)),
		withIfMatch(http.MethodPatch, ip, f.cookie, `{"done":true}`, "1"),
		withIfMatch(http.MethodPatch, ip, f.cookie, `{"title":"pwned"}`, "1"),
		req(http.MethodDelete, ip, f.cookie, ""),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	// Lists never leak the other tenant's task (admin sees all divisions of its own tenant).
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks", f.cookie, ""))); len(ids) != 0 {
		t.Fatalf("GET /tasks leaked %v", ids)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?project_id="+s.project.String(), f.cookie, ""))); len(ids) != 0 {
		t.Fatalf("GET /tasks?project_id leaked %v", ids)
	}
	// Title search (owner-side candidate ids, 000014) stays tenant-scoped.
	for _, p := range []string{"/api/v1/tasks?q=secret", "/api/v1/tasks?q=sec%20ta&project_id=" + s.project.String(), "/api/v1/me/tasks?q=secret"} {
		if ids := listIDs(t, do(h, req(http.MethodGet, p, f.cookie, ""))); len(ids) != 0 {
			t.Fatalf("GET %s leaked %v", p, ids)
		}
	}
	// Creating a task under B's KPI/project or in B's division is refused.
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"x"}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	ownDiv := f.seedDivision(t, f.tenant, "Own")
	for _, parent := range []string{`"kpi_id":"` + s.kpi.String() + `"`, `"project_id":"` + s.project.String() + `"`} {
		problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
			`{"division_id":"`+ownDiv.String()+`","title":"x",`+parent+`}`))), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}

	if n := f.countRows(t, other, `SELECT count(*) FROM tasks WHERE id = $1 AND title = 'Secret task' AND status = 'todo' AND version = 1 AND deleted_at IS NULL`, s.task); n != 1 {
		t.Fatal("tenant B's task changed")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM checklist_items WHERE task_id = $1 AND title = 'Step' AND NOT is_done AND version = 1`, s.task); n != 1 {
		t.Fatal("tenant B's checklist changed")
	}
}

// Staff/supervisor see only tasks of their divisions (404 otherwise, lists
// filtered in SQL); the assignee always reads their own task; any division
// member may create a standalone task, a non-member may not (403).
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
	bMine := f.seedTaskWork(t, f.tenant, divB, f.admin, &staff) // staff is assignee outside their division

	// Staff: A readable, B hidden (404), own assignment in B readable.
	if w := do(h, req(http.MethodGet, "/api/v1/tasks/"+a.task.String(), staffCookie, "")); w.Code != http.StatusOK {
		t.Fatalf("staff GET own-division task = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+b.task.String(), staffCookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+b.task.String(), staffCookie, `{"title":"x"}`, "1")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+b.task.String()+"/checklist/"+b.item.String(), staffCookie, `{"done":true}`, "1")),
		http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, "/api/v1/tasks/"+bMine.task.String(), staffCookie, "")); w.Code != http.StatusOK {
		t.Fatalf("assignee GET task in other division = %d %s", w.Code, w.Body)
	}

	// Lists: division-filtered in SQL; my tasks spans divisions.
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks", staffCookie, ""))), sortedStrings(a.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /tasks = %v, want %v", got, want)
	}
	// Title search applies the same division filter (every seeded task is "Secret task").
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?q=SECRET%20t", staffCookie, ""))), sortedStrings(a.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /tasks?q = %v, want %v (not B's task)", got, want)
	}
	// An unreadable ?division_id= is 404 (like getDivision), also for an assignee of one of its tasks.
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+divB.String(), staffCookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?project_id="+b.project.String(), staffCookie, ""))); len(got) != 0 {
		t.Fatalf("staff GET /tasks?project_id=B = %v", got)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks", supCookie, ""))), sortedStrings(b.task, bMine.task); !slices.Equal(got, want) {
		t.Fatalf("supervisor GET /tasks = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/tasks?due=today", staffCookie, ""))), sortedStrings(a.task, bMine.task); !slices.Equal(got, want) {
		t.Fatalf("staff GET /me/tasks = %v, want %v", got, want)
	}

	// Create: member of A → 201 (standalone, assigned to self); B → 403;
	// assignee outside the division → 422.
	w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divA.String()+`","title":"Mine","assignee_id":"`+staff.String()+`","checklist":[{"title":"one"}]}`)))
	if w.Code != http.StatusCreated {
		t.Fatalf("staff create in A = %d %s", w.Code, w.Body)
	}
	var created struct {
		ID      string `json:"id"`
		Context struct {
			Type string `json:"type"`
		} `json:"context"`
		Checklist []struct {
			ID string `json:"id"`
		} `json:"checklist"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &created); err != nil || created.Context.Type != "standalone" || len(created.Checklist) != 1 {
		t.Fatalf("create body: %v %s", err, w.Body)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divB.String()+`","title":"No"}`))), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", supCookie,
		`{"division_id":"`+divB.String()+`","title":"No","assignee_id":"`+staff.String()+`"}`))), http.StatusUnprocessableEntity, tasks.CodeAssigneeNotInDivision)
	// Staff (not the KPI PIC, not a supervisor) cannot add KPI tasks.
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffCookie,
		`{"division_id":"`+divA.String()+`","title":"No","kpi_id":"`+a.kpi.String()+`"}`))), http.StatusForbidden, httpx.CodeForbidden)

	// Assignee ticks the checklist: done_by = assignee, audited.
	ip := "/api/v1/tasks/" + created.ID + "/checklist/" + created.Checklist[0].ID
	if w := do(h, withIfMatch(http.MethodPatch, ip, staffCookie, `{"done":true}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("tick = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM checklist_items WHERE id = $1 AND is_done AND done_by = $2 AND done_at IS NOT NULL`,
		uuid.MustParse(created.Checklist[0].ID), staff); n != 1 {
		t.Fatal("tick did not record done_at/done_by")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'checklist_item.update' AND actor_id = $1`, staff); n != 1 {
		t.Fatal("tick not audited")
	}
	// Stale If-Match → 412; clients cannot set review/done directly.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, ip, staffCookie, `{"done":false}`, "1")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+created.ID, staffCookie, `{"status":"done"}`, "1")),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
}

// A task has at most one parent: the API answers 422 task_parent_conflict
// and the DB CHECK rejects a direct insert with both kpi_id and project_id.
func TestTaskSingleParent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)

	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", f.cookie,
		`{"division_id":"`+div.String()+`","title":"Both","kpi_id":"`+s.kpi.String()+`","project_id":"`+s.project.String()+`"}`))),
		http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	// PATCH adding a KPI to a project task (project kept) → same rule.
	problemOf(t, do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie, `{"kpi_id":"`+s.kpi.String()+`"}`, "1")),
		http.StatusUnprocessableEntity, tasks.CodeTaskParentConflict)
	// Moving it from the project to the KPI is fine.
	if w := do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+s.task.String(), f.cookie,
		`{"kpi_id":"`+s.kpi.String()+`","project_id":null}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("move to KPI = %d %s", w.Code, w.Body)
	}

	// Direct insert as the application role inside the tenant (RLS satisfied), bypassing the API.
	ctx := context.Background()
	err := pgx.BeginFunc(ctx, f.db.App, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, f.tenant.String()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO tasks (tenant_id, division_id, kpi_id, project_id, title, created_by) VALUES ($1, $2, $3, $4, 'Both', $5)`,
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

// Review fixes (wave 3): deleting a task of a past-year KPI follows the KPI
// rule (supervisor → 403 objective_year_closed; admin allowed), and the
// assignee alone changes only the work state (status), not other fields.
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
		_, err := tx.Exec(ctx, `INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, created_by) VALUES ($1, $2, $3, $4, 'KPI task', $5)`,
			kpiTask, f.tenant, div, s.kpi, sup)
		return err
	})
	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/tasks/"+kpiTask.String(), supC, "")), http.StatusForbidden, "objective_year_closed")
	if w := do(h, req(http.MethodDelete, "/api/v1/tasks/"+kpiTask.String(), f.cookie, "")); w.Code != http.StatusNoContent {
		t.Fatalf("admin delete past-year KPI task = %d %s", w.Code, w.Body)
	}

	task := "/api/v1/tasks/" + s.task.String()
	problemOf(t, do(h, withIfMatch(http.MethodPatch, task, staffC, `{"title":"x"}`, "1")), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, withIfMatch(http.MethodPatch, task, staffC, `{"status":"in_progress"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("assignee status change = %d %s", w.Code, w.Body)
	}
}
