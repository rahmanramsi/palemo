package server_test

import (
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/server"
)

type pnPin struct {
	ID       uuid.UUID `json:"id"`
	ItemType string    `json:"item_type"`
	ItemID   uuid.UUID `json:"item_id"`
	Position float64   `json:"position"`
	Task     *struct {
		ID     uuid.UUID `json:"id"`
		Key    string    `json:"key"`
		Title  string    `json:"title"`
		Status string    `json:"status"`
	} `json:"task"`
	Project *struct {
		ID     uuid.UUID `json:"id"`
		Name   string    `json:"name"`
		Status string    `json:"status"`
	} `json:"project"`
}

type pnWorld struct {
	f                *fixture
	h                http.Handler
	div, other       uuid.UUID
	staff            uuid.UUID
	staffC, outsideC string
	taskA, taskB     stTask
	sub, foreignTask stTask
	project          uuid.UUID
}

func newPinWorld(t *testing.T) *pnWorld {
	t.Helper()
	f := newFixture(t)
	w := &pnWorld{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{})}
	w.div, w.other = f.seedDivision(t, f.tenant, "Work"), f.seedDivision(t, f.tenant, "Elsewhere")
	w.staff = f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.addMember(t, f.tenant, w.div, w.staff, "staff")
	w.staffC = f.login(t, w.staff)
	outsider := f.addUser(t, f.tenant, "outsider@example.test", "staff")
	f.addMember(t, f.tenant, w.other, outsider, "staff")
	w.outsideC = f.login(t, outsider)
	d := w.div.String()
	w.taskA = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","title":"Pin alpha"}`)
	w.taskB = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","title":"Pin beta"}`)
	w.sub = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+w.taskA.ID.String()+`","title":"Pin sub"}`)
	w.foreignTask = stCreate(t, w.h, f.cookie, `{"division_id":"`+w.other.String()+`","title":"Pin foreign"}`)
	w.project = f.seedProject(t, f.tenant, w.div, f.admin, "Pinned project")
	return w
}

func pinPath(div uuid.UUID) string { return "/api/v1/me/pins?division_id=" + div.String() }

func pinBody(itemType string, id uuid.UUID) string {
	return `{"item_type":"` + itemType + `","item_id":"` + id.String() + `"}`
}

func pinCreate(h http.Handler, cookie string, div uuid.UUID, itemType string, id uuid.UUID) *httptest.ResponseRecorder {
	return do(h, withIdemKey(req(http.MethodPost, pinPath(div), cookie, pinBody(itemType, id))))
}

func pnDecode(t *testing.T, w *httptest.ResponseRecorder, status int) pnPin {
	t.Helper()
	wantStatus(t, w, status)
	var p pnPin
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("pin body: %v (%s)", err, w.Body)
	}
	return p
}

