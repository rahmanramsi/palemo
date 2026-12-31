package server_test

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/authz"
	"github.com/palemo/palemo/api/internal/collab"
	"github.com/palemo/palemo/api/internal/server"
	"github.com/palemo/palemo/api/internal/tasks"
)

func restoreTaskReq(task uuid.UUID, cookie string) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+task.String()+"/restore", cookie, ""))
}

func deleteTaskOK(t *testing.T, h http.Handler, task uuid.UUID, cookie string) {
	t.Helper()
	mustStatus(t, do(h, req(http.MethodDelete, "/api/v1/tasks/"+task.String(), cookie, "")), http.StatusNoContent)
}

func wantProblemField(t *testing.T, w *httptest.ResponseRecorder, status int, code, field string) {
	t.Helper()
	p := problemOf(t, w, status, code)
	if len(p.Errors) != 1 || p.Errors[0].Field != field {
		t.Fatalf("errors = %+v, want field %s", p.Errors, field)
	}
}

func (w *stWorld) auditCount(t *testing.T, action string, id uuid.UUID) int {
	t.Helper()
	return w.f.countRows(t, w.f.tenant, `SELECT count(*) FROM audit_events WHERE action = $1 AND entity_id = $2 AND actor_id IS NOT NULL
		AND request_id IS NOT NULL`, action, id)
}

func TestTaskRestoreBringsBackTheWholeTask(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	f, c, id := w.f, w.f.cookie, w.parent.ID
	removedEarlier := stCreate(t, w.h, c, `{"division_id":"`+w.div.String()+`","parent_task_id":"`+id.String()+`","title":"Removed earlier"}`)
	deleteTaskOK(t, w.h, removedEarlier.ID, c)
	mustComment(t, postComment(w.h, id, w.staffC, "Halo"))
	column := uuid.NewV7()
	f.exec(t, f.tenant, `INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by)
		VALUES ($1, $2, $3, 'Lane', 'todo', 7, $4)`, column, f.tenant, w.project, f.admin)
	f.exec(t, f.tenant, `UPDATE tasks SET board_column_id = $2 WHERE id = $1`, id, column)
	const place = `SELECT count(*) FROM tasks t WHERE t.id = $1 AND t.board_column_id = $2 AND t.deleted_at IS NULL
		AND t.board_rank = (SELECT board_rank FROM tasks WHERE id = $1)
		AND EXISTS (SELECT 1 FROM task_comments WHERE task_id = t.id AND deleted_at IS NULL)
		AND EXISTS (SELECT 1 FROM task_followers WHERE task_id = t.id)`
	before := stGet(t, w.h, c, id)

	deleteTaskOK(t, w.h, id, c)
	mustStatus(t, do(w.h, req(http.MethodGet, "/api/v1/tasks/"+id.String(), c, "")), http.StatusNotFound)
	if got := stGet(t, w.h, c, w.open.ID); got.ParentTaskID != nil {
		t.Fatal("the delete kept the parent of a sub-task")
	}

	res := do(w.h, restoreTaskReq(id, c))
	after := stDecode(t, res, http.StatusOK)
	if after.Version != before.Version+2 || res.Header().Get("ETag") != `"`+strconv.Itoa(int(after.Version))+`"` {
		t.Fatalf("version = %d etag %s, before %d", after.Version, res.Header().Get("ETag"), before.Version)
	}
	if got, want := stIDs(after.Subtasks), stIDs(before.Subtasks); len(got) != len(want) || !got[w.open.ID] || !got[w.done.ID] || !got[w.rej.ID] {
		t.Fatalf("sub-tasks after restore = %v, before %v", got, want)
	}
	if n := f.countRows(t, f.tenant, place, id, column); n != 1 {
		t.Fatal("column, comments or followers did not come back")
	}
	for action, n := range map[string]int{"task.delete": 1, "task.restore": 1} {
		if got := w.auditCount(t, action, id); got != n {
			t.Errorf("%s audited %d times, want %d", action, got, n)
		}
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'task.parent' AND entity_id = $1 AND after ->> 'parent_task_id' = $2`,
		w.open.ID, id.String()); n != 1 {
		t.Errorf("sub-task link audited %d times", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND deleted_at IS NOT NULL AND parent_task_id = $2`, removedEarlier.ID, id); n != 1 {
		t.Error("a sub-task deleted earlier changed")
	}
	mustStatus(t, do(w.h, restoreTaskReq(removedEarlier.ID, c)), http.StatusOK)
}

func TestTaskRestoreLinksASubtaskDeletedAfterItsParent(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	c, id, sub := w.f.cookie, w.parent.ID, w.open.ID
	deleteTaskOK(t, w.h, id, c)
	deleteTaskOK(t, w.h, sub, c)
	if got := stIDs(stDecode(t, do(w.h, restoreTaskReq(id, c)), http.StatusOK).Subtasks); got[sub] {
		t.Fatal("restoring the parent also restored a sub-task deleted on its own")
	}
	got := stDecode(t, do(w.h, restoreTaskReq(sub, c)), http.StatusOK)
	if got.ParentTaskID == nil || *got.ParentTaskID != id {
		t.Fatalf("parent = %v, want %s", got.ParentTaskID, id)
	}
}

