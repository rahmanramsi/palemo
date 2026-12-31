package main

import (
	"maps"
	"os/exec"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/testdb"
)

func TestSeedRefusesOtherDatabasesAndEnvironments(t *testing.T) {
	for _, c := range []struct{ env, url, want string }{
		{"production", "postgres://o:p@127.0.0.1:1/palemo_journeys", "refusing to seed without APP_ENV"},
		{"", "postgres://o:p@127.0.0.1:1/palemo_journeys", "refusing to seed without APP_ENV"},
		{"development", "postgres://o:p@127.0.0.1:1/palemo_v2", "refusing to seed \"palemo_v2\""},
		{"development", "postgres://o:p@127.0.0.1:1/palemo_dev", "refusing to seed \"palemo_dev\""},
		{"development", "postgres://o:p@127.0.0.1:1/palemo_journeysx", "refusing to seed \"palemo_journeysx\""},
		{"development", "postgres://o:p@127.0.0.1:1/palemo_journeys_tpl", "connect: cannot reach the database"},
	} {
		t.Setenv("APP_ENV", c.env)
		t.Setenv("MIGRATE_DATABASE_URL", c.url)
		if err := run(); err == nil || !strings.Contains(err.Error(), c.want) {
			t.Errorf("APP_ENV=%q %s: got %v, want %q", c.env, c.url, err, c.want)
		}
	}
}

func TestSeedGivesJourneysTheirDataOnce(t *testing.T) {
	d := testdb.New(t)
	conn, err := pgx.ConnectConfig(t.Context(), d.Owner.Config().ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close(t.Context()) })
	if err := seed(t.Context(), conn); err == nil {
		t.Fatal("seeded an empty database")
	}
	t.Setenv("APP_ENV", "test")
	t.Setenv("MIGRATE_DATABASE_URL", d.Owner.Config().ConnString())
	devseed := exec.CommandContext(t.Context(), "go", "run", "../devseed")
	if out, err := devseed.CombinedOutput(); err != nil {
		t.Fatalf("devseed: %v\n%s", err, out)
	}
	count := func() map[string]int {
		t.Helper()
		got := map[string]int{}
		err := pgx.BeginFunc(t.Context(), conn, func(tx pgx.Tx) error {
			if _, err := tx.Exec(t.Context(), `SELECT set_config('app.tenant_id', $1, true)`, tenantID); err != nil {
				return err
			}
			for name, sql := range map[string]string{
				"users":           `SELECT count(*) FROM users`,
				"platform admins": `SELECT count(*) FROM users WHERE platform_admin`,
				"divisions":       `SELECT count(*) FROM divisions`,
				"pending reviews": `SELECT count(DISTINCT t.title) FROM reviews r JOIN tasks t ON t.id = r.task_id
					WHERE r.status = 'pending' AND t.status = 'review' AND r.reviewer_pool = 'supervisors'`,
				"overdue tasks":       `SELECT count(*) FROM tasks WHERE status IN ('todo', 'in_progress') AND due_date < current_date`,
				"tasks without a PIC": `SELECT count(*) FROM tasks t WHERE NOT EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id)`,
				"third mission":       `SELECT count(*) FROM division_missions WHERE position = 3 AND text LIKE 'Layanan andal%' AND archived_at IS NULL`,
				"objectives":          `SELECT count(*) FROM objectives`,
				"kpis with an actual": `SELECT count(DISTINCT kpi_id) FROM kpi_checkins WHERE kpi_id::text ~ 'd32[123]$|e321$'`,
				"reviewer inbox":      `SELECT count(*) FROM notifications`,
				"team shares":         `SELECT count(*) FROM knowledge_shares WHERE team_id IS NOT NULL`,
				"division changes":    `SELECT count(*) FROM audit_events WHERE action = 'division.update'`,
				"next task number":    `SELECT task_counter FROM divisions WHERE name = 'Operations'`,
			} {
				var n int
				if err := tx.QueryRow(t.Context(), sql).Scan(&n); err != nil {
					return err
				}
				got[name] = n
			}
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
		return got
	}
	want := map[string]int{
		"users": 10, "platform admins": 1, "divisions": 4, "pending reviews": 8, "overdue tasks": 3, "tasks without a PIC": 0,
		"third mission": 1, "objectives": 5, "kpis with an actual": 4, "reviewer inbox": 8, "team shares": 1,
		"division changes": 1, "next task number": 13,
	}
	for round := range 2 {
		if err := seed(t.Context(), conn); err != nil {
			t.Fatal(err)
		}
		if got := count(); !maps.Equal(got, want) {
			t.Fatalf("round %d: got %v, want %v", round+1, got, want)
		}
	}
}
