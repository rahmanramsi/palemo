package server_test

import (
	"context"
	"encoding/json/v2"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/server"
)

type stTask struct {
	ID              uuid.UUID  `json:"id"`
	Number          int64      `json:"number"`
	Key             string     `json:"key"`
	Version         int32      `json:"version"`
	Status          string     `json:"status"`
	ParentTaskID    *uuid.UUID `json:"parent_task_id"`
	KpiID           *uuid.UUID `json:"kpi_id"`
	ProjectID       *uuid.UUID `json:"project_id"`
	ArchivedAt      *string    `json:"archived_at"`
	SubtaskProgress struct {
		Done  int `json:"done"`
		Total int `json:"total"`
	} `json:"subtask_progress"`
	Subtasks           []stTask `json:"subtasks"`
	SubtasksNextCursor *string  `json:"subtasks_next_cursor"`
	Parent             *struct {
		ID    uuid.UUID `json:"id"`
		Key   string    `json:"key"`
		Title string    `json:"title"`
	} `json:"parent"`
	Permissions struct {
		CanCreateSubtask bool `json:"can_create_subtask"`
		CanSetParent     bool `json:"can_set_parent"`
	} `json:"permissions"`
}

type stPage struct {
	Items      []stTask `json:"items"`
	NextCursor *string  `json:"next_cursor"`
}

type stWorld struct {
	f                 *fixture
	h                 http.Handler
	div, otherDiv     uuid.UUID
	staff             uuid.UUID
	staffC, outsiderC string
	kpi, project, alt uuid.UUID
	parent, kpiParent stTask
	open, done, rej   stTask
	kpiSub, foreign   stTask
}

func stDecode(t *testing.T, w *httptest.ResponseRecorder, status int) stTask {
	t.Helper()
	if w.Code != status {
		t.Fatalf("status = %d, want %d; body %s", w.Code, status, w.Body)
	}
	var v stTask
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatalf("task body: %v (%s)", err, w.Body)
	}
	return v
}

func stCreateReq(cookie, body string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/tasks", cookie, body))
}

func stCreate(t *testing.T, h http.Handler, cookie, body string) stTask {
	t.Helper()
	return stDecode(t, do(h, stCreateReq(cookie, body)), http.StatusCreated)
}

func stGet(t *testing.T, h http.Handler, cookie string, id uuid.UUID) stTask {
	t.Helper()
	return stDecode(t, do(h, req(http.MethodGet, "/api/v1/tasks/"+id.String(), cookie, "")), http.StatusOK)
}

func stPatch(h http.Handler, cookie string, task stTask, body string) *httptest.ResponseRecorder {
	return do(h, withIfMatch(http.MethodPatch, "/api/v1/tasks/"+task.ID.String(), cookie, body, strconv.Itoa(int(task.Version))))
}

func stPage1(t *testing.T, h http.Handler, cookie, path string) stPage {
	t.Helper()
	w := do(h, req(http.MethodGet, path, cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("GET %s = %d %s", path, w.Code, w.Body)
	}
	var p stPage
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func stListAll(t *testing.T, h http.Handler, cookie, query string) []stTask {
	t.Helper()
	var out []stTask
	cursor := ""
	for range 50 {
		path := "/api/v1/tasks?" + query + "&limit=100"
		if cursor != "" {
			path += "&cursor=" + url.QueryEscape(cursor)
		}
		p := stPage1(t, h, cookie, path)
		out = append(out, p.Items...)
		if p.NextCursor == nil {
			return out
		}
		cursor = *p.NextCursor
	}
	t.Fatalf("GET %s did not end", query)
	return nil
}

func stIDs(ts []stTask) map[uuid.UUID]bool {
	m := map[uuid.UUID]bool{}
	for _, x := range ts {
		m[x.ID] = true
	}
	return m
}

func (w *stWorld) subIDs() []uuid.UUID {
	return []uuid.UUID{w.open.ID, w.done.ID, w.rej.ID, w.kpiSub.ID}
}

func (w *stWorld) setStatus(t *testing.T, id uuid.UUID, status string) {
	t.Helper()
	w.f.exec(t, w.f.tenant, `UPDATE tasks SET status = $2, completed_at = CASE WHEN $2 = 'done' THEN now() END WHERE id = $1`, id, status)
}

func newSubtaskWorld(t *testing.T) *stWorld {
	t.Helper()
	f := newFixture(t)
	w := &stWorld{f: f, h: f.handler(t, handlers.New(f.deps()), server.Options{})}
	w.div, w.otherDiv = f.seedDivision(t, f.tenant, "Work"), f.seedDivision(t, f.tenant, "Elsewhere")
	w.staff = f.addUser(t, f.tenant, "staff@example.test", "staff")
	f.addMember(t, f.tenant, w.div, w.staff, "staff")
	w.staffC = f.login(t, w.staff)
	outsider := f.addUser(t, f.tenant, "outsider@example.test", "staff")
	f.addMember(t, f.tenant, w.otherDiv, outsider, "staff")
	w.outsiderC = f.login(t, outsider)
	obj := f.seedObjective(t, f.tenant, w.div, f.admin, time.Now().Year(), "O")
	w.kpi = f.seedKPI(t, f.tenant, w.div, obj, f.admin, nil)
	w.project = f.seedProject(t, f.tenant, w.div, f.admin, "P")
	w.alt = f.seedProject(t, f.tenant, w.div, f.admin, "Alt")
	yesterday := time.Now().AddDate(0, 0, -2).Format(time.DateOnly)
	d, s := w.div.String(), w.staff.String()
	w.parent = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","project_id":"`+w.project.String()+`","title":"Parent alpha","assignee_ids":["`+s+`"],"due_date":"`+yesterday+`"}`)
	sub := func(title string) stTask {
		return stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+w.parent.ID.String()+`","title":"`+title+`","assignee_ids":["`+s+`"],"due_date":"`+yesterday+`"}`)
	}
	w.open, w.done, w.rej = sub("Sub alpha open"), sub("Sub alpha done"), sub("Sub alpha rejected")
	w.setStatus(t, w.done.ID, "done")
	w.setStatus(t, w.rej.ID, "rejected")
	w.kpiParent = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","kpi_id":"`+w.kpi.String()+`","title":"Kpi parent alpha"}`)
	w.kpiSub = stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+w.kpiParent.ID.String()+`","title":"Kpi sub alpha","status":"done"}`)
	w.foreign = stCreate(t, w.h, f.cookie, `{"division_id":"`+w.otherDiv.String()+`","title":"Foreign"}`)
	return w
}

