package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/gen"
	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

type mpWorld struct {
	f            *fixture
	h            http.Handler
	div, other   uuid.UUID
	staff, peer  uuid.UUID
	staffC       string
	peerC, supC  string
	managerC     string
	a, b, c, d   stTask
	project      uuid.UUID
	otherProject uuid.UUID
}

func newPlaceWorld(t *testing.T) *mpWorld {
	t.Helper()
	f := newFixture(t)
	w := &mpWorld{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{})}
	w.div, w.other = f.seedDivision(t, f.tenant, "Work"), f.seedDivision(t, f.tenant, "Elsewhere")
	w.staff = f.addUser(t, f.tenant, "staff@example.test", "staff")
	w.peer = f.addUser(t, f.tenant, "peer@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	manager := f.addUser(t, f.tenant, "manager@example.test", "manager")
	f.addMember(t, f.tenant, w.div, w.staff, "staff")
	f.addMember(t, f.tenant, w.div, w.peer, "staff")
	f.addMember(t, f.tenant, w.div, sup, "supervisor")
	w.staffC, w.peerC, w.supC, w.managerC = f.login(t, w.staff), f.login(t, w.peer), f.login(t, sup), f.login(t, manager)
	w.project = f.seedProject(t, f.tenant, w.div, f.admin, "P")
	w.otherProject = f.seedProject(t, f.tenant, w.div, f.admin, "Q")
	w.a, w.b, w.c, w.d = w.task(t, "Alpha", ""), w.task(t, "Beta", ""), w.task(t, "Gamma", ""), w.task(t, "Delta", "")
	return w
}

func (w *mpWorld) task(t *testing.T, title, extra string) stTask {
	t.Helper()
	return stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","title":"`+title+`","assignee_ids":["`+w.staff.String()+`","`+w.peer.String()+`"]`+extra+`}`)
}

func (w *mpWorld) list(t *testing.T, cookie, query string) map[string]gen.MyTaskGroup {
	t.Helper()
	out := map[string]gen.MyTaskGroup{}
	for _, g := range getJSON[gen.MyTaskGroupList](t, w.h, cookie, "/api/v1/me/assigned-tasks?division_id="+w.div.String()+query).Groups {
		out[string(g.Group)] = g
	}
	return out
}

func mpTitles(g gen.MyTaskGroup) string {
	out := make([]string, 0, len(g.Items))
	for _, i := range g.Items {
		out = append(out, i.Title)
	}
	return strings.Join(out, " ")
}

func (w *mpWorld) want(t *testing.T, cookie string, want map[string]string) {
	t.Helper()
	got := w.list(t, cookie, "")
	for _, g := range []string{"new", "today", "next_week", "later"} {
		if titles := mpTitles(got[g]); titles != want[g] || int(got[g].Total) != len(got[g].Items) {
			t.Fatalf("%s = %q (total %d), want %q", g, titles, got[g].Total, want[g])
		}
	}
}

func (w *mpWorld) path(task uuid.UUID, tail string) string {
	return "/api/v1/me/assigned-tasks/" + task.String() + "/place" + tail + "?division_id=" + w.div.String()
}

func mpBody(group string, after, before *uuid.UUID) string {
	b := `{"group":"` + group + `"`
	if after != nil {
		b += `,"after_id":"` + after.String() + `"`
	}
	if before != nil {
		b += `,"before_id":"` + before.String() + `"`
	}
	return b + `}`
}

func (w *mpWorld) moveReq(cookie string, task uuid.UUID, version int32, body string) *http.Request {
	return withIdemKey(withIfMatch(http.MethodPut, w.path(task, ""), cookie, body, strconv.Itoa(int(version))))
}

func (w *mpWorld) move(cookie string, task uuid.UUID, version int32, body string) *httptest.ResponseRecorder {
	return do(w.h, w.moveReq(cookie, task, version, body))
}

func (w *mpWorld) undo(cookie string, task uuid.UUID, version int32) *httptest.ResponseRecorder {
	return do(w.h, withIdemKey(withIfMatch(http.MethodPost, w.path(task, "/undo"), cookie, "", strconv.Itoa(int(version)))))
}

