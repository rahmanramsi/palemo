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
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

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

func idempotent(r *http.Request, key string) *http.Request {
	r.Header.Set("Idempotency-Key", "projects-test-"+key)
	return r
}

func TestCrossTenantProjectsAre404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret Division")
	prj := f.seedProject(t, other, otherDiv, otherAdmin, "Secret Project")
	ownDiv := f.seedDivision(t, f.tenant, "Ops")
	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))

	p := "/api/v1/projects/" + prj.String()
	for _, r := range []*http.Request{
		req(http.MethodGet, p, f.cookie, ""),
		withIfMatch(http.MethodPatch, p, f.cookie, `{"name":"pwned"}`, "1"),
		withIfMatch(http.MethodDelete, p, f.cookie, "", "1"),
		req(http.MethodDelete, p, f.cookie, ""),
		withIfMatch(http.MethodPut, p+"/people", f.cookie, `{"people":[]}`, "1"),
	} {
		t.Run(r.Method+" "+r.URL.Path, func(t *testing.T) {
			problemOf(t, do(h, r), http.StatusNotFound, httpx.CodeNotFound)
		})
	}
	for key, body := range map[string]string{
		"xt-div": `{"division_id":"` + otherDiv.String() + `","name":"X","start_date":"2026-01-01","finish_date":"2026-02-01"}`,
	} {
		problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, body), key)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}

	problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+otherDiv.String(), f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	if slices.Contains(listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+ownDiv.String(), f.cookie, ""))), prj.String()) {
		t.Error("project list shows another tenant's project")
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM projects WHERE name = 'Secret Project' AND version = 1 AND deleted_at IS NULL`); n != 1 {
		t.Errorf("other tenant's project changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects`); n != 0 {
		t.Errorf("%d projects created from foreign references", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events`); n != 0 {
		t.Errorf("%d audit rows written for rejected cross-tenant requests", n)
	}
}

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

	list := func(div uuid.UUID, cookie string) []string {
		t.Helper()
		return listIDs(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+div.String(), cookie, "")))
	}
	if got, want := list(divA, staffC), sortedStrings(pa); !slices.Equal(got, want) {
		t.Errorf("staff list = %v, want %v", got, want)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+divB.String(), staffC, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects", staffC, "")), http.StatusBadRequest, httpx.CodeInvalidParameter)
	if got, want := list(divB, supC), sortedStrings(pb); !slices.Equal(got, want) {
		t.Errorf("supervisor list = %v, want %v", got, want)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/projects?division_id="+divA.String(), supC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if got, want := slices.Concat(list(divA, mgrC), list(divB, mgrC)), slices.Concat(sortedStrings(pa), sortedStrings(pb)); !slices.Equal(got, want) {
		t.Errorf("manager lists = %v, want %v", got, want)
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
	problemOf(t, do(h, idempotent(req(http.MethodPost, "/api/v1/projects", staffC,
		`{"division_id":"`+divB.String()+`","name":"X","start_date":"2026-01-01","finish_date":"2026-02-01"}`), "vis-b")),
		http.StatusNotFound, httpx.CodeNotFound)
	a := "/api/v1/projects/" + pa.String()
	if w := do(h, req(http.MethodGet, a, staffC, "")); w.Code != http.StatusOK {
		t.Fatalf("staff GET own division project = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPatch, a, staffC, `{"name":"x"}`, "1")), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, req(http.MethodDelete, a, staffC, "")), http.StatusForbidden, httpx.CodeForbidden)

	w := do(h, idempotent(req(http.MethodPost, "/api/v1/projects", staffC,
		`{"division_id":"`+divA.String()+`","name":"Mine","start_date":"2026-01-01","finish_date":"2026-02-01"}`), "vis-a"))
	if w.Code != http.StatusCreated {
		t.Fatalf("staff create in own division = %d %s", w.Code, w.Body)
	}
	if w := do(h, withIfMatch(http.MethodPatch, w.Header().Get("Location"), staffC, `{"name":"Mine 2"}`, "1")); w.Code != http.StatusOK {
		t.Fatalf("creator update = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIfMatch(http.MethodPut, w.Header().Get("Location")+"/people", staffC, `{"people":[]}`, "2")),
		http.StatusForbidden, httpx.CodeForbidden)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE name IN ('PA', 'PB') AND version = 1`); n != 2 {
		t.Errorf("hidden/forbidden writes changed a project")
	}
}