func TestSubtaskCreateInheritsContextAndIsAudited(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	if w.open.ParentTaskID == nil || *w.open.ParentTaskID != w.parent.ID || w.open.ProjectID == nil || *w.open.ProjectID != w.project {
		t.Fatalf("sub-task = %+v; want parent and project of the parent", w.open)
	}
	if w.kpiSub.KpiID == nil || *w.kpiSub.KpiID != w.kpi || w.kpiSub.ProjectID != nil {
		t.Fatalf("kpi sub-task = %+v; want the KPI of the parent", w.kpiSub)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.create' AND entity_id = $1 AND after->>'parent_task_id' = $2`,
		w.open.ID, w.parent.ID.String()); n != 1 {
		t.Fatalf("task.create audit with parent_task_id = %d", n)
	}
	p := stGet(t, w.h, w.f.cookie, w.parent.ID)
	if p.SubtaskProgress.Done != 1 || p.SubtaskProgress.Total != 2 {
		t.Fatalf("parent progress = %+v; want 1/2 (rejected left out)", p.SubtaskProgress)
	}
	if len(p.Subtasks) != 3 || p.SubtasksNextCursor != nil || p.Subtasks[0].ID != w.open.ID || p.Subtasks[2].ID != w.rej.ID {
		t.Fatalf("parent subtasks = %d next %v; want 3 by number", len(p.Subtasks), p.SubtasksNextCursor)
	}
	if !p.Permissions.CanCreateSubtask {
		t.Fatal("parent can_create_subtask = false")
	}
	s := stGet(t, w.h, w.f.cookie, w.open.ID)
	if s.Permissions.CanCreateSubtask || len(s.Subtasks) != 0 || s.SubtaskProgress.Total != 0 {
		t.Fatalf("sub-task detail = %+v; want no sub-tasks and no create", s)
	}
	byKey := do(w.h, req(http.MethodGet, "/api/v1/tasks/by-key?division_id="+w.div.String()+"&key="+url.QueryEscape(w.open.Key), w.f.cookie, ""))
	if got := stDecode(t, byKey, http.StatusOK); got.ID != w.open.ID {
		t.Fatalf("by-key = %s; want the sub-task", got.ID)
	}
}

