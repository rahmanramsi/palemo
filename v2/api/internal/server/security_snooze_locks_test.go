package server_test

import (
	"context"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
)

const snoozeLockSQL = `SELECT pg_advisory_xact_lock(hashtextextended('task_snooze:' || $1::uuid::text || ':' || $2::uuid::text, 0))`

func waitAdvisoryWaiter(ctx context.Context, t *testing.T, e *collabEnv) {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		var n int
		if err := e.f.db.App.QueryRow(ctx, `SELECT count(*) FROM pg_locks l
			JOIN pg_database d ON d.oid = l.database AND d.datname = current_database()
			WHERE l.locktype = 'advisory' AND NOT l.granted`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n > 0 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatal("no transaction waited on the held snooze lock")
}

func TestSnoozeCommentFanOutLocksRecipientsInOneOrder(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	ctx := context.Background()
	low, high := e.staffA, e.staffC
	if high.Compare(low) < 0 {
		low, high = high, low
	}
	task := e.standaloneTask(t, e.divA, nil)
	e.follow(t, low, task)
	comment := uuid.NewV7()
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO task_comments (id, tenant_id, task_id, author_id, body) VALUES ($1, $2, $3, $4, 'x')`,
			comment, f.tenant, task, f.admin)
		return err
	})
	actor := f.admin
	ev := collab.Event{TenantID: f.tenant, Kind: collab.EventCommentAdded, TaskID: task, SourceID: comment, ActorID: &actor,
		UserIDs: []uuid.UUID{high}}

	fanOut := make(chan error, 1)
	err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SET LOCAL lock_timeout = '5s'`); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, snoozeLockSQL, low, task); err != nil {
			return err
		}
		go func() {
			fanOut <- db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error { return collab.FanOut(ctx, tx, ev) })
		}()
		waitAdvisoryWaiter(ctx, t, e)
		_, err := tx.Exec(ctx, snoozeLockSQL, high, task)
		return err
	})
	if err != nil {
		t.Fatalf("locking the snooze pairs in user order after a comment fan-out started: %v", err)
	}
	if err := <-fanOut; err != nil {
		t.Fatalf("comment fan-out: %v", err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE source_id = $1`, comment); n != 2 {
		t.Fatalf("notifications = %d, want mention + follower", n)
	}
}

func TestSnoozeDueSoonWaitsForTheSnoozeLock(t *testing.T) {
	t.Parallel()
	e := newCollabEnv(t)
	f := e.f
	ctx := context.Background()
	f.exec(t, f.tenant, `DELETE FROM notifications`)
	date := time.Now().UTC().Format(time.DateOnly)
	task := e.standaloneTask(t, e.divA, &e.staffC)
	f.exec(t, f.tenant, `UPDATE tasks SET due_date = $2::date WHERE id = $1`, task, date)
	f.exec(t, f.tenant, `INSERT INTO task_assignees (tenant_id, task_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
		f.tenant, task, e.staffC)

	type result struct {
		n   int64
		err error
	}
	due := make(chan result, 1)
	err := db.InTenantTx(ctx, f.db.App, f.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, snoozeLockSQL, e.staffC, task); err != nil {
			return err
		}
		go func() {
			n, err := collab.NotifyDueSoon(ctx, f.db.App, collab.DueSoonArgs{TenantID: f.tenant, DivisionID: e.divA, Date: date})
			due <- result{n, err}
		}()
		waitAdvisoryWaiter(ctx, t, e)
		_, err := tx.Exec(ctx, `INSERT INTO task_snoozes (tenant_id, division_id, user_id, task_id, until)
			VALUES ($1, $2, $3, $4, now() + interval '1 day')`, f.tenant, e.divA, e.staffC, task)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	if r := <-due; r.err != nil || r.n != 1 {
		t.Fatalf("due-soon = %d %v", r.n, r.err)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM notifications WHERE recipient_id = $1 AND task_id = $2
		AND kind = 'due_today' AND snoozed_until IS NOT NULL`, e.staffC, task); n != 1 {
		t.Fatal("due reminder that arrived while the task was being snoozed is not snoozed")
	}
}
