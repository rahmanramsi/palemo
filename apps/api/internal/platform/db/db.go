package db

import (
	"context"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/platform/apperr"
)

type PoolConfig struct {
	URL                 string
	MaxConns            int32
	StatementTimeout    time.Duration
	LockTimeout         time.Duration
	TransactionTimeout  time.Duration
	IdleInTxTimeout     time.Duration
	ConnectTimeout      time.Duration
	AllowPrivilegedRole bool
}

var errParseURLWithoutEchoingPassword = errors.New("parse DATABASE_URL: invalid connection string")

var ErrPrivilegedRole = errors.New("database role can bypass row level security (superuser, BYPASSRLS, or owner of the database or a table, directly or through a role it belongs to); the API must connect as the non-owner application role")

func NewPool(ctx context.Context, c PoolConfig) (*pgxpool.Pool, error) {
	pc, err := pgxpool.ParseConfig(c.URL)
	if err != nil {
		return nil, errParseURLWithoutEchoingPassword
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
	PlanPerParameters(pc.ConnConfig)
	for name, d := range map[string]time.Duration{
		"statement_timeout":                   c.StatementTimeout,
		"lock_timeout":                        c.LockTimeout,
		"transaction_timeout":                 c.TransactionTimeout,
		"idle_in_transaction_session_timeout": c.IdleInTxTimeout,
	} {
		if d > 0 {
			rp[name] = postgresMilliseconds(d)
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

func PlanPerParameters(c *pgx.ConnConfig) {
	c.DefaultQueryExecMode = pgx.QueryExecModeCacheDescribe
}

func connectTimeout(c PoolConfig) time.Duration {
	if c.ConnectTimeout > 0 {
		return c.ConnectTimeout
	}
	return 5 * time.Second
}

const sqlRoleCanEscapeRowSecurity = `
SELECT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_roles r
    WHERE pg_has_role(current_user, r.oid, 'MEMBER')
      AND (r.rolsuper OR r.rolbypassrls
        OR EXISTS (SELECT 1 FROM pg_catalog.pg_database d WHERE d.datname = current_database() AND d.datdba = r.oid)
        OR EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n WHERE n.nspname = 'public' AND n.nspowner = r.oid)
        OR EXISTS (SELECT 1 FROM pg_catalog.pg_class c
                   JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
                   WHERE n.nspname = 'public' AND c.relowner = r.oid)))`

func verifyRuntimeRole(ctx context.Context, pool *pgxpool.Pool) error {
	var privileged bool
	if err := pool.QueryRow(ctx, sqlRoleCanEscapeRowSecurity).Scan(&privileged); err != nil {
		return fmt.Errorf("verify database role: %w", err)
	}
	if privileged {
		return ErrPrivilegedRole
	}
	return nil
}

type Beginner interface {
	BeginTx(ctx context.Context, opts pgx.TxOptions) (pgx.Tx, error)
}

var ErrNoTenant = errors.New("db: tenant id is required")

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

func InTx(ctx context.Context, b Beginner, fn func(pgx.Tx) error) error {
	return inTx(ctx, b, fn)
}

func inTx(ctx context.Context, b Beginner, fn func(pgx.Tx) error) (err error) {
	tx, err := b.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		return ConnectionLost(ctx, true, fmt.Errorf("begin tx: %w", err))
	}
	committed := false
	defer func() {
		if committed {
			return
		}
		rollbackSurvivingRequestCancel, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if rbErr := tx.Rollback(rollbackSurvivingRequestCancel); rbErr != nil && !errors.Is(rbErr, pgx.ErrTxClosed) && err != nil {
			err = errors.Join(err, fmt.Errorf("rollback: %w", rbErr))
		}
	}()
	if err := fn(tx); err != nil {
		return ConnectionLost(ctx, tx.Conn().IsClosed(), err)
	}
	if err := tx.Commit(ctx); err != nil {
		return commitFailure(ctx, fmt.Errorf("commit tx: %w", err))
	}
	committed = true
	return nil
}

func ConnectionLost(ctx context.Context, closed bool, err error) error {
	if err == nil || !closed || ctx.Err() != nil || errors.Is(err, context.Canceled) || endedByOwnTimeout(err) {
		return err
	}
	return fmt.Errorf("%w: %w", apperr.ErrDatabaseLost, err)
}

func commitFailure(ctx context.Context, err error) error {
	refused, answered := errors.AsType[*pgconn.PgError](err)
	definitelyRolledBack := errors.Is(err, pgx.ErrTxCommitRollback) || answered && !serverStopping(refused.Code)
	if definitelyRolledBack || errors.Is(ctx.Err(), context.Canceled) {
		return err
	}
	return fmt.Errorf("%w: %w", apperr.ErrOutcomeUnknown, err)
}

const (
	sqlstateIdleInTxTimeout    = "25P03"
	sqlstateTransactionTimeout = "25P04"
	sqlstateClassOperatorStop  = "57P"
)

func endedByOwnTimeout(err error) bool {
	refused, ok := errors.AsType[*pgconn.PgError](err)
	return ok && (refused.Code == sqlstateIdleInTxTimeout || refused.Code == sqlstateTransactionTimeout)
}

func serverStopping(sqlstate string) bool {
	return strings.HasPrefix(sqlstate, sqlstateClassOperatorStop)
}

func SetLocalStatementTimeout(ctx context.Context, tx pgx.Tx, d time.Duration) error {
	if d < time.Millisecond {
		return errors.New("db: statement timeout must be at least 1ms")
	}
	if _, err := tx.Exec(ctx, `SELECT set_config('statement_timeout', $1, true)`,
		postgresMilliseconds(d)); err != nil {
		return fmt.Errorf("set local statement_timeout: %w", err)
	}
	return nil
}

func SetLocalJITOff(ctx context.Context, tx pgx.Tx) error {
	if _, err := tx.Exec(ctx, `SELECT set_config('jit', 'off', true)`); err != nil {
		return fmt.Errorf("set local jit: %w", err)
	}
	return nil
}

func postgresMilliseconds(d time.Duration) string {
	return strconv.FormatInt(d.Milliseconds(), 10)
}