func TestSubtaskCreateRules(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	d := w.div.String()
	body := func(parent uuid.UUID, extra string) string {
		return `{"division_id":"` + d + `","parent_task_id":"` + parent.String() + `","title":"X"` + extra + `}`
	}
	problemOf(t, do(w.h, stCreateReq(w.f.cookie, body(w.open.ID, ""))), http.StatusUnprocessableEntity, "subtask_depth_exceeded")
	problemOf(t, do(w.h, stCreateReq(w.f.cookie, body(w.parent.ID, `,"kpi_id":"`+w.kpi.String()+`"`))), http.StatusUnprocessableEntity, "subtask_context_locked")
	problemOf(t, do(w.h, stCreateReq(w.f.cookie, body(w.parent.ID, `,"project_id":"`+w.alt.String()+`"`))), http.StatusUnprocessableEntity, "subtask_context_locked")
	fieldCode(t, do(w.h, stCreateReq(w.f.cookie, body(w.parent.ID, `,"board_column_id":"`+uuid.NewV7().String()+`"`))), "board_column_id", "not_allowed")
	fieldCode(t, do(w.h, stCreateReq(w.f.cookie, body(w.foreign.ID, ""))), "parent_task_id", "not_found")
	fieldCode(t, do(w.h, stCreateReq(w.f.cookie, body(uuid.NewV7(), ""))), "parent_task_id", "not_found")

	other := w.f.db.SeedTenant(t, "Other")
	otherAdmin := w.f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := w.f.seedDivision(t, other, "Theirs")
	theirs := stCreate(t, w.h, w.f.loginIn(t, other, otherAdmin), `{"division_id":"`+otherDiv.String()+`","title":"Theirs"}`)
	fieldCode(t, do(w.h, stCreateReq(w.f.cookie, body(theirs.ID, ""))), "parent_task_id", "not_found")
	wantStatus(t, do(w.h, stCreateReq(w.f.loginIn(t, other, otherAdmin), `{"division_id":"`+otherDiv.String()+`","parent_task_id":"`+w.parent.ID.String()+`","title":"X"}`)),
		http.StatusUnprocessableEntity)

	wantStatus(t, do(w.h, stCreateReq(w.outsiderC, body(w.parent.ID, ""))), http.StatusNotFound)
	fieldCode(t, do(w.h, stCreateReq(w.outsiderC, `{"division_id":"`+w.otherDiv.String()+`","parent_task_id":"`+w.parent.ID.String()+`","title":"X"}`)), "parent_task_id", "not_found")
	if got := stGet(t, w.h, w.staffC, w.kpiParent.ID); !got.Permissions.CanCreateSubtask {
		t.Fatal("staff can_create_subtask on a KPI parent = false; want true")
	}
	if got := stCreate(t, w.h, w.staffC, body(w.kpiParent.ID, "")); got.ParentTaskID == nil {
		t.Fatal("staff sub-task in a KPI parent has no parent")
	}
	if got := stCreate(t, w.h, w.staffC, body(w.parent.ID, "")); got.ParentTaskID == nil {
		t.Fatal("staff sub-task in a project parent has no parent")
	}

	r := func() *http.Request {
		return idempotent(req(http.MethodPost, "/api/v1/tasks", w.f.cookie, body(w.parent.ID, "")), "subtask-replay")
	}
	first := stDecode(t, do(w.h, r()), http.StatusCreated)
	again := stDecode(t, do(w.h, r()), http.StatusCreated)
	if first.ID != again.ID || first.Number != again.Number {
		t.Fatalf("replay = %s/%d, first %s/%d", again.ID, again.Number, first.ID, first.Number)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM tasks WHERE parent_task_id = $1`, w.parent.ID); n != 5 {
		t.Fatalf("sub-tasks after replay = %d, want 5", n)
	}
}

func TestSubtaskParentUpdateRules(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	d := w.div.String()
	loose := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+d+`","kpi_id":"`+w.kpi.String()+`","title":"Loose"}`)
	other := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+d+`","title":"Other"}`)

	problemOf(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+loose.ID.String()+`"}`), http.StatusUnprocessableEntity, "subtask_cycle")
	problemOf(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.open.ID.String()+`"}`), http.StatusUnprocessableEntity, "subtask_depth_exceeded")
	problemOf(t, stPatch(w.h, w.f.cookie, w.parent, `{"parent_task_id":"`+other.ID.String()+`"}`), http.StatusUnprocessableEntity, "subtask_depth_exceeded")
	fieldCode(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.foreign.ID.String()+`"}`), "parent_task_id", "not_found")
	problemOf(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.parent.ID.String()+`","project_id":"`+w.alt.String()+`"}`),
		http.StatusUnprocessableEntity, "subtask_context_locked")
	problemOf(t, stPatch(w.h, w.f.cookie, w.open, `{"project_id":"`+w.alt.String()+`"}`), http.StatusUnprocessableEntity, "subtask_context_locked")
	wantStatus(t, stPatch(w.h, w.outsiderC, w.open, `{"title":"Nope"}`), http.StatusNotFound)

	set := stDecode(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.parent.ID.String()+`"}`), http.StatusOK)
	if set.ParentTaskID == nil || *set.ParentTaskID != w.parent.ID || set.KpiID != nil || set.ProjectID == nil || *set.ProjectID != w.project {
		t.Fatalf("after set parent = %+v; want the parent's project and no KPI", set)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = $1
		AND before->>'parent_task_id' IS NULL AND after->>'parent_task_id' = $2`, loose.ID, w.parent.ID.String()); n != 1 {
		t.Fatalf("task.parent audit = %d", n)
	}
	cleared := stDecode(t, stPatch(w.h, w.f.cookie, set, `{"parent_task_id":null}`), http.StatusOK)
	if cleared.ParentTaskID != nil || cleared.ProjectID == nil || *cleared.ProjectID != w.project {
		t.Fatalf("after removing parent = %+v; want project kept", cleared)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = $1
		AND before->>'parent_task_id' = $2 AND after->>'parent_task_id' IS NULL`, loose.ID, w.parent.ID.String()); n != 1 {
		t.Fatalf("task.parent removal audit = %d", n)
	}

	moved := stDecode(t, stPatch(w.h, w.f.cookie, stGet(t, w.h, w.f.cookie, w.parent.ID), `{"project_id":"`+w.alt.String()+`"}`), http.StatusOK)
	if moved.ProjectID == nil || *moved.ProjectID != w.alt {
		t.Fatalf("parent project = %v", moved.ProjectID)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM tasks WHERE parent_task_id = $1 AND project_id = $2`, w.parent.ID, w.alt); n != 3 {
		t.Fatalf("sub-tasks moved with the parent = %d, want 3", n)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.update' AND entity_id = ANY($1)
		AND before->>'project_id' = $2 AND after->>'project_id' = $3`, []uuid.UUID{w.open.ID, w.done.ID, w.rej.ID}, w.project.String(), w.alt.String()); n != 3 {
		t.Fatalf("cascade audits = %d, want 3", n)
	}
}

