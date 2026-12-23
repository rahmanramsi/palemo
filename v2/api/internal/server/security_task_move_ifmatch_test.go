package server_test

import (
	"net/http"
	"strconv"
	"testing"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
)

func moveIfMatchReq(task uuid.UUID, cookie, body, etag string) *http.Request {
	r := moveReq(task, cookie, body)
	r.Header.Set("If-Match", etag)
	return r
}

func moveETag(v int32) string { return `"` + strconv.Itoa(int(v)) + `"` }

func TestBoardMoveIfMatch(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	sup := f.addUser(t, f.tenant, "sup@example.test", "supervisor")
	outsider := f.addUser(t, f.tenant, "out@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "Team A", staff)
	f.seedSupervisor(t, f.tenant, div, sup, f.admin)
	f.seedTeam(t, f.tenant, divB, "Team B", outsider)
	staffC, outC := f.login(t, staff), f.login(t, outsider)
	s := f.seedTaskWork(t, f.tenant, div, f.admin, &staff)

	moves := func() int {
		return f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action IN ('task.move', 'task.reorder')`, s.task)
	}
	cur := getTask(t, h, s.task, staffC)

	t.Run("match", func(t *testing.T) {
		w := do(h, moveIfMatchReq(s.task, staffC, `{"status":"in_progress"}`, moveETag(cur.Version)))
		if w.Code != http.StatusOK {
			t.Fatalf("matching If-Match = %d %s", w.Code, w.Body)
		}
		got := decodeBoardTask(t, w.Body)
		if got.Status != tasks.StatusInProgress || got.Version <= cur.Version || w.Header().Get("ETag") != moveETag(got.Version) {
			t.Fatalf("moved = %+v etag %s", got, w.Header().Get("ETag"))
		}
		cur = got
	})

	t.Run("mismatch changes nothing", func(t *testing.T) {
		before := moves()
		for _, body := range []string{`{"status":"done"}`, `{"status":"review"}`, `{"status":"in_progress","after_id":null}`} {
			problemOf(t, do(h, moveIfMatchReq(s.task, staffC, body, moveETag(cur.Version-1))), http.StatusPreconditionFailed,
				httpx.CodeVersionMismatch)
		}
		got := getTask(t, h, s.task, staffC)
		if got.Status != cur.Status || got.Version != cur.Version || len(got.Reviews) != 0 || moves() != before {
			t.Fatalf("stale move changed the task: %+v", got)
		}
	})

	t.Run("malformed", func(t *testing.T) {
		if w := do(h, moveIfMatchReq(s.task, staffC, `{"status":"done"}`, "nope")); w.Code/100 != 4 || w.Code == http.StatusPreconditionFailed {
			t.Fatalf("malformed If-Match = %d %s", w.Code, w.Body)
		}
		if got := getTask(t, h, s.task, staffC); got.Version != cur.Version {
			t.Fatal("malformed If-Match changed the task")
		}
	})

	t.Run("absent header unchanged", func(t *testing.T) {
		got := moveOK(t, h, s.task, staffC, `{"status":"blocked"}`)
		if got.Status != tasks.StatusBlocked {
			t.Fatalf("move without If-Match = %+v", got)
		}
		cur = got
	})

	t.Run("undo of a move into review", func(t *testing.T) {
		w := do(h, moveIfMatchReq(s.task, staffC, `{"status":"review"}`, moveETag(cur.Version)))
		if w.Code != http.StatusOK {
			t.Fatalf("move to review = %d %s", w.Code, w.Body)
		}
		fwd := decodeBoardTask(t, w.Body)
		w = do(h, moveIfMatchReq(s.task, staffC, `{"status":"blocked"}`, moveETag(fwd.Version)))
		if w.Code != http.StatusOK {
			t.Fatalf("inverse move = %d %s", w.Code, w.Body)
		}
		back := decodeBoardTask(t, w.Body)
		if back.Status != tasks.StatusBlocked || len(back.Reviews) == 0 || back.Reviews[0].Status != "withdrawn" {
			t.Fatalf("inverse move = %+v", back)
		}
		problemOf(t, do(h, moveIfMatchReq(s.task, staffC, `{"status":"review"}`, moveETag(fwd.Version))), http.StatusPreconditionFailed,
			httpx.CodeVersionMismatch)
		cur = back
	})

	t.Run("authorization before precondition", func(t *testing.T) {
		before := moves()
		for _, etag := range []string{moveETag(cur.Version), moveETag(cur.Version - 1)} {
			w := do(h, moveIfMatchReq(s.task, outC, `{"status":"done"}`, etag))
			if w.Code != http.StatusForbidden && w.Code != http.StatusNotFound {
				t.Fatalf("outsider move with If-Match %s = %d %s", etag, w.Code, w.Body)
			}
		}
		if got := getTask(t, h, s.task, staffC); got.Version != cur.Version || got.Status != cur.Status || moves() != before {
			t.Fatal("outsider move changed the task")
		}
	})
}