func TestTaskRestoreKeepsSubtasksPeopleMovedSince(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	c, id := w.f.cookie, w.parent.ID
	w.setStatus(t, w.done.ID, "todo")
	w.setStatus(t, w.rej.ID, "todo")
	deleteTaskOK(t, w.h, id, c)
	mustStatus(t, stPatch(w.h, c, stGet(t, w.h, c, w.open.ID), `{"title":"Edited meanwhile"}`), http.StatusOK)
	mustStatus(t, stPatch(w.h, c, stGet(t, w.h, c, w.done.ID), `{"project_id":null}`), http.StatusOK)
	elsewhere := stCreate(t, w.h, c, `{"division_id":"`+w.div.String()+`","title":"Elsewhere"}`)
	mustStatus(t, stPatch(w.h, c, stGet(t, w.h, c, w.rej.ID), `{"parent_task_id":"`+elsewhere.ID.String()+`"}`), http.StatusOK)

	got := stIDs(stDecode(t, do(w.h, restoreTaskReq(id, c)), http.StatusOK).Subtasks)
	if len(got) != 1 || !got[w.open.ID] {
		t.Fatalf("sub-tasks = %v, want only the one still loose and in the same project", got)
	}
}

func TestTaskRestoreOfArchivedParentArchivesItsSubtasksAgain(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	c, id := w.f.cookie, w.parent.ID
	w.setStatus(t, id, "done")
	mustStatus(t, do(w.h, withIdemKey(req(http.MethodPost, "/api/v1/tasks/"+id.String()+"/archive", c, ""))), http.StatusOK)
	const archived = `SELECT count(*) FROM tasks WHERE parent_task_id = $1 AND archived_with_parent AND archived_at IS NOT NULL`
	want := w.f.countRows(t, w.f.tenant, archived, id)
	if want == 0 {
		t.Fatal("no sub-task was archived with its parent")
	}
	deleteTaskOK(t, w.h, id, c)
	mustStatus(t, do(w.h, restoreTaskReq(id, c)), http.StatusOK)
	if got := w.f.countRows(t, w.f.tenant, archived, id); got != want {
		t.Fatalf("archived sub-tasks = %d, want %d", got, want)
	}
}