func TestCreateProjectIdempotent(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	mgrCookie := f.login(t, f.addUser(t, f.tenant, "mgr@example.test", "manager"))
	dates := `"division_id":"` + div.String() + `","start_date":"2026-07-01","finish_date":"2026-07-31"`
	create := func(key, b string) *httptest.ResponseRecorder {
		return do(h, idempotent(req(http.MethodPost, "/api/v1/projects", mgrCookie, b), key))
	}
	body := `{` + dates + `,"name":"Q3 launch","description":"Go live"}`
	first := create("prj-1", body)
	if first.Code != http.StatusCreated {
		t.Fatalf("create project = %d %s", first.Code, first.Body)
	}
	again := create("prj-1", body)
	if again.Code != http.StatusCreated || again.Body.String() != first.Body.String() ||
		again.Header().Get("Location") != first.Header().Get("Location") || again.Header().Get("ETag") != first.Header().Get("ETag") {
		t.Fatalf("replay = %d %s, want stored %s", again.Code, again.Body, first.Body)
	}
	problemOf(t, create("prj-1", `{`+dates+`,"name":"Other"}`), http.StatusUnprocessableEntity, idempotency.CodeKeyReused)
	if w := create("prj-2", `{`+dates+`,"name":"From template","template_id":"`+uuid.NewV7().String()+`"}`); w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("template_id accepted: %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/project-templates", mgrCookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	var prj struct {
		TasksTotal int    `json:"tasks_total"`
		StartDate  string `json:"start_date"`
		FinishDate string `json:"finish_date"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &prj); err != nil || prj.TasksTotal != 0 ||
		prj.StartDate != "2026-07-01" || prj.FinishDate != "2026-07-31" {
		t.Fatalf("project body %s (%v)", first.Body, err)
	}
	checks := []struct {
		sql  string
		want int
	}{
		{`SELECT count(*) FROM projects`, 1},
		{`SELECT count(*) FROM projects WHERE source = 'manual' AND description = 'Go live'`, 1},
		{`SELECT count(*) FROM tasks`, 0},
		{`SELECT count(*) FROM audit_events WHERE action = 'project.create' AND after->>'source' = 'manual'`, 1},
	}
	for _, c := range checks {
		if n := f.countRows(t, f.tenant, c.sql); n != c.want {
			t.Errorf("%s = %d, want %d", c.sql, n, c.want)
		}
	}
}

func TestProjectMadeFromTemplateStaysReadable(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	prj := f.seedProject(t, f.tenant, div, f.admin, "Launch")
	f.exec(t, f.tenant, `UPDATE projects SET source = 'template' WHERE id = $1`, prj)
	tpl := uuid.NewV7()
	f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: "project.create", EntityType: audit.EntityProject, EntityID: prj,
		After: audit.Fields{"name": "Launch", "source": "template", "template_id": tpl.String(), "task_count": 2}})
	for _, action := range []string{"project_template.create", "project_template.update", "project_template.delete"} {
		f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: action, EntityType: audit.EntityProjectTemplate, EntityID: tpl,
			After: audit.Fields{"name": "Onboarding", "task_count": 2}})
	}

	path := "/api/v1/projects/" + prj.String()
	w := do(h, withIfMatch(http.MethodPatch, path, f.cookie, `{"name":"Launch 2"}`, "1"))
	if w.Code != http.StatusOK {
		t.Fatalf("update = %d %s", w.Code, w.Body)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM projects WHERE source = 'template' AND name = 'Launch 2'`); n != 1 {
		t.Error("source of an existing project changed")
	}

	act := decodeJSON[linkActivityPage](t, do(h, req(http.MethodGet, path+"/activity", f.cookie, "")), http.StatusOK)
	found := false
	for _, it := range act.Items {
		for _, c := range it.Changes {
			if it.Action == "project.create" && c.Field == "template_id" {
				found = c.After == tpl.String() && c.AfterName == nil
			}
		}
	}
	if !found {
		t.Errorf("project activity lost its template_id change: %+v", act)
	}

	type event struct {
		ID         string         `json:"id"`
		Action     string         `json:"action"`
		EntityName *string        `json:"entity_name"`
		After      map[string]any `json:"after"`
	}
	page := decodeJSON[struct {
		Items []event `json:"items"`
	}](t, do(h, req(http.MethodGet, "/api/v1/audit?entity_type=project_template", f.cookie, "")), http.StatusOK)
	if len(page.Items) != 3 {
		t.Fatalf("%d template audit rows, want 3", len(page.Items))
	}
	for _, e := range page.Items {
		one := decodeJSON[event](t, do(h, req(http.MethodGet, "/api/v1/audit/"+e.ID, f.cookie, "")), http.StatusOK)
		if one.Action != e.Action || one.EntityName != nil || one.After["name"] != "Onboarding" {
			t.Errorf("template audit row = %+v", one)
		}
	}
}

func TestProjectCompleteAndReopen(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, nil)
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
		w := do(h, req(http.MethodGet, "/api/v1/projects?division_id="+div.String(), supC, ""))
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
