package server_test

import (
	"context"
	"encoding/json/v2"
	"errors"
	"net/http"
	"sync"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/timetracking"
)

// Wave-4 timer security tests (PLAN §7, lean): one running timer per user
// (API 409 + concurrent starts + the unique partial index itself), and
// tenant isolation of time entries (404 / invisible / untouched).

func startTimerReq(cookie string, task uuid.UUID) *http.Request {
	return withIdemKey(req(http.MethodPost, "/api/v1/time-entries/start", cookie, `{"task_id":"`+task.String()+`"}`))
}

func TestTimerOneActivePerUser(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "Ops")
	t1 := f.seedTaskWork(t, f.tenant, div, f.admin, &f.admin).task
	t2 := f.seedTaskWork(t, f.tenant, div, f.admin, &f.admin).task

	w := do(h, startTimerReq(f.cookie, t1))
	if w.Code != http.StatusOK {
		t.Fatalf("start = %d %s", w.Code, w.Body)
	}
	var e struct {
		ID         string `json:"id"`
		TaskID     string `json:"task_id"`
		Duration   *int32 `json:"duration_seconds"`
		AutoClosed bool   `json:"auto_closed"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &e); err != nil || e.TaskID != t1.String() || e.Duration != nil {
		t.Fatalf("start body: %v %s", err, w.Body)
	}
	// A second start (other task or same task) never stops the running timer silently.
	problemOf(t, do(h, startTimerReq(f.cookie, t2)), http.StatusConflict, timetracking.CodeTimerAlreadyRunning)
	problemOf(t, do(h, startTimerReq(f.cookie, t1)), http.StatusConflict, timetracking.CodeTimerAlreadyRunning)
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM time_entries WHERE user_id = $1 AND ended_at IS NULL AND task_id = $2`, f.admin, t1); n != 1 {
		t.Fatalf("running entries on t1 = %d, want 1", n)
	}

	// The unique partial index rejects a direct second running row (runtime role, RLS tx).
	err := pgx.BeginFunc(context.Background(), f.db.App, func(tx pgx.Tx) error {
		if _, err := tx.Exec(context.Background(), `SELECT set_config('app.tenant_id', $1, true)`, f.tenant.String()); err != nil {
			return err
		}
		_, err := tx.Exec(context.Background(), `INSERT INTO time_entries (tenant_id, user_id, task_id) VALUES ($1, $2, $3)`, f.tenant, f.admin, t2)
		return err
	})
	if pgErr, ok := errors.AsType[*pgconn.PgError](err); !ok || pgErr.Code != "23505" || pgErr.ConstraintName != "time_entries_one_active_uidx" {
		t.Fatalf("direct second insert: %v, want unique violation on time_entries_one_active_uidx", err)
	}

	// Stop: server-computed duration; stopping again → 409 timer_not_running.
	if w := do(h, withIdemKey(req(http.MethodPost, "/api/v1/time-entries/stop", f.cookie, ""))); w.Code != http.StatusOK {
		t.Fatalf("stop = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/time-entries/stop", f.cookie, ""))), http.StatusConflict, timetracking.CodeTimerNotRunning)

	// Concurrent starts with distinct keys: exactly one wins, the rest get 409.
	const n = 3
	codes := make([]int, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() {
			task := t1
			if i%2 == 1 {
				task = t2
			}
			codes[i] = do(h, startTimerReq(f.cookie, task)).Code
		})
	}
	wg.Wait()
	ok, conflict := 0, 0
	for _, c := range codes {
		switch c {
		case http.StatusOK:
			ok++
		case http.StatusConflict:
			conflict++
		}
	}
	if ok != 1 || conflict != n-1 {
		t.Fatalf("concurrent starts = %v, want one 200 and %d × 409", codes, n-1)
	}
	if c := f.countRows(t, f.tenant, `SELECT count(*) FROM time_entries WHERE user_id = $1 AND ended_at IS NULL`, f.admin); c != 1 {
		t.Fatalf("running entries = %d, want 1", c)
	}

	// Lazy 12 h auto-close on read: closed at started_at + 12h, audited as system.
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE time_entries SET ended_at = started_at + interval '1 second' WHERE user_id = $1 AND ended_at IS NULL`, f.admin)
		if err != nil {
			return err
		}
		_, err = tx.Exec(context.Background(), `INSERT INTO time_entries (tenant_id, user_id, task_id, started_at) VALUES ($1, $2, $3, now() - interval '13 hours')`,
			f.tenant, f.admin, t2)
		return err
	})
	w = do(h, req(http.MethodGet, "/api/v1/me/time-entries/active", f.cookie, ""))
	if w.Code != http.StatusOK {
		t.Fatalf("active = %d %s", w.Code, w.Body)
	}
	var act struct {
		Entry *struct{ ID string } `json:"entry"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &act); err != nil || act.Entry != nil {
		t.Fatalf("active after 13 h = %s, want entry null", w.Body)
	}
	if c := f.countRows(t, f.tenant, `SELECT count(*) FROM time_entries WHERE user_id = $1 AND auto_closed AND ended_at = started_at + interval '12 hours'`, f.admin); c != 1 {
		t.Fatalf("auto-closed entries = %d, want 1", c)
	}
	if c := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'time_entry.auto_close' AND actor_type = 'system' AND actor_id IS NULL`); c != 1 {
		t.Fatalf("auto-close audit events = %d, want 1", c)
	}
}

// Another tenant's task and entries: start → 404, lists/active never show
// them, stop never touches them.
func TestTimerCrossTenantIsolation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherUser := f.addUser(t, other, "staff@other.test", "admin")
	div := f.seedDivision(t, other, "Secret Division")
	task := f.seedTaskWork(t, other, div, otherUser, &otherUser).task
	entry := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO time_entries (id, tenant_id, user_id, task_id) VALUES ($1, $2, $3, $4)`, entry, other, otherUser, task)
		return err
	})

	problemOf(t, do(h, startTimerReq(f.cookie, task)), http.StatusNotFound, httpx.CodeNotFound)
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/time-entries", f.cookie, ""))); len(ids) != 0 {
		t.Fatalf("GET /me/time-entries leaked %v", ids)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/me/time-entries?task_id="+task.String(), f.cookie, ""))); len(ids) != 0 {
		t.Fatalf("GET /me/time-entries?task_id leaked %v", ids)
	}
	w := do(h, req(http.MethodGet, "/api/v1/me/time-entries/active", f.cookie, ""))
	var act struct {
		Entry *struct{ ID string } `json:"entry"`
	}
	if w.Code != http.StatusOK || json.Unmarshal(w.Body.Bytes(), &act) != nil || act.Entry != nil {
		t.Fatalf("active = %d %s, want entry null", w.Code, w.Body)
	}
	problemOf(t, do(h, withIdemKey(req(http.MethodPost, "/api/v1/time-entries/stop", f.cookie, ""))), http.StatusConflict, timetracking.CodeTimerNotRunning)

	if n := f.countRows(t, other, `SELECT count(*) FROM time_entries WHERE id = $1 AND ended_at IS NULL`, entry); n != 1 {
		t.Fatal("tenant B's running entry changed")
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM time_entries`); n != 0 {
		t.Fatalf("tenant A gained %d entries", n)
	}
}