func mpPlace(t *testing.T, r *httptest.ResponseRecorder, group string, version int32) {
	t.Helper()
	wantStatus(t, r, http.StatusOK)
	var p gen.MyTaskPlace
	if err := json.Unmarshal(r.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	if string(p.Group) != group || p.Version != version || r.Header().Get("ETag") != `"`+strconv.Itoa(int(version))+`"` {
		t.Fatalf("place = %+v (ETag %s), want %s version %d", p, r.Header().Get("ETag"), group, version)
	}
}

func TestMyPlacesMoveOrderAndUndo(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	c := w.staffC
	w.want(t, c, map[string]string{"new": "Delta Gamma Beta Alpha"})
	first := w.list(t, c, "")["new"].Items[0]
	if first.MyPlace == nil || first.MyPlace.Version != 1 || first.MyPlace.Group != "new" {
		t.Fatalf("my_place = %+v", first.MyPlace)
	}
	mpPlace(t, w.move(c, w.a.ID, 1, mpBody("today", nil, nil)), "today", 2)
	mpPlace(t, w.move(c, w.b.ID, 1, mpBody("today", nil, nil)), "today", 2)
	mpPlace(t, w.move(c, w.c.ID, 1, mpBody("today", &w.a.ID, nil)), "today", 2)
	w.want(t, c, map[string]string{"new": "Delta", "today": "Alpha Gamma Beta"})
	mpPlace(t, w.move(c, w.b.ID, 2, mpBody("today", nil, &w.a.ID)), "today", 3)
	w.want(t, c, map[string]string{"new": "Delta", "today": "Beta Alpha Gamma"})
	mpPlace(t, w.move(c, w.b.ID, 3, mpBody("today", nil, &w.a.ID)), "today", 3)
	mpPlace(t, w.move(c, w.c.ID, 2, mpBody("today", nil, nil)), "today", 2)
	mpPlace(t, w.undo(c, w.b.ID, 3), "today", 4)
	w.want(t, c, map[string]string{"new": "Delta", "today": "Alpha Gamma Beta"})
	problemOf(t, w.undo(c, w.b.ID, 4), http.StatusUnprocessableEntity, "undo_expired")
	mpPlace(t, w.undo(c, w.a.ID, 2), "new", 3)
	w.want(t, c, map[string]string{"new": "Delta Alpha", "today": "Gamma Beta"})
	problemOf(t, w.undo(c, w.d.ID, 1), http.StatusUnprocessableEntity, "undo_expired")

	mpPlace(t, w.move(c, w.a.ID, 3, mpBody("new", nil, &w.d.ID)), "new", 4)
	mpPlace(t, w.move(c, w.a.ID, 4, mpBody("later", nil, nil)), "later", 5)
	mpPlace(t, w.move(c, w.d.ID, 1, mpBody("next_week", nil, nil)), "next_week", 2)
	w.want(t, c, map[string]string{"today": "Gamma Beta", "next_week": "Delta", "later": "Alpha"})
	w.task(t, "Epsilon", "")
	w.want(t, c, map[string]string{"new": "Epsilon", "today": "Gamma Beta", "next_week": "Delta", "later": "Alpha"})
}

func TestMyPlacesKeepOrderWhenTheGapRunsOut(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	c := w.staffC
	for _, x := range []stTask{w.a, w.b, w.c, w.d} {
		mpPlace(t, w.move(c, x.ID, 1, mpBody("today", nil, nil)), "today", 2)
	}
	w.f.exec(t, w.f.tenant, `UPDATE my_task_places SET position = 5 WHERE user_id = $1 AND task_id = ANY($2)`, w.staff, []uuid.UUID{w.a.ID, w.b.ID})
	order := strings.Fields(mpTitles(w.list(t, c, "")["today"]))
	low, high := w.a, w.b
	if order[len(order)-1] == "Alpha" {
		low, high = w.b, w.a
	}
	mpPlace(t, w.move(c, w.d.ID, 2, mpBody("today", &low.ID, &high.ID)), "today", 3)
	names := map[uuid.UUID]string{w.a.ID: "Alpha", w.b.ID: "Beta"}
	w.want(t, c, map[string]string{"today": "Gamma " + names[low.ID] + " Delta " + names[high.ID]})
	mpPlace(t, w.undo(c, w.d.ID, 3), "today", 4)
	w.want(t, c, map[string]string{"today": "Gamma Delta " + names[low.ID] + " " + names[high.ID]})
}

func TestMyPlacesRenumberKeepsUndoInOtherDivisions(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	c := w.staffC
	w.f.addMember(t, w.f.tenant, w.other, w.staff, "staff")
	w.f.addMember(t, w.f.tenant, w.other, w.peer, "staff")
	elsewhere := *w
	elsewhere.div = w.other
	far := elsewhere.task(t, "Far", "")
	near := w.task(t, "Near", "")
	mpPlace(t, elsewhere.move(c, far.ID, 1, mpBody("today", nil, nil)), "today", 2)
	mpPlace(t, elsewhere.move(c, far.ID, 2, mpBody("later", nil, nil)), "later", 3)
	mpPlace(t, w.move(c, near.ID, 1, mpBody("today", nil, nil)), "today", 2)
	mpPlace(t, w.move(c, near.ID, 2, mpBody("later", nil, nil)), "later", 3)

	for _, x := range []stTask{w.a, w.b} {
		mpPlace(t, w.move(c, x.ID, 1, mpBody("today", nil, nil)), "today", 2)
	}
	w.f.exec(t, w.f.tenant, `UPDATE my_task_places SET position = 5 WHERE user_id = $1 AND task_id = ANY($2)`, w.staff, []uuid.UUID{w.a.ID, w.b.ID})
	tied := w.list(t, c, "")["today"].Items
	mpPlace(t, w.move(c, w.d.ID, 1, mpBody("today", &tied[0].Id, &tied[1].Id)), "today", 2)

	problemOf(t, w.undo(c, near.ID, 3), http.StatusUnprocessableEntity, "undo_expired")
	mpPlace(t, elsewhere.undo(c, far.ID, 3), "today", 4)
	elsewhere.want(t, c, map[string]string{"today": "Far"})
}

func TestMyPlacesRejectStaleRepeatedAndInvalidMoves(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	c := w.staffC
	noVersion := withIdemKey(req(http.MethodPut, w.path(w.a.ID, ""), c, mpBody("today", nil, nil)))
	wantStatus(t, do(w.h, noVersion), http.StatusPreconditionRequired)
	wantStatus(t, do(w.h, withIfMatch(http.MethodPut, w.path(w.a.ID, ""), c, mpBody("today", nil, nil), "1")), http.StatusBadRequest)

	again := func() *http.Request {
		return idempotent(withIfMatch(http.MethodPut, w.path(w.a.ID, ""), c, mpBody("today", nil, nil), "1"), "place-replay")
	}
	mpPlace(t, do(w.h, again()), "today", 2)
	mpPlace(t, do(w.h, again()), "today", 2)
	problemOf(t, w.move(c, w.a.ID, 1, mpBody("later", nil, nil)), http.StatusPreconditionFailed, "version_mismatch")
	problemOf(t, w.undo(c, w.a.ID, 1), http.StatusPreconditionFailed, "version_mismatch")
	w.want(t, c, map[string]string{"new": "Delta Gamma Beta", "today": "Alpha"})

	fieldCode(t, w.move(c, w.b.ID, 1, mpBody("today", &w.c.ID, nil)), "after_id", "not_found")
	fieldCode(t, w.move(c, w.b.ID, 1, mpBody("today", nil, &w.b.ID)), "before_id", "not_found")
	fieldCode(t, w.move(c, w.b.ID, 1, mpBody("new", &w.c.ID, &w.d.ID)), "before_id", "not_found")
	fieldCode(t, w.move(c, w.b.ID, 1, mpBody("soon", nil, nil)), "group", "not_allowed")
	unknown := uuid.NewV7()
	fieldCode(t, w.move(c, w.b.ID, 1, mpBody("today", &unknown, nil)), "after_id", "not_found")
	base := "/api/v1/me/assigned-tasks?division_id=" + w.div.String()
	for _, bad := range []string{"&limit=0", "&limit=101", "&group=soon", "&cursor=abc", "&group=new&cursor=abc", "&due=never"} {
		wantStatus(t, do(w.h, req(http.MethodGet, base+bad, c, "")), http.StatusBadRequest)
	}
}

func TestMyPlacesArePrivateSilentAndLeaveTheTaskAlone(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	audits := func() int { return w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events`) }
	inbox := func() int { return w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM notifications`) }
	conn, err := w.f.db.App.Acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Release()
	if _, err := conn.Exec(context.Background(), "LISTEN palemo_events"); err != nil {
		t.Fatal(err)
	}
	before := stGet(t, w.h, w.f.cookie, w.a.ID)
	auditsBefore, inboxBefore := audits(), inbox()
	mpPlace(t, w.move(w.staffC, w.a.ID, 1, mpBody("later", nil, nil)), "later", 2)
	mpPlace(t, w.undo(w.staffC, w.a.ID, 2), "new", 3)
	mpPlace(t, w.move(w.staffC, w.a.ID, 3, mpBody("later", nil, nil)), "later", 4)
	quiet, cancel := context.WithTimeout(context.Background(), 400*time.Millisecond)
	defer cancel()
	if n, err := conn.Conn().WaitForNotification(quiet); err == nil {
		t.Fatalf("a personal move sent a signal: %s", n.Payload)
	}
	if audits() != auditsBefore || inbox() != inboxBefore {
		t.Fatalf("audits %d -> %d, notifications %d -> %d; want no change", auditsBefore, audits(), inboxBefore, inbox())
	}
	if after := stGet(t, w.h, w.f.cookie, w.a.ID); after.Version != before.Version || after.Status != before.Status {
		t.Fatalf("task = %+v, want %+v", after, before)
	}

	w.want(t, w.peerC, map[string]string{"new": "Delta Gamma Beta Alpha"})
	for _, c := range []string{w.supC, w.managerC, w.f.cookie} {
		w.want(t, c, map[string]string{})
		problemOf(t, w.move(c, w.a.ID, 4, mpBody("today", nil, nil)), http.StatusNotFound, "not_found")
		problemOf(t, w.undo(c, w.a.ID, 4), http.StatusNotFound, "not_found")
	}
	for _, c := range []string{w.peerC, w.supC, w.managerC, w.f.cookie} {
		for _, path := range []string{"/api/v1/tasks/" + w.a.ID.String(), "/api/v1/tasks?division_id=" + w.div.String() + "&assignee_id=" + w.staff.String(),
			"/api/v1/tasks/" + w.a.ID.String() + "/activity"} {
			r := do(w.h, req(http.MethodGet, path, c, ""))
			wantStatus(t, r, http.StatusOK)
			if s := r.Body.String(); strings.Contains(s, "my_place") || strings.Contains(s, `"later"`) {
				t.Fatalf("GET %s shows a personal group: %s", path, s)
			}
		}
	}
	if s := do(w.h, req(http.MethodGet, "/api/v1/audit-events", w.f.cookie, "")).Body.String(); strings.Contains(s, "place") {
		t.Fatalf("the audit view shows a personal move: %s", s)
	}
}