func TestSubtaskArchiveCascade(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	archive := func(id uuid.UUID, cookie string, on bool) *httptest.ResponseRecorder {
		path := "/archive"
		if !on {
			path = "/unarchive"
		}
		return do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+id.String()+path, cookie, "")))
	}
	archived := func(id uuid.UUID) bool {
		return w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND archived_at IS NOT NULL`, id) == 1
	}
	problemOf(t, archive(w.parent.ID, w.f.cookie, true), http.StatusConflict, "task_not_closed")
	wantStatus(t, archive(w.done.ID, w.f.cookie, true), http.StatusOK)
	moveOK(t, w.h, w.parent.ID, w.f.cookie, `{"status":"done"}`)
	if got := stGet(t, w.h, w.f.cookie, w.open.ID); got.Status != "todo" {
		t.Fatalf("moving the parent changed the sub-task status to %s", got.Status)
	}
	wantStatus(t, archive(w.parent.ID, w.f.cookie, true), http.StatusOK)
	for _, id := range []uuid.UUID{w.open.ID, w.done.ID, w.rej.ID} {
		if !archived(id) {
			t.Fatalf("sub-task %s not archived with the parent", id)
		}
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.archive' AND entity_id = ANY($1)`,
		[]uuid.UUID{w.open.ID, w.rej.ID}); n != 2 {
		t.Fatalf("task.archive audits per sub-task = %d, want 2", n)
	}
	loose := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","title":"Loose"}`)
	problemOf(t, archive(loose.ID, w.f.cookie, true), http.StatusConflict, "task_not_closed")
	moveOK(t, w.h, w.open.ID, w.f.cookie, `{"status":"in_progress"}`)
	if !archived(w.open.ID) {
		t.Fatal("status change of a sub-task archived with its parent cleared the archive")
	}

	wantStatus(t, archive(w.parent.ID, w.f.cookie, false), http.StatusOK)
	if archived(w.open.ID) || archived(w.rej.ID) || !archived(w.done.ID) {
		t.Fatalf("after unarchive: open %v rejected %v done %v; want only the separately archived one kept",
			archived(w.open.ID), archived(w.rej.ID), archived(w.done.ID))
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.unarchive' AND entity_id = ANY($1)`,
		[]uuid.UUID{w.open.ID, w.rej.ID}); n != 2 {
		t.Fatalf("task.unarchive audits = %d, want 2", n)
	}

	wantStatus(t, archive(w.parent.ID, w.f.cookie, true), http.StatusOK)
	moveOK(t, w.h, w.parent.ID, w.f.cookie, `{"status":"todo"}`)
	if archived(w.parent.ID) || archived(w.open.ID) || archived(w.rej.ID) {
		t.Fatal("reopening the parent did not restore the sub-tasks archived with it")
	}

	wantStatus(t, archive(w.parent.ID, w.outsiderC, true), http.StatusNotFound)
}

