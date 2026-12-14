// Command devseed creates an idempotent development fixture: one tenant
// ("Palemo Dev"), one user per role, one division supervised by the
// supervisor and one team whose member is the staff user. It connects as
// the schema owner (MIGRATE_DATABASE_URL) because the runtime role cannot
// create tenants. Operations also gets check-in KPIs for the current and next
// year (checkins.go). Run with `make seed-dev`; refuses APP_ENV=production.
//
// Logins (dev login, `make run`): admin@palemo.test, manager@palemo.test,
// supervisor@palemo.test, staff@palemo.test.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/auth"
)

const tenantID = "0193f0d2-7a3c-7000-8000-00000000d000"

var users = []struct{ id, email, name, role string }{
	{"0193f0d2-7a3c-7000-8000-00000000d001", "admin@palemo.test", "Dev Admin", "admin"},
	{"0193f0d2-7a3c-7000-8000-00000000d002", "manager@palemo.test", "Dev Manager", "manager"},
	{"0193f0d2-7a3c-7000-8000-00000000d003", "supervisor@palemo.test", "Dev Supervisor", "supervisor"},
	{"0193f0d2-7a3c-7000-8000-00000000d004", "staff@palemo.test", "Dev Staff", "staff"},
}

const (
	divisionID = "0193f0d2-7a3c-7000-8000-00000000d101"
	teamID     = "0193f0d2-7a3c-7000-8000-00000000d201"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "devseed:", err) // never prints the URL
		os.Exit(1)
	}
}

func run() error {
	if os.Getenv("APP_ENV") == "production" {
		return errors.New("refusing to seed with APP_ENV=production")
	}
	url := os.Getenv("MIGRATE_DATABASE_URL")
	if url == "" {
		return errors.New("MIGRATE_DATABASE_URL is required")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.Connect(ctx, url)
	if err != nil {
		return errors.New("connect: cannot reach the database as the owner role")
	}
	defer conn.Close(ctx)

	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		// FORCE RLS applies to the owner too: scope the transaction to the tenant.
		stmts := []struct {
			sql  string
			args []any
		}{
			{`SELECT set_config('app.tenant_id', $1, true)`, []any{tenantID}},
			// Dev only: the dev login lookup is not executable by the runtime
			// role after migrations (000007); development opts in here.
			{auth.DevLoginGrantSQL, nil},
			{`INSERT INTO tenants (id, name) VALUES ($1, 'Palemo Dev') ON CONFLICT (id) DO NOTHING`, []any{tenantID}},
		}
		for _, u := range users {
			stmts = append(stmts, struct {
				sql  string
				args []any
			}{`INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, $4, $5)
			   ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, deactivated_at = NULL`,
				[]any{u.id, tenantID, u.email, u.name, u.role}})
		}
		stmts = append(stmts, []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'Operations') ON CONFLICT (id) DO NOTHING`, []any{divisionID, tenantID}},
			{`INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
				[]any{tenantID, divisionID, users[2].id, users[0].id}},
			{`INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $2, $3, 'Ops Team') ON CONFLICT (id) DO NOTHING`, []any{teamID, tenantID, divisionID}},
			{`INSERT INTO team_members (tenant_id, team_id, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, []any{tenantID, teamID, users[3].id}},
		}...)
		for _, s := range stmts {
			if _, err := tx.Exec(ctx, s.sql, s.args...); err != nil {
				return fmt.Errorf("seed: %w", err)
			}
		}
		msg, err := seedCheckins(ctx, tx)
		if err != nil {
			return fmt.Errorf("seed: %w", err)
		}
		fmt.Println("devseed: tenant 'Palemo Dev' with admin/manager/supervisor/staff@palemo.test ready")
		fmt.Println("devseed: " + msg)
		return nil
	})
}