func TestMyPlacesOtherDivisionAndTenantAre404(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	foreign := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.other.String()+`","title":"Foreign"}`)
	outsider := w.f.addUser(t, w.f.tenant, "outsider@example.test", "staff")
	w.f.addMember(t, w.f.tenant, w.other, outsider, "staff")
	outC := w.f.login(t, outsider)
	tenant := w.f.db.SeedTenant(t, "Other")
	theirs := w.f.loginIn(t, tenant, w.f.addUser(t, tenant, "admin@other.test", "admin"))
	for _, c := range []string{outC, theirs} {
		wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/me/assigned-tasks?division_id="+w.div.String(), c, "")), http.StatusNotFound)
		wantStatus(t, w.move(c, w.a.ID, 1, mpBody("today", nil, nil)), http.StatusNotFound)
		wantStatus(t, w.undo(c, w.a.ID, 1), http.StatusNotFound)
	}
	wantStatus(t, w.move(w.staffC, foreign.ID, 1, mpBody("today", nil, nil)), http.StatusNotFound)
	fieldCode(t, w.move(w.staffC, w.a.ID, 1, mpBody("today", &foreign.ID, nil)), "after_id", "not_found")
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM my_task_places`); n != 0 {
		t.Fatalf("places = %d, want none", n)
	}
}

func TestMyPlacesResetOnReassignmentOnly(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	places := func(user uuid.UUID) int {
		return w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM my_task_places WHERE user_id = $1`, user)
	}
	mpPlace(t, w.move(w.staffC, w.a.ID, 1, mpBody("later", nil, nil)), "later", 2)
	mpPlace(t, w.move(w.peerC, w.a.ID, 1, mpBody("today", nil, nil)), "today", 2)
	third := w.f.addUser(t, w.f.tenant, "third@example.test", "staff")
	w.f.addMember(t, w.f.tenant, w.div, third, "staff")
	assign := func(ids ...uuid.UUID) {
		quoted := make([]string, 0, len(ids))
		for _, id := range ids {
			quoted = append(quoted, `"`+id.String()+`"`)
		}
		stDecode(t, stPatch(w.h, w.f.cookie, stGet(t, w.h, w.f.cookie, w.a.ID), `{"assignee_ids":[`+strings.Join(quoted, ",")+`]}`), http.StatusOK)
	}
	assign(w.staff, w.peer, third)
	assign(w.peer, w.staff)
	if places(w.staff) != 1 || places(w.peer) != 1 {
		t.Fatalf("places = %d and %d, want both kept while the people stay PIC", places(w.staff), places(w.peer))
	}
	assign(w.peer)
	if places(w.staff) != 0 || places(w.peer) != 1 {
		t.Fatalf("places = %d and %d, want only the remaining PIC", places(w.staff), places(w.peer))
	}
	w.want(t, w.staffC, map[string]string{"new": "Delta Gamma Beta"})
	wantStatus(t, w.move(w.staffC, w.a.ID, 2, mpBody("today", nil, nil)), http.StatusNotFound)
	assign(w.peer, w.staff)
	w.want(t, w.staffC, map[string]string{"new": "Delta Gamma Beta Alpha"})

	wantStatus(t, do(w.h, withIdemKey(req(http.MethodDelete, "/api/v1/divisions/"+w.div.String()+"/members/"+w.peer.String(), w.f.cookie, ""))), http.StatusNoContent)
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/me/assigned-tasks?division_id="+w.div.String(), w.peerC, "")), http.StatusNotFound)
	if n := places(w.peer); n != 0 {
		t.Fatalf("places of a removed member = %d, want none", n)
	}
}