func pnList(t *testing.T, h http.Handler, cookie string, div uuid.UUID) []pnPin {
	t.Helper()
	w := do(h, req(http.MethodGet, pinPath(div), cookie, ""))
	wantStatus(t, w, http.StatusOK)
	var b struct {
		Items []pnPin `json:"items"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &b); err != nil {
		t.Fatalf("pin list: %v (%s)", err, w.Body)
	}
	return b.Items
}

func pnOrder(ps []pnPin) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		out = append(out, p.ItemID)
	}
	return out
}

func wantOrder(t *testing.T, got []pnPin, want ...uuid.UUID) {
	t.Helper()
	ids := pnOrder(got)
	if len(ids) != len(want) {
		t.Fatalf("pins = %v, want %v", ids, want)
	}
	for i := range want {
		if ids[i] != want[i] {
			t.Fatalf("pins = %v, want %v", ids, want)
		}
	}
}

func pinMove(h http.Handler, cookie string, div uuid.UUID, body string) *httptest.ResponseRecorder {
	return do(h, req(http.MethodPut, "/api/v1/me/pins/order?division_id="+div.String(), cookie, body))
}

func moveBody(pin uuid.UUID, after, before *uuid.UUID) string {
	b := `{"pin_id":"` + pin.String() + `"`
	if after != nil {
		b += `,"after_id":"` + after.String() + `"`
	}
	if before != nil {
		b += `,"before_id":"` + before.String() + `"`
	}
	return b + `}`
}

func TestPinsCreateListDuplicateAndReplay(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	a := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	p := pnDecode(t, pinCreate(w.h, c, w.div, "project", w.project), http.StatusCreated)
	if a.Task == nil || a.Task.Key != w.taskA.Key || a.Task.Title != "Pin alpha" || a.Task.Status != w.taskA.Status || a.Project != nil {
		t.Fatalf("task pin = %+v", a)
	}
	if p.Project == nil || p.Project.Name != "Pinned project" || p.Project.Status != "active" || p.Task != nil {
		t.Fatalf("project pin = %+v", p)
	}
	if p.Position <= a.Position {
		t.Fatalf("positions %v then %v; want the new pin at the bottom", a.Position, p.Position)
	}

	again := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusOK)
	if again.ID != a.ID {
		t.Fatalf("duplicate pin = %s, want existing %s", again.ID, a.ID)
	}
	r := func() *http.Request {
		return idempotent(req(http.MethodPost, pinPath(w.div), c, pinBody("task", w.taskB.ID)), "pin-replay")
	}
	first := pnDecode(t, do(w.h, r()), http.StatusCreated)
	replay := pnDecode(t, do(w.h, r()), http.StatusCreated)
	if first.ID != replay.ID {
		t.Fatalf("replay = %s, want %s", replay.ID, first.ID)
	}
	problemOf(t, do(w.h, idempotent(req(http.MethodPost, pinPath(w.div), c, pinBody("project", w.project)), "pin-replay")),
		http.StatusUnprocessableEntity, "idempotency_key_reused")
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM work_pins WHERE user_id = $1`, w.f.admin); n != 3 {
		t.Fatalf("pin rows = %d, want 3", n)
	}
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskA.ID, w.project, w.taskB.ID)
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action LIKE 'pin%'`); n != 0 {
		t.Fatalf("pin audits = %d, want none", n)
	}
}

func TestPinsCreateRejects(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	problemOf(t, pinCreate(w.h, c, w.div, "task", w.sub.ID), http.StatusUnprocessableEntity, "pin_subtask_not_allowed")
	wantStatus(t, pinCreate(w.h, c, w.div, "task", w.foreignTask.ID), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, c, w.div, "task", uuid.NewV7()), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, c, w.div, "project", w.taskA.ID), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, c, w.div, "task", w.project), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, w.outsideC, w.div, "task", w.taskA.ID), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, w.outsideC, w.other, "task", w.taskA.ID), http.StatusNotFound)
	fieldCode(t, pinCreate(w.h, c, w.div, "label", w.taskA.ID), "item_type", "not_allowed")

	w.f.exec(t, w.f.tenant, `UPDATE tasks SET deleted_at = now() WHERE id = $1`, w.taskB.ID)
	wantStatus(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusNotFound)

	other := w.f.db.SeedTenant(t, "Other")
	otherAdmin := w.f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := w.f.seedDivision(t, other, "Theirs")
	oc := w.f.loginIn(t, other, otherAdmin)
	wantStatus(t, pinCreate(w.h, oc, otherDiv, "task", w.taskA.ID), http.StatusNotFound)
	wantStatus(t, pinCreate(w.h, oc, w.div, "task", w.taskA.ID), http.StatusNotFound)
	wantStatus(t, do(w.h, req(http.MethodGet, pinPath(w.div), oc, "")), http.StatusNotFound)
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM work_pins`); n != 0 {
		t.Fatalf("pin rows = %d, want none", n)
	}
}