func TestSubtaskDeleteParentReleases(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	wantStatus(t, do(w.h, req(http.MethodDelete, "/api/v1/tasks/"+w.parent.ID.String(), w.f.cookie, "")), http.StatusNoContent)
	got := stGet(t, w.h, w.f.cookie, w.open.ID)
	if got.ParentTaskID != nil || got.ProjectID == nil || *got.ProjectID != w.project {
		t.Fatalf("released sub-task = %+v; want no parent and the project kept", got)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = ANY($1) AND after->>'parent_task_id' IS NULL`,
		[]uuid.UUID{w.open.ID, w.done.ID, w.rej.ID}); n != 3 {
		t.Fatalf("release audits = %d", n)
	}
	if !stIDs(stListAll(t, w.h, w.f.cookie, "division_id="+w.div.String()))[w.open.ID] {
		t.Fatal("released sub-task is not listed as an ordinary task")
	}
}

func TestSubtaskParentList(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	base := "/api/v1/tasks?division_id=" + w.div.String() + "&parent_id=" + w.parent.ID.String()
	first := stPage1(t, w.h, w.f.cookie, base+"&limit=1")
	if len(first.Items) != 1 || first.Items[0].ID != w.open.ID || first.NextCursor == nil {
		t.Fatalf("first page = %+v", first)
	}
	second := stPage1(t, w.h, w.f.cookie, base+"&limit=1&cursor="+url.QueryEscape(*first.NextCursor))
	if len(second.Items) != 1 || second.Items[0].ID != w.done.ID {
		t.Fatalf("second page = %+v", second)
	}
	if got := stPage1(t, w.h, w.f.cookie, base+"&status=done"); len(got.Items) != 1 || got.Items[0].ID != w.done.ID {
		t.Fatalf("status filter = %+v", got.Items)
	}
	if got := stPage1(t, w.h, w.f.cookie, base+"&sort=title"); len(got.Items) != 3 || got.Items[0].ID != w.done.ID {
		t.Fatalf("sort=title = %+v", got.Items)
	}
	if got := stPage1(t, w.h, w.f.cookie, base+"&sort=due"); len(got.Items) != 3 {
		t.Fatalf("sort=due = %d items", len(got.Items))
	}
	if got := stPage1(t, w.h, w.outsiderC, "/api/v1/tasks?division_id="+w.otherDiv.String()+"&parent_id="+w.parent.ID.String()); len(got.Items) != 0 {
		t.Fatalf("cross-division parent list = %d items", len(got.Items))
	}
	if got := stPage1(t, w.h, w.outsiderC, "/api/v1/tasks?division_id="+w.otherDiv.String()+"&parent_id="+w.parent.ID.String()+"&sort=title"); len(got.Items) != 0 {
		t.Fatalf("cross-division sorted parent list = %d items", len(got.Items))
	}
	wantStatus(t, do(w.h, req(http.MethodGet, base, w.outsiderC, "")), http.StatusNotFound)
	other := w.f.db.SeedTenant(t, "Other")
	otherAdmin := w.f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := w.f.seedDivision(t, other, "Theirs")
	if got := stPage1(t, w.h, w.f.loginIn(t, other, otherAdmin), "/api/v1/tasks?division_id="+otherDiv.String()+"&parent_id="+w.parent.ID.String()); len(got.Items) != 0 {
		t.Fatalf("cross-tenant parent list = %d items", len(got.Items))
	}
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/tasks/"+w.open.ID.String(), w.f.loginIn(t, other, otherAdmin), "")), http.StatusNotFound)
	for _, extra := range []string{"&kpi_id=" + w.kpi.String(), "&q=alpha", "&sort=board", "&overdue=true", "&followed=true"} {
		problemOf(t, do(w.h, req(http.MethodGet, base+extra, w.f.cookie, "")), http.StatusBadRequest, "invalid_parameter")
	}

	for range 52 {
		stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+w.parent.ID.String()+`","title":"More"}`)
	}
	p := stGet(t, w.h, w.f.cookie, w.parent.ID)
	if len(p.Subtasks) != 50 || p.SubtasksNextCursor == nil {
		t.Fatalf("detail subtasks = %d next %v; want 50 and a cursor", len(p.Subtasks), p.SubtasksNextCursor)
	}
	rest := stPage1(t, w.h, w.f.cookie, base+"&cursor="+url.QueryEscape(*p.SubtasksNextCursor))
	if len(rest.Items) != 5 || rest.NextCursor != nil {
		t.Fatalf("rest after the detail cursor = %d items, next %v", len(rest.Items), rest.NextCursor)
	}
}

func TestNoListShowsSubtasks(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	f := w.f
	d := "division_id=" + w.div.String()
	for _, id := range append(w.subIDs(), w.parent.ID) {
		wantStatus(t, do(w.h, withIdemKey(req(http.MethodPut, "/api/v1/tasks/"+id.String()+"/follow", f.cookie, ""))), http.StatusOK)
	}
	queries := []string{
		d, d + "&sort=board", d + "&sort=due", d + "&sort=title", d + "&sort=newest",
		d + "&project_id=" + w.project.String(), d + "&kpi_id=" + w.kpi.String(),
		d + "&project_id=" + w.project.String() + "&sort=board", d + "&project_id=" + w.project.String() + "&open=true",
		d + "&assignee_id=" + w.staff.String(), d + "&assignee_id=" + w.staff.String() + "&sort=due",
		d + "&q=alpha", d + "&q=alpha&sort=title", d + "&project_id=" + w.project.String() + "&q=alpha",
		d + "&followed=true", d + "&followed=true&sort=newest", d + "&overdue=true", d + "&open=true", d + "&status=todo",
		d + "&due=overdue", d + "&unassigned=true&sort=due", d + "&standalone=false", d + "&sort=board&archived=false",
	}
	subs := w.subIDs()
	for _, qy := range queries {
		got := stIDs(stListAll(t, w.h, f.cookie, qy))
		for _, s := range subs {
			if got[s] {
				t.Errorf("GET /tasks?%s lists sub-task %s", qy, s)
			}
		}
	}
	if got := stIDs(stListAll(t, w.h, f.cookie, d)); !got[w.parent.ID] || !got[w.kpiParent.ID] {
		t.Fatal("parents missing from the default list")
	}
	listed := stListAll(t, w.h, f.cookie, d+"&project_id="+w.project.String())
	if len(listed) != 1 || listed[0].SubtaskProgress.Done != 1 || listed[0].SubtaskProgress.Total != 2 {
		t.Fatalf("project list = %+v; want the parent with progress 1/2", listed)
	}

	dash := getJSON[gen.DashboardDivision](t, w.h, f.cookie, "/api/v1/dashboard/divisions/"+w.div.String())
	if dash.OverdueTaskCount != 1 || len(dash.TopOverdueTasks) != 1 || dash.TopOverdueTasks[0].Id != w.parent.ID {
		t.Errorf("dashboard overdue = %d %+v; want only the parent", dash.OverdueTaskCount, dash.TopOverdueTasks)
	}
	wl := workloadOf(t, w.h, f.cookie, w.div)
	if wl.Totals.Open > 1 || wl.Totals.Overdue != 1 {
		t.Errorf("workload totals = %+v; want only the parent counted", wl.Totals)
	}
	kpi := getJSON[gen.Kpi](t, w.h, f.cookie, "/api/v1/kpis/"+w.kpi.String())
	if kpi.TasksTotal != 1 || kpi.TasksDone != 0 {
		t.Errorf("kpi tasks %d/%d; want 0/1 (sub-task left out)", kpi.TasksDone, kpi.TasksTotal)
	}
	prj := getJSON[gen.ProjectDetail](t, w.h, f.cookie, "/api/v1/projects/"+w.project.String())
	if prj.TasksTotal != 1 || prj.TasksDone != 0 || prj.Permissions.CanComplete {
		t.Errorf("project tasks %d/%d can_complete %v; want 0/1 and false", prj.TasksDone, prj.TasksTotal, prj.Permissions.CanComplete)
	}
	moveOK(t, w.h, w.parent.ID, f.cookie, `{"status":"done"}`)
	prj = getJSON[gen.ProjectDetail](t, w.h, f.cookie, "/api/v1/projects/"+w.project.String())
	if prj.TasksTotal != 1 || prj.TasksDone != 1 || !prj.Permissions.CanComplete {
		t.Errorf("project with an open sub-task: tasks %d/%d can_complete %v; want 1/1 and true", prj.TasksDone, prj.TasksTotal, prj.Permissions.CanComplete)
	}
}