func TestMyPlacesListFiltersPagesAndLeavesOutClosedWork(t *testing.T) {
	t.Parallel()
	w := newPlaceWorld(t)
	c := w.staffC
	in := w.task(t, "Planned", `,"project_id":"`+w.project.String()+`","due_date":"2030-05-01"`)
	closed := w.task(t, "Closed", `,"project_id":"`+w.otherProject.String()+`"`)
	sub := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+w.a.ID.String()+`","title":"Sub","assignee_ids":["`+w.staff.String()+`"]}`)
	w.f.exec(t, w.f.tenant, `UPDATE projects SET status = 'cancelled' WHERE id = $1`, w.otherProject)
	w.want(t, c, map[string]string{"new": "Sub Planned Delta Gamma Beta Alpha"})
	wantStatus(t, w.move(c, closed.ID, 1, mpBody("today", nil, nil)), http.StatusNotFound)
	items := w.list(t, c, "")["new"].Items
	if p, err := items[0].Parent.Get(); err != nil || p.Id != w.a.ID || items[0].Id != sub.ID {
		t.Fatalf("sub-task parent = %+v (%v)", p, err)
	}
	if got := mpTitles(w.list(t, c, "&project_id="+w.project.String())["new"]); got != "Planned" {
		t.Fatalf("project filter = %q", got)
	}
	if got := mpTitles(w.list(t, c, "&q=plan")["new"]); got != "Planned" {
		t.Fatalf("q filter = %q", got)
	}
	if got := mpTitles(w.list(t, c, "&due=none")["new"]); got != "Sub Delta Gamma Beta Alpha" {
		t.Fatalf("due filter = %q", got)
	}
	mpPlace(t, w.move(c, in.ID, 1, mpBody("today", nil, nil)), "today", 2)

	var seen []string
	cursor := ""
	for range 5 {
		g := w.list(t, c, "&group=new&limit=2"+cursor)
		if len(g) != 1 || g["new"].Total != 5 || len(g["new"].Items) > 2 {
			t.Fatalf("page = %+v", g)
		}
		seen = append(seen, strings.Fields(mpTitles(g["new"]))...)
		next, err := g["new"].NextCursor.Get()
		if err != nil {
			break
		}
		cursor = "&cursor=" + next
	}
	if got := strings.Join(seen, " "); got != "Sub Delta Gamma Beta Alpha" {
		t.Fatalf("pages = %q", got)
	}
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/me/assigned-tasks?division_id="+w.div.String()+"&group=today"+cursor, c, "")), http.StatusBadRequest)

	w.f.exec(t, w.f.tenant, `UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, w.b.ID)
	w.f.exec(t, w.f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, w.c.ID)
	w.want(t, c, map[string]string{"new": "Sub Delta Alpha", "today": "Planned"})
	wantStatus(t, w.move(c, w.b.ID, 1, mpBody("today", nil, nil)), http.StatusNotFound)
}