func TestPinsArePrivateAndDivisionScoped(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	a := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	b := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusCreated)
	f := pnDecode(t, pinCreate(w.h, c, w.other, "task", w.foreignTask.ID), http.StatusCreated)

	wantOrder(t, pnList(t, w.h, c, w.div), w.taskA.ID, w.taskB.ID)
	wantOrder(t, pnList(t, w.h, c, w.other), w.foreignTask.ID)

	if got := pnList(t, w.h, w.staffC, w.div); len(got) != 0 {
		t.Fatalf("staff sees %d pins of another user", len(got))
	}
	mine := pnDecode(t, pinCreate(w.h, w.staffC, w.div, "task", w.taskA.ID), http.StatusCreated)
	if mine.ID == a.ID {
		t.Fatal("staff pin reuses the admin's pin")
	}
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+w.div.String(), w.staffC, "")), http.StatusNotFound)
	wantStatus(t, pinMove(w.h, w.staffC, w.div, moveBody(a.ID, &mine.ID, nil)), http.StatusNotFound)
	fieldCode(t, pinMove(w.h, w.staffC, w.div, moveBody(mine.ID, &a.ID, nil)), "after_id", "not_found")

	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+w.other.String(), c, "")), http.StatusNotFound)
	wantStatus(t, pinMove(w.h, c, w.other, moveBody(a.ID, &f.ID, nil)), http.StatusNotFound)
	fieldCode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &f.ID, nil)), "after_id", "not_found")
	wantStatus(t, do(w.h, req(http.MethodGet, pinPath(w.div), w.outsideC, "")), http.StatusNotFound)
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+w.div.String(), w.outsideC, "")), http.StatusNotFound)

	other := w.f.db.SeedTenant(t, "Other")
	otherAdmin := w.f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := w.f.seedDivision(t, other, "Theirs")
	oc := w.f.loginIn(t, other, otherAdmin)
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+otherDiv.String(), oc, "")), http.StatusNotFound)
	wantStatus(t, pinMove(w.h, oc, otherDiv, moveBody(a.ID, &b.ID, nil)), http.StatusNotFound)

	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+w.div.String(), c, "")), http.StatusNoContent)
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/me/pins/"+a.ID.String()+"?division_id="+w.div.String(), c, "")), http.StatusNotFound)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskB.ID)
	wantOrder(t, pnList(t, w.h, w.staffC, w.div), w.taskA.ID)
}

func TestPinsMove(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	a := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	p := pnDecode(t, pinCreate(w.h, c, w.div, "project", w.project), http.StatusCreated)
	b := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusCreated)

	positions := func() map[uuid.UUID]float64 {
		m := map[uuid.UUID]float64{}
		for _, x := range pnList(t, w.h, c, w.div) {
			m[x.ID] = x.Position
		}
		return m
	}
	changed := func(before, after map[uuid.UUID]float64) int {
		n := 0
		for id, v := range after {
			if before[id] != v {
				n++
			}
		}
		return n
	}

	before := positions()
	moved := pnDecode(t, pinMove(w.h, c, w.div, moveBody(b.ID, nil, &a.ID)), http.StatusOK)
	if moved.ID != b.ID || moved.Task == nil || moved.Task.ID != w.taskB.ID {
		t.Fatalf("move answer = %+v", moved)
	}
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskB.ID, w.taskA.ID, w.project)
	if n := changed(before, positions()); n != 1 {
		t.Fatalf("rows changed by a move = %d, want 1", n)
	}

	before = positions()
	pnDecode(t, pinMove(w.h, c, w.div, moveBody(b.ID, &a.ID, &p.ID)), http.StatusOK)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskA.ID, w.taskB.ID, w.project)
	if n := changed(before, positions()); n != 1 {
		t.Fatalf("rows changed by a move = %d, want 1", n)
	}
	pnDecode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &p.ID, nil)), http.StatusOK)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskB.ID, w.project, w.taskA.ID)

	before = positions()
	pnDecode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &p.ID, nil)), http.StatusOK)
	if n := changed(before, positions()); n != 0 {
		t.Fatalf("a move to the same place changed %d rows", n)
	}

	w.f.exec(t, w.f.tenant, `UPDATE work_pins SET position = 7 WHERE user_id = $1`, w.f.admin)
	pnDecode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &p.ID, nil)), http.StatusOK)
	got := pnList(t, w.h, c, w.div)
	wantOrder(t, got, w.project, w.taskA.ID, w.taskB.ID)
	for i, x := range got {
		if x.Position != float64(i+1) {
			t.Fatalf("renumbered positions = %v", got)
		}
	}

	fieldCode(t, pinMove(w.h, c, w.div, moveBody(a.ID, nil, nil)), "after_id", "required")
	fieldCode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &a.ID, nil)), "after_id", "not_found")
	unknown := uuid.NewV7()
	fieldCode(t, pinMove(w.h, c, w.div, moveBody(a.ID, nil, &unknown)), "before_id", "not_found")
	fieldCode(t, pinMove(w.h, c, w.div, moveBody(a.ID, &b.ID, &p.ID)), "before_id", "not_found")
	wantStatus(t, pinMove(w.h, c, w.div, moveBody(unknown, &a.ID, nil)), http.StatusNotFound)
}

