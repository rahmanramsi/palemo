package server_test

import (
	"encoding/json/v2"
	"net/http"
	"slices"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type workloadBody struct {
	Totals struct {
		Open    int `json:"open"`
		Overdue int `json:"overdue"`
	} `json:"totals"`
	People []struct {
		User struct {
			ID string `json:"id"`
		} `json:"user"`
		Open    int `json:"open"`
		Overdue int `json:"overdue"`
	} `json:"people"`
}

func workloadOf(t *testing.T, h http.Handler, cookie string, division uuid.UUID) workloadBody {
	t.Helper()
	w := do(h, req(http.MethodGet, "/api/v1/dashboard/workload?division_id="+division.String(), cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("workload = %d %s", w.Code, w.Body)
	}
	var b workloadBody
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatal(err)
	}
	return b
}

func TestOpenWorkLeavesOutTasksOfCancelledProjects(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.seedTeam(t, f.tenant, div, "Ops Team", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	staffCookie, supCookie := f.login(t, staff), f.login(t, sup)

	inProject := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	standalone := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, due_date, created_by, number)
		VALUES ($1, $2, $3, 'Standalone secret', $4, current_date - 1, $5, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`, standalone, f.tenant, div, staff, f.admin)
	f.exec(t, f.tenant, `UPDATE tasks SET due_date = current_date - 1 WHERE id = $1`, inProject.task)

	mine := "/api/v1/tasks?open=true&division_id=" + div.String() + "&assignee_id=" + staff.String()
	personOpen := "/api/v1/tasks?open=true&division_id=" + div.String() + "&assignee_id=" + staff.String()
	overdue := "/api/v1/tasks?overdue=true&division_id=" + div.String()
	teamBoard := "/api/v1/tasks?sort=board&status=todo&open=true&q=secret&division_id=" + div.String()
	both := sortedStrings(inProject.task, standalone)
	only := sortedStrings(standalone)
	check := func(want []string, wantOpen int) {
		t.Helper()
		for _, c := range []struct{ path, cookie string }{
			{mine, staffCookie}, {mine + "&due=overdue", staffCookie}, {mine + "&q=secret", staffCookie},
			{personOpen, supCookie}, {overdue, supCookie}, {overdue + "&q=secret", supCookie},
			{teamBoard, staffCookie}, {teamBoard + "&due=overdue", supCookie},
		} {
			if got := listIDs(t, do(h, req(http.MethodGet, c.path, c.cookie, ""))); !slices.Equal(got, want) {
				t.Fatalf("GET %s = %v, want %v", c.path, got, want)
			}
		}
		wl := workloadOf(t, h, supCookie, div)
		if wl.Totals.Overdue != wantOpen {
			t.Fatalf("workload overdue total = %d, want %d", wl.Totals.Overdue, wantOpen)
		}
		for _, p := range wl.People {
			if p.User.ID == staff.String() && p.Overdue != wantOpen {
				t.Fatalf("workload overdue for staff = %d, want %d", p.Overdue, wantOpen)
			}
		}
	}

	check(both, 2)
	f.exec(t, f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, inProject.project)
	check(only, 1)
	if got := listIDs(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String()+"&project_id="+inProject.project.String(), supCookie, ""))); !slices.Equal(got, sortedStrings(inProject.task)) {
		t.Fatalf("project task list hides the cancelled project's task: %v", got)
	}
	f.exec(t, f.tenant, `UPDATE projects SET status = 'active' WHERE id = $1`, inProject.project)
	check(both, 2)

	openInProject := "/api/v1/tasks?open=true&division_id=" + div.String() + "&project_id=" + inProject.project.String()
	if got := listIDs(t, do(h, req(http.MethodGet, openInProject, supCookie, ""))); !slices.Equal(got, sortedStrings(inProject.task)) {
		t.Fatalf("open=true&project_id = %v", got)
	}
	f.exec(t, f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, inProject.project)
	if got := listIDs(t, do(h, req(http.MethodGet, openInProject, supCookie, ""))); len(got) != 0 {
		t.Fatalf("open=true&project_id of a cancelled project = %v, want none", got)
	}
	f.exec(t, f.tenant, `UPDATE projects SET status = 'active' WHERE id = $1`, inProject.project)
	if got := listIDs(t, do(h, req(http.MethodGet, personOpen+"&status=done", supCookie, ""))); len(got) != 0 {
		t.Fatalf("open=true&status=done = %v, want none", got)
	}
}

func TestAssignedTasksByStatus(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	div := f.seedDivision(t, f.tenant, "Ops")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	other := f.addUser(t, f.tenant, "other@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Ops Team", staff, other)
	staffCookie := f.login(t, staff)

	open := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)
	done, rejected, othersDone := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	for _, r := range []struct {
		id       uuid.UUID
		assignee uuid.UUID
		title    string
		status   string
	}{
		{done, staff, "Report done", "done"},
		{rejected, staff, "Report rejected", "rejected"},
		{othersDone, other, "Report other", "done"},
	} {
		f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, status, completed_at, created_by, number)
			VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $6 = 'done' THEN now() END, $7, (('x' || substr(md5(random()::text), 1, 13))::bit(52)::bigint + 1))`,
			r.id, f.tenant, div, r.title, r.assignee, r.status, f.admin)
	}
	f.exec(t, f.tenant, `UPDATE tasks SET description = 'Reviewed' WHERE id = $1`, done)
	f.exec(t, f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, open.project)

	mine := "/api/v1/tasks?division_id=" + div.String() + "&assignee_id=" + staff.String()
	if got, want := listIDs(t, do(h, req(http.MethodGet, mine+"&status=done", staffCookie, ""))), sortedStrings(done); !slices.Equal(got, want) {
		t.Fatalf("done = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, mine+"&status=rejected", staffCookie, ""))), sortedStrings(rejected); !slices.Equal(got, want) {
		t.Fatalf("rejected = %v, want %v", got, want)
	}
	if got := listIDs(t, do(h, req(http.MethodGet, mine+"&open=true", staffCookie, ""))); len(got) != 0 {
		t.Fatalf("open = %v, want none (task of cancelled project)", got)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, mine+"&q=rejec", staffCookie, ""))), sortedStrings(rejected); !slices.Equal(got, want) {
		t.Fatalf("q = %v, want %v", got, want)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, mine, staffCookie, ""))), sortedStrings(open.task, done, rejected); !slices.Equal(got, want) {
		t.Fatalf("all = %v, want %v (not another person's task)", got, want)
	}

	w := do(h, req(http.MethodGet, mine+"&sort=title&limit=1", staffCookie, ""))
	var first struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
		NextCursor *string `json:"next_cursor"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &first); err != nil || len(first.Items) != 1 || first.NextCursor == nil {
		t.Fatalf("first page: %v %s", err, w.Body)
	}
	if first.Items[0].ID != done.String() {
		t.Fatalf("title order: got %s, want %s", first.Items[0].ID, done)
	}
	if got, want := listIDs(t, do(h, req(http.MethodGet, mine+"&sort=title&limit=1&cursor="+*first.NextCursor, staffCookie, ""))), sortedStrings(rejected); !slices.Equal(got, want) {
		t.Fatalf("second page = %v, want %v", got, want)
	}
	problemOf(t, do(h, req(http.MethodGet, mine+"&sort=title&cursor="+*first.NextCursor+"&q=x", staffCookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div.String()+"&sort=title&assignee_id="+other.String()+"&cursor="+*first.NextCursor, staffCookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidCursor)
	problemOf(t, do(h, req(http.MethodGet, mine+"&status=gone", staffCookie, "")),
		http.StatusBadRequest, httpx.CodeInvalidParameter)
}

func TestAuditFilterByUser(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	subject := f.addUser(t, f.tenant, "subject@example.test", "staff")
	bystander := f.addUser(t, f.tenant, "bystander@example.test", "manager")
	f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: "user.update", EntityType: audit.EntityUser, EntityID: subject,
		Before: audit.Fields{"role": "staff"}, After: audit.Fields{"role": "supervisor"}})
	f.recordAudit(t, f.tenant, subject, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: uuid.NewV7(),
		After: audit.Fields{"title": "By subject"}})
	f.recordAudit(t, f.tenant, subject, audit.Event{Action: "user.update", EntityType: audit.EntityUser, EntityID: subject,
		After: audit.Fields{"locale": "id"}})
	f.recordAudit(t, f.tenant, f.admin, audit.Event{Action: "user.update", EntityType: audit.EntityUser, EntityID: bystander,
		After: audit.Fields{"role": "admin"}})
	f.recordAudit(t, f.tenant, bystander, audit.Event{Action: "task.create", EntityType: audit.EntityTask, EntityID: subject,
		After: audit.Fields{"title": "Task whose id collides"}})
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	f.recordAudit(t, other, otherAdmin, audit.Event{Action: "user.update", EntityType: audit.EntityUser, EntityID: subject,
		After: audit.Fields{"role": "admin"}})

	type item struct {
		Action     string         `json:"action"`
		EntityType string         `json:"entity_type"`
		EntityID   string         `json:"entity_id"`
		After      map[string]any `json:"after"`
	}
	var pg struct {
		Items      []item  `json:"items"`
		NextCursor *string `json:"next_cursor"`
	}
	p := "/api/v1/audit?user_id=" + subject.String()
	w := do(h, req(http.MethodGet, p, f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s = %d %s", p, w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil {
		t.Fatal(err)
	}
	if len(pg.Items) != 3 {
		t.Fatalf("GET %s = %d items, want 3 (2 about, 2 by, 1 both): %s", p, len(pg.Items), w.Body)
	}
	for _, it := range pg.Items {
		if it.After["title"] == "Task whose id collides" || it.After["role"] == "admin" {
			t.Fatalf("GET %s returned an unrelated event: %+v", p, it)
		}
	}

	w = do(h, req(http.MethodGet, p+"&limit=2", f.cookie, ""))
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil || len(pg.Items) != 2 || pg.NextCursor == nil {
		t.Fatalf("first page: %v %s", err, w.Body)
	}
	w = do(h, req(http.MethodGet, p+"&limit=2&cursor="+*pg.NextCursor, f.cookie, ""))
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil || len(pg.Items) != 1 {
		t.Fatalf("second page: %v %s", err, w.Body)
	}

	for _, q := range []string{"&entity_type=user", "&actor_id=" + f.admin.String(), "&entity_type=user&entity_id=" + subject.String()} {
		problemOf(t, do(h, req(http.MethodGet, p+q, f.cookie, "")), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}
	for _, role := range []string{"manager", "supervisor", "staff"} {
		u := f.addUser(t, f.tenant, role+"-audit@example.test", role)
		problemOf(t, do(h, req(http.MethodGet, p, f.login(t, u), "")), http.StatusForbidden, httpx.CodeForbidden)
	}
	otherCookie := f.loginIn(t, other, otherAdmin)
	w = do(h, req(http.MethodGet, "/api/v1/audit?user_id="+subject.String(), otherCookie, ""))
	if err := json.Unmarshal(w.Body.Bytes(), &pg); err != nil || len(pg.Items) != 1 || pg.Items[0].After["role"] != "admin" {
		t.Fatalf("other tenant sees only its own event: %v %s", err, w.Body)
	}
}
