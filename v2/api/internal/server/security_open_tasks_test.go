package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

var everyTaskStatus = []string{tasks.StatusBacklog, tasks.StatusTodo, tasks.StatusInProgress, tasks.StatusReview,
	tasks.StatusBlocked, tasks.StatusDone, tasks.StatusRejected}

func openTaskStatus(s string) bool { return s != tasks.StatusDone && s != tasks.StatusRejected }

func TestOpenTaskCountsMatchEverywhere(t *testing.T) {
	t.Parallel()
	r := newRecurringFixture(t)
	f, h := r.fixture, r.h
	today := jakartaToday()
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	f.addMember(t, f.tenant, r.div, sup, "supervisor")

	var overdueIDs, openIDs []string
	number := 0
	for _, st := range everyTaskStatus {
		for _, due := range []time.Time{today.AddDate(0, 0, -10), today} {
			number++
			id := uuid.NewV7()
			f.exec(t, f.tenant, `INSERT INTO tasks (id, tenant_id, division_id, title, assignee_id, created_by, due_date, status, completed_at, number)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $8 = 'done' THEN now() END, $9)`,
				id, f.tenant, r.div, "Task "+st, r.staff, f.admin, due, st, number)
			if !openTaskStatus(st) {
				continue
			}
			openIDs = append(openIDs, id.String())
			if due.Before(today) {
				overdueIDs = append(overdueIDs, id.String())
			}
		}
	}
	slices.Sort(overdueIDs)
	slices.Sort(openIDs)
	if len(overdueIDs) != 5 || len(openIDs) != 10 {
		t.Fatalf("dataset: %d overdue, %d open", len(overdueIDs), len(openIDs))
	}

	div := r.div.String()
	for path, want := range map[string][]string{
		"/api/v1/tasks?overdue=true&division_id=" + div:                                   overdueIDs,
		"/api/v1/tasks?due=overdue&division_id=" + div:                                    overdueIDs,
		"/api/v1/tasks?open=true&due=overdue&division_id=" + div:                          overdueIDs,
		"/api/v1/tasks?open=true&division_id=" + div:                                      openIDs,
		"/api/v1/tasks?open=true&sort=title&division_id=" + div:                           openIDs,
		"/api/v1/tasks?open=true&division_id=" + div + "&assignee_id=" + r.staff.String(): openIDs,
		"/api/v1/tasks?open=true&q=Task&division_id=" + div:                               openIDs,
	} {
		if got := listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))); !slices.Equal(got, want) {
			t.Fatalf("GET %s = %d tasks, want %d", path, len(got), len(want))
		}
	}
	for _, st := range everyTaskStatus {
		path := "/api/v1/tasks?open=true&status=" + st + "&division_id=" + div
		want := 0
		if openTaskStatus(st) {
			want = 2
		}
		if got := listIDs(t, do(h, req(http.MethodGet, path, f.cookie, ""))); len(got) != want {
			t.Fatalf("GET %s = %d tasks, want %d", path, len(got), want)
		}
	}

	w := do(h, req(http.MethodGet, "/api/v1/dashboard/divisions/"+div, f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("division dashboard = %d %s", w.Code, w.Body)
	}
	var dash struct {
		OverdueTaskCount int `json:"overdue_task_count"`
		TopOverdueTasks  []struct {
			Status string `json:"status"`
		} `json:"top_overdue_tasks"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &dash); err != nil {
		t.Fatal(err)
	}
	if dash.OverdueTaskCount != len(overdueIDs) || len(dash.TopOverdueTasks) == 0 {
		t.Fatalf("division dashboard overdue = %d (%d listed), want %d", dash.OverdueTaskCount, len(dash.TopOverdueTasks), len(overdueIDs))
	}
	for _, it := range dash.TopOverdueTasks {
		if !openTaskStatus(it.Status) {
			t.Fatalf("closed task among top overdue: %s", it.Status)
		}
	}

	wl := workloadOf(t, h, f.cookie, r.div)
	if wl.Totals.Overdue != len(overdueIDs) || wl.Totals.Open != len(openIDs)-len(overdueIDs) {
		t.Fatalf("workload totals = %+v, want overdue %d, open this week %d", wl.Totals, len(overdueIDs), len(openIDs)-len(overdueIDs))
	}

	date := today.Format(time.DateOnly)
	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: r.div, Date: date}); err != nil || n != 1 {
		t.Fatalf("team digest inserted %d (%v)", n, err)
	}
	if n, err := collab.NotifyManagerDigest(context.Background(), f.db.App, collab.ManagerDigestArgs{TenantID: f.tenant, Date: date}); err != nil || n < 1 {
		t.Fatalf("manager digest inserted %d (%v)", n, err)
	}
	for _, c := range []struct {
		user  uuid.UUID
		scope string
	}{{sup, "division"}, {mgr, "organization"}} {
		if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'team_digest'
			AND digest_scope = $2 AND overdue_count = $3`, c.user, c.scope, len(overdueIDs)); n != 1 {
			t.Fatalf("%s digest with overdue_count %d = %d rows", c.scope, len(overdueIDs), n)
		}
	}

	if n, err := collab.NotifyDueSoon(context.Background(), f.db.App, collab.DueSoonArgs{TenantID: f.tenant, DivisionID: r.div, Date: date}); err != nil ||
		n != int64(len(openIDs)-len(overdueIDs)) {
		t.Fatalf("due today notifications = %d (%v), want %d", n, err, len(openIDs)-len(overdueIDs))
	}
}