func TestPinsDropDeletedItems(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	pnDecode(t, pinCreate(w.h, c, w.div, "project", w.project), http.StatusCreated)
	b := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusCreated)

	w.f.exec(t, w.f.tenant, `UPDATE tasks SET deleted_at = now() - interval '10 minutes' WHERE id = $1`, w.taskA.ID)
	w.f.exec(t, w.f.tenant, `UPDATE projects SET deleted_at = now() WHERE id = $1`, w.project)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskB.ID)
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM work_pins WHERE user_id = $1`, w.f.admin); n != 1 {
		t.Fatalf("pin rows after read = %d, want stale pins cleaned", n)
	}

	w.f.exec(t, w.f.tenant, `UPDATE tasks SET division_id = $2 WHERE id = $1`, w.taskB.ID, w.other)
	if got := pnList(t, w.h, c, w.div); len(got) != 0 {
		t.Fatalf("pin of a task moved to another division still listed: %v", pnOrder(got))
	}
	if got := pnList(t, w.h, c, w.other); len(got) != 0 {
		t.Fatal("pin follows the task into another division")
	}
	again := pnDecode(t, pinCreate(w.h, c, w.other, "task", w.taskB.ID), http.StatusCreated)
	if again.ID == b.ID {
		t.Fatal("re-pinning in the new division reused the stale pin")
	}
	wantOrder(t, pnList(t, w.h, c, w.other), w.taskB.ID)
}

func TestPinsKeepRowOfJustDeletedTask(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	pin := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusCreated)
	mustStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/tasks/"+w.taskA.ID.String(), c, "")), http.StatusNoContent)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskB.ID)
	mustStatus(t, do(w.h, restoreTaskReq(w.taskA.ID, c)), http.StatusOK)
	got := pnList(t, w.h, c, w.div)
	wantOrder(t, got, w.taskA.ID, w.taskB.ID)
	if got[0].ID != pin.ID {
		t.Fatal("the pin was not the one from before the delete")
	}
}

func TestPinsDropTaskThatBecameSubtask(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskB.ID), http.StatusCreated)
	wantStatus(t, stPatch(w.h, c, w.taskB, `{"parent_task_id":"`+w.taskA.ID.String()+`"}`), http.StatusOK)
	wantOrder(t, pnList(t, w.h, c, w.div), w.taskA.ID)
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM work_pins WHERE user_id = $1`, w.f.admin); n != 1 {
		t.Fatalf("pin rows after read = %d, want the sub-task pin cleaned", n)
	}
}

func TestPinsLimit(t *testing.T) {
	t.Parallel()
	w := newPinWorld(t)
	c := w.f.cookie
	w.f.exec(t, w.f.tenant, `INSERT INTO projects (tenant_id, division_id, name, start_date, finish_date, created_by)
		SELECT $1, $2, 'Bulk ' || g, DATE '2026-01-01', DATE '2026-12-31', $3 FROM generate_series(1, 100) g`, w.f.tenant, w.div, w.f.admin)
	w.f.exec(t, w.f.tenant, `INSERT INTO work_pins (tenant_id, division_id, user_id, item_type, item_id, position)
		SELECT tenant_id, division_id, $2, 'project', id, row_number() OVER (ORDER BY id) FROM projects WHERE division_id = $1 AND name LIKE 'Bulk %'`,
		w.div, w.f.admin)
	if got := pnList(t, w.h, c, w.div); len(got) != 100 {
		t.Fatalf("pins = %d, want 100", len(got))
	}
	problemOf(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusConflict, "pin_limit_reached")
	pnDecode(t, pinCreate(w.h, c, w.other, "task", w.foreignTask.ID), http.StatusCreated)
	w.f.exec(t, w.f.tenant, `UPDATE projects SET deleted_at = now() WHERE name = 'Bulk 7' AND division_id = $1`, w.div)
	got := pnDecode(t, pinCreate(w.h, c, w.div, "task", w.taskA.ID), http.StatusCreated)
	if got.Position < 100 {
		t.Fatalf("position = %v, want the bottom", got.Position)
	}
}
