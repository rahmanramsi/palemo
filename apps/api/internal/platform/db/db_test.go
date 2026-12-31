package db_test

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/testdb"
)

func singleConnPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	d := testdb.New(t)
	cfg, err := pgxpool.ParseConfig(d.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func currentTenant(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}) (string, error) {
	var v *string
	err := q.QueryRow(ctx, `SELECT current_setting('app.tenant_id', true)`).Scan(&v)
	if v == nil {
		return "", err
	}
	return *v, err
}

func TestInTenantTxRejectsNilTenant(t *testing.T) {
	t.Parallel()
	err := db.InTenantTx(t.Context(), nil, uuid.Nil(), func(pgx.Tx) error { return nil })
	if !errors.Is(err, db.ErrNoTenant) {
		t.Fatalf("err = %v, want ErrNoTenant", err)
	}
}

func TestInTenantTxRollsBackOnErrorAndPanic(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	pool := singleConnPool(t)
	tenant := uuid.NewV7()

	if _, err := pool.Exec(ctx, `CREATE TEMP TABLE IF NOT EXISTS tx_probe (n int)`); err != nil {
		t.Fatalf("create temp table: %v", err)
	}
	sentinel := errors.New("boom")
	err := db.InTenantTx(ctx, pool, tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO tx_probe VALUES (1)`); err != nil {
			return err
		}
		return sentinel
	})
	if !errors.Is(err, sentinel) {
		t.Fatalf("err = %v, want sentinel", err)
	}

	func() {
		defer func() { _ = recover() }()
		_ = db.InTenantTx(ctx, pool, tenant, func(tx pgx.Tx) error {
			if _, err := tx.Exec(ctx, `INSERT INTO tx_probe VALUES (2)`); err != nil {
				return err
			}
			panic("handler bug")
		})
	}()

	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM tx_probe`).Scan(&n); err != nil {
		t.Fatalf("count: %v", err)
	}
	if n != 0 {
		t.Fatalf("rows after failed txs = %d, want 0 (rollback)", n)
	}
	if got, _ := currentTenant(ctx, pool); got != "" {
		t.Fatalf("app.tenant_id leaked after panic: %q", got)
	}
}

func TestNewPoolEnforcesSessionTimeoutsEvenWithoutRoleDefaults(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	pool, err := db.NewPool(t.Context(), db.PoolConfig{
		URL:                d.AppURL(),
		MaxConns:           1,
		StatementTimeout:   4 * time.Second,
		LockTimeout:        1500 * time.Millisecond,
		TransactionTimeout: 14 * time.Second,
		IdleInTxTimeout:    29 * time.Second,
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	want := map[string]string{
		"statement_timeout":                   "4s",
		"lock_timeout":                        "1500ms",
		"transaction_timeout":                 "14s",
		"idle_in_transaction_session_timeout": "29s",
	}
	for name, v := range want {
		var got string
		if err := pool.QueryRow(t.Context(), "SELECT current_setting($1)", name).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != v {
			t.Errorf("%s = %s, want %s", name, got, v)
		}
	}
}

func TestPoolPlansEveryQueryForItsParameters(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	pool, err := db.NewPool(ctx, db.PoolConfig{URL: testdb.New(t).AppURL(), MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	const generic = `SELECT coalesce(sum(generic_plans), 0)::bigint FROM pg_prepared_statements WHERE $1::boolean`
	var plans int64
	for range 12 {
		if err := pool.QueryRow(ctx, generic, true).Scan(&plans); err != nil {
			t.Fatal(err)
		}
	}
	if plans != 0 {
		t.Fatalf("%d executions reused a plan made without looking at the parameters", plans)
	}
}

func TestNewPoolRefusesRolesThatCanEscapeRowSecurity(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	open := func(url string) error {
		pool, err := db.NewPool(t.Context(), db.PoolConfig{URL: url, MaxConns: 1})
		if err == nil {
			pool.Close()
		}
		return err
	}
	if err := open(d.AppURL()); err != nil {
		t.Errorf("application role: %v", err)
	}
	if err := open(d.Owner.Config().ConnString()); !errors.Is(err, db.ErrPrivilegedRole) {
		t.Errorf("owner of the tables = %v, want ErrPrivilegedRole", err)
	}
}