func TestTaskRestoreDenied(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	f, id := w.f, w.parent.ID
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	f.addMember(t, f.tenant, w.div, sup, "supervisor")
	supC := f.login(t, sup)
	other := f.db.SeedTenant(t, "Other")
	foreign := f.loginIn(t, other, f.addUser(t, other, "foreign@example.test", "admin"))

	problemOf(t, do(w.h, restoreTaskReq(id, f.cookie)), http.StatusConflict, tasks.CodeInvalidStatusTransition)
	deleteTaskOK(t, w.h, id, supC)
	problemOf(t, do(w.h, restoreTaskReq(id, w.staffC)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(w.h, restoreTaskReq(id, f.cookie)), http.StatusForbidden, authz.CodeForbidden)
	problemOf(t, do(w.h, restoreTaskReq(id, w.outsiderC)), http.StatusNotFound, "not_found")
	problemOf(t, do(w.h, restoreTaskReq(id, foreign)), http.StatusNotFound, "not_found")
	problemOf(t, do(w.h, restoreTaskReq(uuid.NewV7(), supC)), http.StatusNotFound, "not_found")
	mustStatus(t, do(w.h, restoreTaskReq(id, "")), http.StatusUnauthorized)
	mustStatus(t, do(w.h, req(http.MethodPost, "/api/v1/tasks/"+id.String()+"/restore", supC, "")), http.StatusBadRequest)

	f.exec(t, f.tenant, `UPDATE division_members SET role = 'staff' WHERE user_id = $1`, sup)
	f.exec(t, f.tenant, `UPDATE users SET tenant_role = NULL WHERE id = $1`, sup)
	problemOf(t, do(w.h, restoreTaskReq(id, f.login(t, sup))), http.StatusForbidden, authz.CodeForbidden)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM tasks WHERE id = $1 AND deleted_at IS NOT NULL`, id); n != 1 || w.auditCount(t, "task.restore", id) != 0 {
		t.Fatal("a denied restore changed something")
	}
}

func TestTaskRestoreWindow(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	deps := f.deps()
	var late time.Duration
	deps.Now = func() time.Time { return time.Now().Add(late) }
	h := f.handler(t, handlers.New(deps), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	x := stCreate(t, h, f.cookie, `{"division_id":"`+div.String()+`","title":"X"}`)
	deleteTaskOK(t, h, x.ID, f.cookie)
	late = tasks.RestoreWindow + time.Second
	problemOf(t, do(h, restoreTaskReq(x.ID, f.cookie)), http.StatusUnprocessableEntity, collab.CodeUndoExpired)
	late = tasks.RestoreWindow - 10*time.Second
	mustStatus(t, do(h, restoreTaskReq(x.ID, f.cookie)), http.StatusOK)
}

func TestTaskRestoreRepeatedAndConcurrent(t *testing.T) {
	t.Parallel()
	w := newSubtaskWorld(t)
	c, id := w.f.cookie, w.parent.ID
	deleteTaskOK(t, w.h, id, c)
	key := uuid.NewV7().String()
	same := func() *httptest.ResponseRecorder {
		r := req(http.MethodPost, "/api/v1/tasks/"+id.String()+"/restore", c, "")
		r.Header.Set("Idempotency-Key", key)
		return do(w.h, r)
	}
	first, second := stDecode(t, same(), http.StatusOK), stDecode(t, same(), http.StatusOK)
	if first.Version != second.Version || w.auditCount(t, "task.restore", id) != 1 {
		t.Fatalf("a repeated press restored twice: %d then %d", first.Version, second.Version)
	}
	problemOf(t, do(w.h, restoreTaskReq(id, c)), http.StatusConflict, tasks.CodeInvalidStatusTransition)

	deleteTaskOK(t, w.h, id, c)
	codes := make([]int, 6)
	var wg sync.WaitGroup
	for i := range codes {
		wg.Go(func() { codes[i] = do(w.h, restoreTaskReq(id, c)).Code })
	}
	wg.Wait()
	ok := 0
	for _, code := range codes {
		switch code {
		case http.StatusOK:
			ok++
		case http.StatusConflict:
		default:
			t.Errorf("concurrent restore = %d", code)
		}
	}
	if ok != 1 || w.auditCount(t, "task.restore", id) != 2 {
		t.Fatalf("%d of the concurrent restores succeeded, want 1", ok)
	}
}

func TestTaskRestoreRefusedWhenItsPlaceIsGoneOrChanged(t *testing.T) {
	t.Parallel()
	t.Run("parent deleted, then restored", func(t *testing.T) {
		t.Parallel()
		w := newSubtaskWorld(t)
		c := w.f.cookie
		deleteTaskOK(t, w.h, w.open.ID, c)
		deleteTaskOK(t, w.h, w.parent.ID, c)
		wantProblemField(t, do(w.h, restoreTaskReq(w.open.ID, c)), http.StatusConflict, tasks.CodeTaskParentDeleted, "parent_task_id")
		mustStatus(t, do(w.h, restoreTaskReq(w.parent.ID, c)), http.StatusOK)
		if got := stDecode(t, do(w.h, restoreTaskReq(w.open.ID, c)), http.StatusOK); got.ParentTaskID == nil || *got.ParentTaskID != w.parent.ID {
			t.Fatal("the sub-task did not return to its parent")
		}
	})
	t.Run("parent moved to another project", func(t *testing.T) {
		t.Parallel()
		w := newSubtaskWorld(t)
		c := w.f.cookie
		deleteTaskOK(t, w.h, w.open.ID, c)
		mustStatus(t, stPatch(w.h, c, stGet(t, w.h, c, w.parent.ID), `{"project_id":"`+w.alt.String()+`"}`), http.StatusOK)
		problemOf(t, do(w.h, restoreTaskReq(w.open.ID, c)), http.StatusPreconditionFailed, "version_mismatch")
	})
	for name, c := range map[string]struct {
		sql, code, field string
		kpi              bool
		status           int
	}{
		"project deleted": {sql: `UPDATE projects SET deleted_at = now() WHERE id = $1`, code: tasks.CodeTaskParentDeleted, field: "project_id", status: http.StatusConflict},
		"project closed":  {sql: `UPDATE projects SET status = 'cancelled' WHERE id = $1`, code: tasks.CodeProjectClosed, status: http.StatusConflict},
		"kpi deleted":     {sql: `UPDATE kpis SET deleted_at = now() WHERE id = $1`, code: tasks.CodeTaskParentDeleted, field: "kpi_id", kpi: true, status: http.StatusConflict},
		"changed since":   {sql: `UPDATE tasks SET version = version + 1 WHERE project_id = $1`, code: "version_mismatch", status: http.StatusPreconditionFailed},
	} {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			w := newSubtaskWorld(t)
			id, place := w.parent.ID, w.project
			if c.kpi {
				id, place = w.kpiParent.ID, w.kpi
			}
			deleteTaskOK(t, w.h, id, w.f.cookie)
			w.f.exec(t, w.f.tenant, c.sql, place)
			res := do(w.h, restoreTaskReq(id, w.f.cookie))
			if c.field != "" {
				wantProblemField(t, res, c.status, c.code, c.field)
				return
			}
			problemOf(t, res, c.status, c.code)
		})
	}
}
