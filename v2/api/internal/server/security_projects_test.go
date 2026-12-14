package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Wave-3 projects security tests (PLAN §7): cross-tenant 404 for projects
// and templates, division read visibility of projects (§2c G2), and
// idempotency of createProject from a template (J-M2).

func (f *fixture) seedProject(t *testing.T, tenant, division, by uuid.UUID, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by)
			VALUES ($1, $2, $3, $4, DATE '2026-01-01', DATE '2026-12-31', $5)`, id, tenant, division, name, by)
		return err
	})
	return id
}

func (f *fixture) seedTemplate(t *testing.T, tenant, by uuid.UUID, name string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO project_templates (id, tenant_id, name, structure_json, created_by)
			VALUES ($1, $2, $3, '{"duration_days":3,"tasks":[{"title":"Secret","description":null,"offset_start_days":0,"offset_due_days":3,"checklist":["x"]}]}', $4)`,
			id, tenant, name, by)
		return err
	})
	return id
}

func idempotent(r *http.Request, key string) *http.Request {
	r.Header.Set("Idempotency-Key", "projects-test-"+key)
	return r
}

// Another tenant's projects and templates → 404 for every operation; never
// listed; using its template or division in createProject reveals nothing.
func TestCrossTenantProjectsAre404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret Division")
	prj := f.seedProject(t, other, otherDiv, otherAdmin, "Secret Project")
	tpl := f.seedTemplate(t, other, otherAdmin, "Secret Template")
	ownDiv := f.seedDivision(t, f.tenant, "Ops")
	// Admins do not create projects (owner decision 2026-12-13): a manager
	// exercises createProject.
	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))

	p, tp := "/api/v1/projects/"+prj.String(), "/api/v1/project-templates/"+tpl.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, p, f.cookie, ""),
		withIfMatch(http.MethodPatch, p, f.cookie, `{"name":"pwned"}`, "1"),
		withIfMatch(http.MethodDelete, p, f.cookie, "", "1"),
		req(http.MethodDelete, p, f.cookie, ""),
		withIfMatch(http.MethodPut, p+"/people", f.cookie, `{"people":[]}`, "1"),
		req(http.MethodGet, tp, f.cookie, ""),
		req(http.MethodDelete, tp, f.cookie, ""),
	} {
		t.Run(r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	// A foreign division or template id in the body → 422 not_found, the
	// same answer as for an id that does not exist; nothing created.
	for key, body := range map[string]string{
		"xt-div": `{"division_id":"` + otherDiv.String() + `","name":"X","start_date":"2026-01-01","finish_date":"2026-02-01"}`,
		"xt-tpl": `{"division_id":"` + ownDiv.String() + `","name":"X","start_date":"2026-01-01","finish_date":"2026-02-01","template_id":"` + tpl.String() + `"}`,
	} {
		problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, body), key)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}

	for _, path := range []string{"/api/v1/projects", "/api/v1/project-templates"} {
		for _, id := range listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))) {
			if id == prj.String() || id == tpl.String() {
				t.Errorf("%s lists another tenant's id %s", path, id)
			}
		}
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM projects WHERE name = 'Secret Project' AND version = 1 AND deleted_at IS NULL`); n != 1 {
		t.Errorf("other tenant's project changed")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM project_templates WHERE version = 1 AND deleted_at IS NULL`); n != 1 {
		t.Errorf("other tenant's template changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects`); n != 0 {
		t.Errorf("%d projects created from foreign references", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows written for rejected cross-tenant requests", n)
	}
}

// Staff and supervisors read only their divisions' projects (list filtered
// in SQL, other divisions 404); writing a readable project they neither
// created nor supervise → 403; managers read all.
func TestProjectDivisionVisibility(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedTeam(t, f.tenant, divA, "A Team", staff)
	f.seedSupervisor(t, f.tenant, divB, sup, f.admin)
	pa, pb := f.seedProject(t, f.tenant, divA, f.admin, "PA"), f.seedProject(t, f.tenant, divB, f.admin, "PB")
	staffC, supC, mgrC := f.login(t, staff), f.login(t, sup), f.login(t, mgr)

	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects", staffC, ""))), sortedStrings(pa); !slices.Equal(got, want) {
		t.Errorf("staff list = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+divB.String(), staffC, ""))), []string{}; !slices.Equal(got, want) {
		t.Errorf("staff list ?division_id=B = %v, want empty", got)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects", supC, ""))), sortedStrings(pb); !slices.Equal(got, want) {
		t.Errorf("supervisor list = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects", mgrC, ""))), sortedStrings(pa, pb); !slices.Equal(got, want) {
		t.Errorf("manager list = %v, want %v", got, want)
	}

	b := "/api/v1/projects/" + pb.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, b, staffC, ""),
		withIfMatch(http.MethodPatch, b, staffC, `{"name":"x"}`, "1"),
		req(http.MethodDelete, b, staffC, ""),
		withIfMatch(http.MethodPut, b+"/people", staffC, `{"people":[]}`, "1"),
	} {
		problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
	}
	// createProject has no 404: an unreadable division reads as not found (422).
	problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", staffC,
		`{"division_id":"`+divB.String()+`","name":"X","start_date":"2026-01-01","finish_date":"2026-02-01"}`), "vis-b")),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	a := "/api/v1/projects/" + pa.String()
	if w := do(h, req(http.MethodGet, a, staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("staff GET own division project = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, a, staffC, `{"name":"x"}`, "1")), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, req(http.MethodDelete, a, staffC, "")), http.StatusForbidden, httpx.CodeForbidden)

	// A division member may create (Q6) and then edit their own project.
	w := do(h, idempotent(req(http.MethodPost, "/api/v1/projects", staffC,
		`{"division_id":"`+divA.String()+`","name":"Mine","start_date":"2026-01-01","finish_date":"2026-02-01"}`), "vis-a"))
	if w.Code != http.StatusCreated {
		t.Fatalf("staff create in own division = %d %s", w.Code, w.Body)
	}
	if w := do(h, withIfMatch(http.MethodPatch, w.Header().Get("Location"), staffC, `{"name":"Mine 2"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("creator update = %d %s", w.Code, w.Body)
	}
	// ...but not pick its members/reviewers (reviewers approve its tasks).
	problemOf(t, do(h, withIfMatch(http.MethodPut, w.Header().Get("Location")+"/people", staffC, `{"people":[]}`, "2")),
		http.StatusForbidden, httpx.CodeForbidden)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE name IN ('PA', 'PB') AND version = 1`); n != 2 {
		t.Errorf("hidden/forbidden writes changed a project")
	}
}

// createProject from a template: one project + its tasks + checklist in one
// transaction with dates = start_date + offsets; the same Idempotency-Key
// replays the stored response and creates nothing twice; the same key with
// another payload → 422 idempotency_key_reused.
func TestCreateProjectFromTemplateIdempotent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")

	w := do(h, idempotent(req(http.MethodPost, "/api/v1/project-templates", f.cookie, `{"name":"Launch","tasks":[
		{"title":"Plan","offset_start_days":0,"offset_due_days":2,"checklist":["Scope","Budget"]},
		{"title":"Ship","description":"Go live","offset_start_days":5,"offset_due_days":9,"checklist":["Deploy"]}]}`), "tpl-1"))
	if w.Code != http.StatusCreated {
		t.Fatalf("create template = %d %s", w.Code, w.Body)
	}
	var tpl struct {
		ID           string `json:"id"`
		DurationDays int    `json:"duration_days"`
		TaskCount    int    `json:"task_count"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &tpl); err != nil || tpl.TaskCount != 2 || tpl.DurationDays != 9 {
		t.Fatalf("template body %s (%v)", w.Body, err)
	}

	body := `{"division_id":"` + div.String() + `","name":"Q3 launch","start_date":"2026-07-01","finish_date":"2026-07-31","template_id":"` + tpl.ID + `"}`
	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager")) // admins do not create projects
	create := func(key, b string) *httptest.ResponseRecorder {
		return do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, b), key))
	}
	first := create("prj-1", body)
	if first.Code != http.StatusCreated {
		t.Fatalf("create project = %d %s", first.Code, first.Body)
	}
	again := create("prj-1", body)
	if again.Code != http.StatusCreated || again.Body.String() != first.Body.String() ||
		again.Header().Get("Location") != first.Header().Get("Location") || again.Header().Get("ETag") != first.Header().Get("ETag") {
		t.Fatalf("replay = %d %s, want stored %s", again.Code, again.Body, first.Body)
	}
	problemOf(t, create("prj-1", `{"division_id":"`+div.String()+`","name":"Other","start_date":"2026-07-01","finish_date":"2026-07-31","template_id":"`+tpl.ID+`"}`),
		http.StatusUnprocessableEntity, idempotency.CodeKeyReused)

	var prj struct {
		ID         string `json:"id"`
		TasksTotal int    `json:"tasks_total"`
		TemplateID string `json:"template_id"`
		Risk       string `json:"risk"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &prj); err != nil || prj.TasksTotal != 2 || prj.TemplateID != tpl.ID {
		t.Fatalf("project body %s (%v)", first.Body, err)
	}
	checks := []struct {
		sql  string
		want int
	}{
		{`SELECT count(*) FROM projects WHERE source = 'template'`, 1},
		{`SELECT count(*) FROM tasks`, 2},
		{`SELECT count(*) FROM checklist_items`, 3},
		{`SELECT count(*) FROM tasks WHERE title = 'Plan' AND position = 0 AND start_date = DATE '2026-07-01' AND due_date = DATE '2026-07-03'`, 1},
		{`SELECT count(*) FROM tasks WHERE title = 'Ship' AND description = 'Go live' AND start_date = DATE '2026-07-06' AND due_date = DATE '2026-07-10'`, 1},
		{`SELECT count(*) FROM checklist_items c JOIN tasks t ON t.id = c.task_id WHERE t.title = 'Plan' AND c.title = 'Budget' AND c.position = 1`, 1},
		{`SELECT count(*) FROM audit_events WHERE action = 'project.create'`, 1},
	}
	for _, c := range checks {
		if n := f.countRows(t, f.tenant, c.sql); n != c.want {
			t.Errorf("%s = %d, want %d", c.sql, n, c.want)
		}
	}
}

// Wave-5 project completion: completing with an open task → 409
// project_has_open_tasks and nothing changes; can_complete follows the task
// state (list and detail); a supervisor may complete but not reopen a
// completed project (403, unchanged); a manager reopens it (completed_at null).
func TestProjectCompleteAndReopen(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil) // project with one `todo` task
	supC, mgrC := f.login(t, sup), f.login(t, mgr)
	path := "/api/v1/projects/" + s.project.String()

	type proj struct {
		ID          string  `json:"id"`
		Status      string  `json:"status"`
		Version     int     `json:"version"`
		CompletedAt *string `json:"completed_at"`
		Permissions struct {
			CanComplete bool `json:"can_complete"`
			CanReopen   bool `json:"can_reopen"`
		} `json:"permissions"`
	}
	decode := func(w *httptest.ResponseRecorder) proj {
		t.Helper()
		if w.Code != http.StatusOK {
			t.Fatalf("status = %d %s", w.Code, w.Body)
		}
		var p proj
		if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p
	}
	listFlag := func() bool {
		t.Helper()
		var page struct {
			Items []proj `json:"items"`
		}
		w := do(h, req(http.MethodGet, "/api/v1/projects", supC, ""))
		if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil || len(page.Items) != 1 {
			t.Fatalf("list = %d %s", w.Code, w.Body)
		}
		return page.Items[0].Permissions.CanComplete
	}
	state := func() (status string, completed bool) {
		t.Helper()
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT status, completed_at IS NOT NULL FROM projects WHERE id = $1`, s.project).Scan(&status, &completed)
		})
		return status, completed
	}

	if decode(do(h, req(http.MethodGet, path, supC, ""))).Permissions.CanComplete || listFlag() {
		t.Error("can_complete = true with an open task")
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, supC, `{"status":"completed"}`, "1")),
		http.StatusConflict, "project_has_open_tasks")
	if st, c := state(); st != "active" || c {
		t.Fatalf("after 409: status %q completed_at set %v", st, c)
	}

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, s.task)
		return err
	})
	if !decode(do(h, req(http.MethodGet, path, supC, ""))).Permissions.CanComplete || !listFlag() {
		t.Error("can_complete = false with every task done")
	}
	p := decode(do(h, withIfMatch(http.MethodPatch, path, supC, `{"status":"completed"}`, "1")))
	if p.Status != "completed" || p.CompletedAt == nil || p.Permissions.CanComplete || p.Permissions.CanReopen {
		t.Fatalf("complete = %+v", p)
	}

	problemOf(t, do(h, withIfMatch(http.MethodPatch, path, supC, `{"status":"active"}`, "2")),
		http.StatusForbidden, httpx.CodeForbidden)
	if st, c := state(); st != "completed" || !c {
		t.Fatalf("after supervisor reopen 403: status %q completed_at set %v", st, c)
	}

	if !decode(do(h, req(http.MethodGet, path, mgrC, ""))).Permissions.CanReopen {
		t.Error("manager can_reopen = false on a completed project")
	}
	p = decode(do(h, withIfMatch(http.MethodPatch, path, mgrC, `{"status":"active"}`, "2")))
	if p.Status != "active" || p.CompletedAt != nil {
		t.Fatalf("manager reopen = %+v", p)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'project.update'`, s.project); n != 2 {
		t.Errorf("project.update audit events = %d, want 2", n)
	}
}

// AUTHZ-1: deleting a completed project follows the reopen rule (admin,
// manager): the supervisor of its division and its staff creator get 403 and
// can_delete=false; a manager deletes it (204). Cancelled and active projects
// stay deletable by the supervisor.
func TestDeleteCompletedProjectNeedsManager(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	supC, mgrC, staffC := f.login(t, sup), f.login(t, mgr), f.login(t, staff)

	withStatus := func(by uuid.UUID, name, status string) string {
		t.Helper()
		id := f.seedProject(t, f.tenant, div, by, name)
		if status != "active" {
			f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
				_, err := tx.Exec(context.Background(), `UPDATE projects SET status = $2,
					completed_at = CASE WHEN $2 = 'completed' THEN now() END WHERE id = $1`, id, status)
				return err
			})
		}
		return "/api/v1/projects/" + id.String()
	}
	canDelete := func(path, cookie string) bool {
		t.Helper()
		w := do(h, req(http.MethodGet, path, cookie, ""))
		var p struct {
			Permissions struct {
				CanDelete bool `json:"can_delete"`
			} `json:"permissions"`
		}
		if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &p) != nil {
			t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
		}
		return p.Permissions.CanDelete
	}

	completed := withStatus(staff, "Done", "completed")
	for name, c := range map[string]string{"supervisor": supC, "creator": staffC} {
		if canDelete(completed, c) {
			t.Errorf("%s can_delete = true on a completed project", name)
		}
		problemOf(t, do(h, req(http.MethodDelete, completed, c, "")), http.StatusForbidden, httpx.CodeForbidden)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE name = 'Done' AND deleted_at IS NULL`); n != 1 {
		t.Fatal("completed project deleted by a supervisor/creator")
	}
	if !canDelete(completed, mgrC) {
		t.Error("manager can_delete = false on a completed project")
	}
	if w := do(h, req(http.MethodDelete, completed, mgrC, "")); w.Code != http.StatusNoContent {
		t.Fatalf("manager DELETE completed = %d %s", w.Code, w.Body)
	}

	for _, st := range []string{"cancelled", "active"} {
		path := withStatus(f.admin, "P "+st, st)
		if !canDelete(path, supC) {
			t.Errorf("supervisor can_delete = false on a %s project", st)
		}
		if w := do(h, req(http.MethodDelete, path, supC, "")); w.Code != http.StatusNoContent {
			t.Errorf("supervisor DELETE %s = %d %s", st, w.Code, w.Body)
		}
	}
}
