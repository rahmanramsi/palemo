// Package db owns the pgx connection pool and the transaction helpers.
//
// Row-Level Security (PLAN K2′): the API connects as a non-owner role without
// BYPASSRLS. Every read or write of tenant data must go through InTenantTx,
// which sets app.tenant_id transaction-locally (set_config(..., true)) so the
// value can never leak to the next borrower of a pooled connection.
package db

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// PoolConfig holds pool settings (values come from config.Config).
type PoolConfig struct {
	URL      string
	MaxConns int32
	// Session timeouts sent as startup RuntimeParams. They are a second layer
	// to ALTER ROLE palemo_app SET … (deploy/postgres): the pool enforces them
	// even against a database where the role defaults were not applied.
	StatementTimeout   time.Duration
	LockTimeout        time.Duration
	TransactionTimeout time.Duration
	IdleInTxTimeout    time.Duration
	ConnectTimeout     time.Duration
	// AllowPrivilegedRole permits a superuser/BYPASSRLS role (never in production).
	AllowPrivilegedRole bool
}

// ErrPrivilegedRole is returned when the runtime role would bypass RLS.
var ErrPrivilegedRole = errors.New("database role is superuser or has BYPASSRLS; the API must connect as the non-owner application role")

// NewPool creates the pool, verifies connectivity, and refuses to start when
// the connected role bypasses RLS. Errors never include the connection string.
func NewPool(ctx context.Context, c PoolConfig) (*pgxpool.Pool, error) {
	pc, err := pgxpool.ParseConfig(c.URL)
	if err != nil {
		return nil, errors.New("parse DATABASE_URL: invalid connection string") // do not wrap: may echo the password
	}
	if c.MaxConns > 0 {
		pc.MaxConns = c.MaxConns
	}
	pc.MaxConnIdleTime = 5 * time.Minute
	pc.HealthCheckPeriod = 30 * time.Second
	if c.ConnectTimeout > 0 {
		pc.ConnConfig.ConnectTimeout = c.ConnectTimeout
	}
	rp := pc.ConnConfig.RuntimeParams
	rp["application_name"] = "palemo-api"
	for name, d := range map[string]time.Duration{
		"statement_timeout":                   c.StatementTimeout,
		"lock_timeout":                        c.LockTimeout,
		"transaction_timeout":                 c.TransactionTimeout,
		"idle_in_transaction_session_timeout": c.IdleInTxTimeout,
	} {
		if d > 0 {
			rp[name] = strconv.FormatInt(d.Milliseconds(), 10) // milliseconds
		}
	}

	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		return nil, fmt.Errorf("create pool: %w", err)
	}
	pingCtx, cancel := context.WithTimeout(ctx, connectTimeout(c))
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	if !c.AllowPrivilegedRole {
		if err := verifyRuntimeRole(pingCtx, pool); err != nil {
			pool.Close()
			return nil, err
		}
	}
	return pool, nil
}

func connectTimeout(c PoolConfig) time.Duration {
	if c.ConnectTimeout > 0 {
		return c.ConnectTimeout
	}
	return 5 * time.Second
}

func verifyRuntimeRole(ctx context.Context, pool *pgxpool.Pool) error {
	var super, bypass bool
	err := pool.QueryRow(ctx,
		`SELECT rolsuper, rolbypassrls FROM pg_catalog.pg_roles WHERE rolname = current_user`,
	).Scan(&super, &bypass)
	if err != nil {
		return fmt.Errorf("verify database role: %w", err)
	}
	if super || bypass {
		return ErrPrivilegedRole
	}
	return nil
}

// Beginner is satisfied by *pgxpool.Pool, *pgx.Conn and pgx.Tx.
type Beginner interface {
	BeginTx(ctx context.Context, opts pgx.TxOptions) (pgx.Tx, error)
}

// ErrNoTenant is returned when InTenantTx is called without a tenant.
var ErrNoTenant = errors.New("db: tenant id is required")

// InTenantTx runs fn in a transaction scoped to tenantID for RLS policies
// (current_setting('app.tenant_id')). tenantID must come from the
// authenticated session, never from client input. The transaction is
// committed when fn returns nil and rolled back on error or panic.
func InTenantTx(ctx context.Context, b Beginner, tenantID uuid.UUID, fn func(pgx.Tx) error) error {
	if tenantID == uuid.Nil() {
		return ErrNoTenant
	}
	return inTx(ctx, b, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tenantID.String()); err != nil {
			return fmt.Errorf("set tenant: %w", err)
		}
		return fn(tx)
	})
}

// InTx runs fn in a transaction without a tenant scope. Use it only for
// tables without RLS (e.g. sessions, login lookups); tenant tables will
// return no rows (RLS default-deny) when accessed this way.
func InTx(ctx context.Context, b Beginner, fn func(pgx.Tx) error) error {
	return inTx(ctx, b, fn)
}

func inTx(ctx context.Context, b Beginner, fn func(pgx.Tx) error) (err error) {
	tx, err := b.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return fmt.Errorf("begin tx: %w", err)
	}
	committed := false
	defer func() {
		if committed {
			return
		}
		// Use a fresh context so a cancelled request still releases the
		// connection cleanly; Rollback after a failed Commit is a no-op.
		rbCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if rbErr := tx.Rollback(rbCtx); rbErr != nil && !errors.Is(rbErr, pgx.ErrTxClosed) && err != nil {
			err = errors.Join(err, fmt.Errorf("rollback: %w", rbErr))
		}
	}()
	if err := fn(tx); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit tx: %w", err)
	}
	committed = true
	return nil
}

// SetLocalStatementTimeout overrides statement_timeout for the rest of tx
// only (SET LOCAL semantics via set_config(..., true)), e.g. for expensive
// dashboard queries (PLAN §2c, G4/G5). The pool default (5 s) and the role
// default apply everywhere else; transaction_timeout (15 s) still bounds the
// whole transaction. d is rounded down to milliseconds and must be positive.
func SetLocalStatementTimeout(ctx context.Context, tx pgx.Tx, d time.Duration) error {
	if d < time.Millisecond {
		return errors.New("db: statement timeout must be at least 1ms")
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('statement_timeout', $1, true)`,
		strconv.FormatInt(d.Milliseconds(), 10)); err != nil {
		return fmt.Errorf("set local statement_timeout: %w", err)
	}
	return nil
}

// SetLocalJITOff disables JIT compilation for the rest of tx. Aggregate
// queries over many rows exceed jit_above_cost, and JIT emission (tens of
// ms) costs more than it saves on these short interactive queries.
func SetLocalJITOff(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, `SELECT set_config('jit', 'off', true)`); err != nil {
		return fmt.Errorf("set local jit: %w", err)
	}
	return nil
}
