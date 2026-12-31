package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/auth/devlogindb"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/tasknum"
)

const tenantID = "0193f0d2-7a3c-7000-8000-00000000d000"

var users = []struct{ id, email, name, tenantRole string }{
	{"0193f0d2-7a3c-7000-8000-00000000d001", "admin@palemo.test", "Dev Admin", "admin"},
	{"0193f0d2-7a3c-7000-8000-00000000d002", "manager@palemo.test", "Dev Manager", "manager"},
	{"0193f0d2-7a3c-7000-8000-00000000d003", "supervisor@palemo.test", "Dev Supervisor", ""},
	{"0193f0d2-7a3c-7000-8000-00000000d004", "staff@palemo.test", "Dev Staff", ""},
	{"0193f0d2-7a3c-7000-8000-00000000d005", "nodivision@palemo.test", "Dev No Division", ""},
}

const (
	divisionID  = "0193f0d2-7a3c-7000-8000-00000000d101"
	divisionBID = "0193f0d2-7a3c-7000-8000-00000000d102"
	teamID      = "0193f0d2-7a3c-7000-8000-00000000d201"
)

var memberships = []struct{ division, user, role string }{
	{divisionID, users[0].id, "staff"},
	{divisionID, users[2].id, "supervisor"},
	{divisionBID, users[2].id, "staff"},
	{divisionID, users[3].id, "staff"},
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "devseed:", err)
		os.Exit(1)
	}
}

func run() error {
	env := config.Env(os.Getenv("APP_ENV"))
	if env == config.EnvProduction {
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
		if err := devlogindb.Install(ctx, tx, env); err != nil {
			return err
		}
		stmts := []struct {
			sql  string
			args []any
		}{
			{`SELECT set_config('app.tenant_id', $1, true)`, []any{tenantID}},
			{`INSERT INTO tenants (id, name) VALUES ($1, 'Palemo Dev') ON CONFLICT (id) DO NOTHING`, []any{tenantID}},
		}
		for _, u := range users {
			stmts = append(stmts, struct {
				sql  string
				args []any
			}{`INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES ($1, $2, $3, $4, NULLIF($5, ''))
			   ON CONFLICT (id) DO UPDATE SET tenant_role = EXCLUDED.tenant_role, deactivated_at = NULL`,
				[]any{u.id, tenantID, u.email, u.name, u.tenantRole}})
		}
		for _, s := range stmts {
			if _, err := tx.Exec(ctx, s.sql, s.args...); err != nil {
				return fmt.Errorf("seed: %w", err)
			}
		}
		stmts = stmts[:0]
		if err := seedDivisions(ctx, tx); err != nil {
			return fmt.Errorf("seed: %w", err)
		}
		for _, m := range memberships {
			stmts = append(stmts, struct {
				sql  string
				args []any
			}{`INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by) VALUES ($1, $2, $3, $4, $5)
			   ON CONFLICT (tenant_id, division_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
				[]any{tenantID, m.division, m.user, m.role, users[0].id}})
		}
		stmts = append(stmts, []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO teams (id, tenant_id, division_id, name) VALUES ($1, $2, $3, 'Ops Team') ON CONFLICT (id) DO NOTHING`, []any{teamID, tenantID, divisionID}},
			{`INSERT INTO team_members (tenant_id, team_id, user_id, division_id) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, []any{tenantID, teamID, users[3].id, divisionID}},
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
		fmt.Println("devseed: tenant 'Palemo Dev' with admin/manager/supervisor/staff/nodivision@palemo.test ready")
		fmt.Println("devseed: " + msg)
		return nil
	})
}

func seedDivisions(ctx context.Context, tx pgx.Tx) error {
	qq := q.New(tx)
	for _, d := range []struct {
		id   string
		name string
	}{{divisionID, "Operations"}, {divisionBID, "Finance"}} {
		prefix, err := tasknum.AutoPrefix(ctx, qq, uuid.MustParse(tenantID), d.name)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING`,
			d.id, tenantID, d.name, prefix); err != nil {
			return err
		}
	}
	return nil
}