func TestSubtasksGetDueReminders(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	f := w.f
	pic2 := f.addUser(t, f.tenant, "pic2@example.test", "staff")
	f.addMember(t, f.tenant, w.div, pic2, "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "staff")
	f.addMember(t, f.tenant, w.div, sup, "supervisor")
	mgr := f.addUser(t, f.tenant, "mgr@example.test", "manager")
	now := time.Now().UTC()
	today, tomorrow := now.Format(time.DateOnly), now.AddDate(0, 0, 1).Format(time.DateOnly)
	d, s, p2 := w.div.String(), w.staff.String(), pic2.String()
	parent := stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","title":"Due","assignee_ids":["`+s+`"],"due_date":"`+today+`"}`)
	subToday := stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+parent.ID.String()+`","title":"Due sub","assignee_ids":["`+s+`","`+p2+`"],"due_date":"`+today+`"}`)
	subTomorrow := stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+parent.ID.String()+`","title":"Next sub","assignee_ids":["`+p2+`"],"due_date":"`+tomorrow+`"}`)
	subDone := stCreate(t, w.h, f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+parent.ID.String()+`","title":"Done sub","assignee_ids":["`+s+`"],"due_date":"`+today+`"}`)
	w.setStatus(t, subDone.ID, "done")
	if _, err := collab.NotifyDueSoon(context.Background(), f.db.App, collab.DueSoonArgs{TenantID: f.tenant, DivisionID: w.div, Date: today}); err != nil {
		t.Fatal(err)
	}
	reminders := func(task, user uuid.UUID, kind string) int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE task_id = $1 AND recipient_id = $2 AND kind = $3`, task, user, kind)
	}
	for _, c := range []struct {
		task, user uuid.UUID
		kind       string
	}{
		{parent.ID, w.staff, "due_today"},
		{subToday.ID, w.staff, "due_today"},
		{subToday.ID, pic2, "due_today"},
		{subTomorrow.ID, pic2, "due_tomorrow"},
	} {
		if n := reminders(c.task, c.user, c.kind); n != 1 {
			t.Errorf("%s reminders for task %s to %s = %d, want 1", c.kind, c.task, c.user, n)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE task_id = ANY($1) AND kind IN ('due_today', 'due_tomorrow')`,
		[]uuid.UUID{subToday.ID, subTomorrow.ID, subDone.ID}); n != 3 {
		t.Errorf("sub-task due reminders = %d, want 3 (open sub-tasks, PICs only)", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE task_id = $1 AND kind IN ('due_today', 'due_tomorrow')`, subDone.ID); n != 0 {
		t.Errorf("done sub-task reminders = %d, want 0", n)
	}

	if n, err := collab.NotifyTeamDigest(context.Background(), f.db.App, collab.TeamDigestArgs{TenantID: f.tenant, DivisionID: w.div, Date: today}); err != nil || n != 1 {
		t.Fatalf("team digest inserted %d (%v), want 1", n, err)
	}
	if n, err := collab.NotifyManagerDigest(context.Background(), f.db.App, collab.ManagerDigestArgs{TenantID: f.tenant, Date: today}); err != nil || n != 1 {
		t.Fatalf("manager digest inserted %d (%v), want 1", n, err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'team_digest'
		AND digest_scope = 'division' AND division_id = $2 AND overdue_count = 2`, sup, w.div); n != 1 {
		t.Errorf("supervisor digest rows = %d, want 1 with the overdue parent and open sub-task", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND kind = 'team_digest'
		AND digest_scope = 'organization' AND overdue_count = 2`, mgr); n != 1 {
		t.Errorf("manager digest rows = %d, want 1 with the overdue parent and open sub-task", n)
	}

	dash := getJSON[gen.DashboardDivision](t, w.h, f.cookie, "/api/v1/dashboard/divisions/"+d)
	if dash.OverdueTaskCount != 1 || len(dash.TopOverdueTasks) != 1 || dash.TopOverdueTasks[0].Id != w.parent.ID {
		t.Errorf("dashboard overdue = %d %+v; want only the parent", dash.OverdueTaskCount, dash.TopOverdueTasks)
	}
	if wl := workloadOf(t, w.h, f.cookie, w.div); wl.Totals.Overdue != 1 {
		t.Errorf("workload overdue = %d; want only the parent", wl.Totals.Overdue)
	}
	for _, qy := range []string{"division_id=" + d + "&overdue=true", "division_id=" + d + "&due=overdue", "division_id=" + d + "&sort=due"} {
		got := stIDs(stListAll(t, w.h, f.cookie, qy))
		for _, id := range []uuid.UUID{w.open.ID, subToday.ID, subTomorrow.ID} {
			if got[id] {
				t.Errorf("GET /tasks?%s lists sub-task %s", qy, id)
			}
		}
	}
	for _, extra := range []string{"&overdue=true", "&due=overdue"} {
		problemOf(t, do(w.h, req(http.MethodGet, "/api/v1/tasks?division_id="+d+"&parent_id="+parent.ID.String()+extra, f.cookie, "")),
			http.StatusBadRequest, "invalid_parameter")
	}
}

func stSubIDs(ts []stTask) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(ts))
	for _, x := range ts {
		out = append(out, x.ID)
	}
	return out
}

func TestSubtaskParentRefAndCanSetParent(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	sub := stGet(t, w.h, w.f.cookie, w.open.ID)
	if sub.Parent == nil || sub.Parent.ID != w.parent.ID || sub.Parent.Key != w.parent.Key || sub.Parent.Title != "Parent alpha" {
		t.Fatalf("sub-task parent = %+v; want %s %s", sub.Parent, w.parent.ID, w.parent.Key)
	}
	if !sub.Permissions.CanSetParent {
		t.Fatal("sub-task can_set_parent = false; want true")
	}
	parent := stGet(t, w.h, w.f.cookie, w.parent.ID)
	if parent.Parent != nil || parent.Permissions.CanSetParent {
		t.Fatalf("parent: parent %+v can_set_parent %v; want null and false", parent.Parent, parent.Permissions.CanSetParent)
	}
	if staffView := stGet(t, w.h, w.staffC, w.open.ID); staffView.Parent == nil || staffView.Parent.ID != w.parent.ID {
		t.Fatalf("staff sees parent %+v", staffView.Parent)
	}
	loose := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","title":"Loose"}`)
	if !loose.Permissions.CanSetParent || loose.Parent != nil {
		t.Fatalf("loose task: can_set_parent %v parent %+v", loose.Permissions.CanSetParent, loose.Parent)
	}
	listed := stListAll(t, w.h, w.f.cookie, "division_id="+w.div.String()+"&project_id="+w.project.String())
	if len(listed) != 1 || listed[0].ID != w.parent.ID || listed[0].Permissions.CanSetParent {
		t.Fatalf("listed parent can_set_parent = %+v; want false", listed)
	}
	wantStatus(t, do(w.h, req(http.MethodGet, "/api/v1/tasks/"+w.open.ID.String(), w.outsiderC, "")), http.StatusNotFound)
}

func TestSubtaskParentArchivedAndCrossDivision(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	d := w.div.String()
	archivedParent := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+d+`","title":"Shelved"}`)
	moveOK(t, w.h, archivedParent.ID, w.f.cookie, `{"status":"done"}`)
	wantStatus(t, do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+archivedParent.ID.String()+"/archive", w.f.cookie, ""))), http.StatusOK)
	archivedRejected := func(r *httptest.ResponseRecorder) {
		t.Helper()
		pr := problemOf(t, r, http.StatusUnprocessableEntity, "subtask_parent_archived")
		if len(pr.Errors) != 1 || pr.Errors[0].Field != "parent_task_id" {
			t.Fatalf("errors = %+v; want parent_task_id", pr.Errors)
		}
	}
	archivedRejected(do(w.h, stCreateReq(w.f.cookie, `{"division_id":"`+d+`","parent_task_id":"`+archivedParent.ID.String()+`","title":"X"}`)))
	loose := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+d+`","title":"Loose"}`)
	archivedRejected(stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+archivedParent.ID.String()+`"}`))
	archivedRejected(stPatch(w.h, w.f.cookie, w.open, `{"parent_task_id":"`+archivedParent.ID.String()+`"}`))
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM tasks WHERE parent_task_id = $1`, archivedParent.ID); n != 0 {
		t.Fatalf("tasks under an archived parent = %d", n)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = ANY($1)`,
		[]uuid.UUID{loose.ID, w.open.ID}); n != 0 {
		t.Fatalf("rejected parent changes audited = %d", n)
	}

	fieldCode(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.foreign.ID.String()+`"}`), "parent_task_id", "not_found")
	wantStatus(t, stPatch(w.h, w.outsiderC, loose, `{"parent_task_id":"`+w.parent.ID.String()+`"}`), http.StatusNotFound)
	wantStatus(t, stPatch(w.h, w.outsiderC, w.open, `{"parent_task_id":null}`), http.StatusNotFound)
	fieldCode(t, stPatch(w.h, w.f.cookie, w.foreign, `{"parent_task_id":"`+w.parent.ID.String()+`"}`), "parent_task_id", "not_found")
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM tasks WHERE id = ANY($1) AND parent_task_id IS NOT NULL`,
		[]uuid.UUID{loose.ID, w.foreign.ID}); n != 0 {
		t.Fatalf("cross-division parent set on %d tasks", n)
	}
	other := w.f.db.SeedTenant(t, "Other")
	otherAdmin := w.f.addUser(t, other, "admin@other.test", "admin")
	wantStatus(t, stPatch(w.h, w.f.loginIn(t, other, otherAdmin), w.open, `{"parent_task_id":null}`), http.StatusNotFound)

	set := stDecode(t, stPatch(w.h, w.f.cookie, loose, `{"parent_task_id":"`+w.parent.ID.String()+`"}`), http.StatusOK)
	if set.ParentTaskID == nil || *set.ParentTaskID != w.parent.ID || set.Parent == nil || set.Parent.ID != w.parent.ID {
		t.Fatalf("after set parent = %+v", set)
	}
	if n := w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = $1
		AND before->>'parent_task_id' IS NULL AND after->>'parent_task_id' = $2 AND actor_id = $3 AND request_id IS NOT NULL`,
		loose.ID, w.parent.ID.String(), w.f.admin); n != 1 {
		t.Fatalf("task.parent audit = %d", n)
	}
}

