package testdb

import (
	"errors"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const lastMigrationNumberPlusOne = "999999_"

func TestConcurrentIndexMigrationRunsOutsideATransactionAndRecoversFromAnInvalidIndex(t *testing.T) {
	t.Parallel()
	d := New(t)
	ctx := t.Context()
	apply := func(sql string) error {
		return applyMigrations(ctx, withDB(ownerBase, d.Name), []migration{{name: "000999_index", sql: sql}})
	}
	valid := func() string {
		t.Helper()
		var state string
		if err := d.Owner.QueryRow(ctx, `SELECT coalesce((SELECT CASE WHEN indisvalid THEN 'valid' ELSE 'invalid' END
			FROM pg_catalog.pg_index WHERE indexrelid = to_regclass('tasks_concurrent_idx')), 'none')`).Scan(&state); err != nil {
			t.Fatal(err)
		}
		return state
	}
	const create = `CREATE INDEX CONCURRENTLY tasks_concurrent_idx ON tasks (tenant_id, title);`

	err := apply(create + ` SELECT 1;`)
	if pe, ok := errors.AsType[*pgconn.PgError](err); !ok || pe.Code != "25001" {
		t.Fatalf("two statements in a CONCURRENTLY file: %v, want SQLSTATE 25001", err)
	}

	blocker, err := d.Owner.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := blocker.Exec(ctx, `LOCK TABLE tasks IN ROW EXCLUSIVE MODE`); err != nil {
		t.Fatal(err)
	}
	impatient, err := pgx.Connect(ctx, withDB(ownerBase, d.Name))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = impatient.Close(ctx) }()
	if _, err := impatient.Exec(ctx, `SET lock_timeout = '`+(200*time.Millisecond).String()+`'`); err != nil {
		t.Fatal(err)
	}
	if _, err := impatient.Exec(ctx, create, pgx.QueryExecModeSimpleProtocol); err == nil {
		t.Fatal("CONCURRENTLY did not wait for the open transaction")
	}
	if got := valid(); got != "invalid" {
		t.Fatalf("index after the lock timeout: %s, want invalid", got)
	}
	if err := blocker.Rollback(ctx); err != nil {
		t.Fatal(err)
	}

	if err := apply(create); err == nil {
		t.Fatal("the invalid index was silently accepted")
	}
	if err := apply(`DROP INDEX CONCURRENTLY IF EXISTS tasks_concurrent_idx;`); err != nil {
		t.Fatal(err)
	}
	if err := apply(create); err != nil {
		t.Fatal(err)
	}
	if got := valid(); got != "valid" {
		t.Fatalf("index after the documented recovery: %s, want valid", got)
	}
}

func TestNewBeforeAppliesOnlyEarlierMigrations(t *testing.T) {
	t.Parallel()
	for firstPending, wantTasks := range map[string]bool{"000000_": false, lastMigrationNumberPlusOne: true} {
		p := NewBefore(t, firstPending)
		hasTasks := func() (found bool) {
			t.Helper()
			if err := p.Owner.QueryRow(t.Context(), `SELECT to_regclass('tasks') IS NOT NULL`).Scan(&found); err != nil {
				t.Fatal(err)
			}
			return found
		}
		if got := hasTasks(); got != wantTasks {
			t.Errorf("before %s: tasks exists = %v, want %v", firstPending, got, wantTasks)
		}
		p.ApplyPending(t)
		if !hasTasks() {
			t.Errorf("after the pending migrations of %s: tasks is missing", firstPending)
		}
	}
}