func TestBacklogBlockedStatusSecurity(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	peer := f.addUser(t, f.tenant, "peer@example.test", "staff")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "Team A", staff, peer)
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	staffC, peerC, outC := f.login(t, staff), f.login(t, peer), f.login(t, outsider)
	otherTenant := f.db.SeedTenant(t, "Other")
	otherC := f.loginIn(t, otherTenant, f.addUser(t, otherTenant, "admin@other.test", "admin"))
	base := `{"division_id":"` + divA.String() + `","assignee_ids":["` + staff.String() + `"],`

	card := createTask(t, h, staffC, base+`"title":"Later","status":"backlog"}`)
	if card.Status != tasks.StatusBacklog || len(card.Permissions.MoveTargets) != 6 || slices.Contains(card.Permissions.MoveTargets, tasks.StatusBacklog) {
		t.Fatalf("backlog card = %+v", card)
	}
	id := uuid.MustParse(card.ID)
	problemOf(t, patchTask(h, card, outC, `{"status":"blocked"}`), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, patchTask(h, card, otherC, `{"status":"blocked"}`), http.StatusNotFound, httpx.CodeNotFound)
	w := patchTask(h, card, peerC, `{"status":"in_progress"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("division member PATCH status = %d %s", w.Code, w.Body)
	}
	card = decodeBoardTask(t, w.Body)
	for _, bad := range []string{"review", "done", "rejected", "revision"} {
		problemOf(t, patchTask(h, card, staffC, `{"status":"`+bad+`"}`), http.StatusUnprocessableEntity, httpx.CodeValidation)
	}
	for _, st := range []string{tasks.StatusBlocked, tasks.StatusTodo, tasks.StatusBacklog} {
		w := patchTask(h, card, staffC, `{"status":"`+st+`"}`)
		if w.Code != http.StatusOK {
			t.Fatalf("PATCH status %s = %d %s", st, w.Code, w.Body)
		}
		if card = decodeBoardTask(t, w.Body); card.Status != st {
			t.Fatalf("PATCH status %s gave %s", st, card.Status)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.update' AND actor_id = $2
		AND before->>'status' = 'blocked' AND after->>'status' = 'todo'`, id, staff); n != 1 {
		t.Fatalf("task.update audit blocked→todo = %d", n)
	}

	wantStatus(t, do(h, moveReq(id, outC, `{"status":"blocked"}`)), http.StatusNotFound)
	wantStatus(t, do(h, moveReq(id, otherC, `{"status":"blocked"}`)), http.StatusNotFound)
	if got := moveOK(t, h, id, peerC, `{"status":"blocked"}`); got.Status != tasks.StatusBlocked {
		t.Fatalf("team member move to blocked = %+v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = 'task.move' AND actor_id = $2
		AND before->>'status' = 'backlog' AND after->>'status' = 'blocked'`, id, peer); n != 1 {
		t.Fatalf("task.move audit backlog→blocked = %d", n)
	}
	inReview := moveOK(t, h, id, staffC, `{"status":"review"}`)
	problemOf(t, patchTask(h, inReview, staffC, `{"status":"backlog"}`), http.StatusConflict, tasks.CodeInvalidStatusTransition)
	if got := moveOK(t, h, id, staffC, `{"status":"backlog"}`); got.Status != tasks.StatusBacklog {
		t.Fatalf("move out of review to backlog = %+v", got)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1 AND status = 'withdrawn'`, id); n != 1 {
		t.Fatalf("withdrawn reviews after leaving review = %d", n)
	}

	body := base + `"title":"Replay","status":"review"}`
	key := uuid.NewV7().String()
	post := func(cookie string) *http.Request {
		r := req(http.MethodPost, "/api/v1/tasks", cookie, body)
		r.Header.Set("Idempotency-Key", key)
		return r
	}
	created := func() boardTask {
		w := do(h, post(staffC))
		if w.Code != http.StatusCreated {
			t.Fatalf("create in review = %d %s", w.Code, w.Body)
		}
		return decodeBoardTask(t, w.Body)
	}
	first, second := created(), created()
	if first.ID != second.ID || first.Status != tasks.StatusReview {
		t.Fatalf("replay = %s / %s (%s)", first.ID, second.ID, first.Status)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM reviews WHERE task_id = $1`, uuid.MustParse(first.ID)); n != 1 {
		t.Fatalf("reviews after replay = %d", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE title = 'Replay'`); n != 1 {
		t.Fatalf("tasks after replay = %d", n)
	}

	unknown := strings.ReplaceAll(body, divA.String(), uuid.NewV7().String())
	for _, c := range []string{outC, otherC} {
		got := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", c, body)))
		want := do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", c, unknown)))
		if got.Code/100 == 2 || got.Code != want.Code || got.Code != http.StatusNotFound && got.Code != http.StatusUnprocessableEntity {
			t.Fatalf("create in an unreadable division = %d %s; unknown division = %d", got.Code, got.Body, want.Code)
		}
	}
	wantStatus(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/tasks", staffC, base+`"title":"Bad","status":"revision"}`))), http.StatusUnprocessableEntity)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE title = 'Replay' OR title = 'Bad'`); n != 1 {
		t.Fatalf("tasks after refused creates = %d", n)
	}
}