func TestSubtaskArchivedHiddenAndProgress(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	base := "/api/v1/tasks?division_id=" + w.div.String() + "&parent_id=" + w.parent.ID.String()
	wantStatus(t, do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+w.done.ID.String()+"/archive", w.f.cookie, ""))), http.StatusOK)

	p := stGet(t, w.h, w.f.cookie, w.parent.ID)
	if got := stSubIDs(p.Subtasks); len(got) != 2 || got[0] != w.open.ID || got[1] != w.rej.ID {
		t.Fatalf("detail subtasks = %v; want open and rejected (archived hidden)", got)
	}
	if p.SubtaskProgress.Done != 0 || p.SubtaskProgress.Total != 1 {
		t.Fatalf("progress = %+v; want 0/1 (archived and rejected left out)", p.SubtaskProgress)
	}
	if p.Permissions.CanSetParent {
		t.Fatal("parent with only archived/visible sub-tasks offers can_set_parent")
	}
	for _, path := range []string{base, base + "&sort=title", base + "&sort=due", base + "&status=done"} {
		for _, x := range stPage1(t, w.h, w.f.cookie, path).Items {
			if x.ID == w.done.ID {
				t.Errorf("GET %s lists the archived sub-task", path)
			}
		}
	}
	listed := stListAll(t, w.h, w.f.cookie, "division_id="+w.div.String()+"&project_id="+w.project.String())
	if len(listed) != 1 || listed[0].SubtaskProgress.Done != 0 || listed[0].SubtaskProgress.Total != 1 {
		t.Fatalf("list progress = %+v; want 0/1", listed)
	}

	lone := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","title":"Lone parent"}`)
	only := stCreate(t, w.h, w.f.cookie, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+lone.ID.String()+`","title":"Only"}`)
	moveOK(t, w.h, only.ID, w.f.cookie, `{"status":"done"}`)
	wantStatus(t, do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+only.ID.String()+"/archive", w.f.cookie, ""))), http.StatusOK)
	if got := stGet(t, w.h, w.f.cookie, lone.ID); len(got.Subtasks) != 0 || got.SubtaskProgress.Total != 0 || got.Permissions.CanSetParent {
		t.Fatalf("parent of an archived sub-task = %d subtasks %+v can_set_parent %v; want none, 0/0, false",
			len(got.Subtasks), got.SubtaskProgress, got.Permissions.CanSetParent)
	}

	moveOK(t, w.h, w.parent.ID, w.f.cookie, `{"status":"done"}`)
	wantStatus(t, do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+w.parent.ID.String()+"/archive", w.f.cookie, ""))), http.StatusOK)
	p = stGet(t, w.h, w.f.cookie, w.parent.ID)
	if got := stSubIDs(p.Subtasks); len(got) != 3 {
		t.Fatalf("archived parent subtasks = %v; want all 3", got)
	}
	if p.SubtaskProgress.Done != 1 || p.SubtaskProgress.Total != 2 {
		t.Fatalf("archived parent progress = %+v; want 1/2", p.SubtaskProgress)
	}
	for _, path := range []string{base, base + "&sort=title"} {
		if got := stPage1(t, w.h, w.f.cookie, path).Items; len(got) != 3 {
			t.Errorf("GET %s = %d items; want 3 under an archived parent", path, len(got))
		}
	}
}
