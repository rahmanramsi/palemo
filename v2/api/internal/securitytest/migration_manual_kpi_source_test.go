package securitytest

import (
	"context"
	"strings"
	"testing"
	"time"

	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestMigration88TurnsManualKpisIntoPeriodActualsPerTenant(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000088_")
	ctx := context.Background()
	written := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	var tenants []uuid.UUID
	for _, name := range []string{"Alpha", "Beta"} {
		tenant, user, division, objective := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		db.Seed(t, tenant, func(tx pgx.Tx) error {
			for _, st := range []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tenants (id, name) VALUES ($1, $2)`, []any{tenant, name}},
				{`INSERT INTO users (id, tenant_id, email, display_name) VALUES ($1, $2, $3, 'U')`,
					[]any{user, tenant, strings.ToLower(name) + "@example.test"}},
				{`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'D', 'D')`, []any{division, tenant}},
				{`INSERT INTO division_missions (tenant_id, division_id, position, text) VALUES ($1, $2, 1, 'M')`, []any{tenant, division}},
				{`INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
					VALUES ($1, $2, $3, 2026, 'O', $4, (SELECT id FROM division_missions WHERE tenant_id = $2 AND division_id = $3))`,
					[]any{objective, tenant, division, user}},
				{`INSERT INTO kpis (tenant_id, division_id, objective_id, name, baseline, target, actual_source, actual, aggregation, weight, created_by, updated_at)
					VALUES ($1, $2, $3, 'manual', NULL, 10, 'manual', 4, 'sum', 25, $4, $5),
					       ($1, $2, $3, 'manual with baseline', 2, 10, 'manual', 4, 'sum', 25, $4, $5),
					       ($1, $2, $3, 'periods', NULL, 10, 'checkins', NULL, 'sum', 25, $4, $5),
					       ($1, $2, $3, 'tasks', NULL, 10, 'tasks_done', NULL, 'sum', 25, $4, $5)`,
					[]any{tenant, division, objective, user, written}},
			} {
				if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
					return err
				}
			}
			return nil
		})
		tenants = append(tenants, tenant)
	}

	db.ApplyPending(t)

	type row struct {
		source, aggregation string
		version             int
	}
	want := map[string]row{
		"manual":               {"checkins", "sum", 2},
		"manual with baseline": {"checkins", "latest", 2},
		"periods":              {"checkins", "sum", 1},
		"tasks":                {"tasks_done", "sum", 1},
	}
	for _, tenant := range tenants {
		db.Seed(t, tenant, func(tx pgx.Tx) error {
			rows, err := tx.Query(ctx, `SELECT name, actual_source, aggregation, version, updated_at FROM kpis WHERE tenant_id = $1`, tenant)
			if err != nil {
				return err
			}
			defer rows.Close()
			n := 0
			for rows.Next() {
				var name string
				var got row
				var updated time.Time
				if err := rows.Scan(&name, &got.source, &got.aggregation, &got.version, &updated); err != nil {
					return err
				}
				n++
				if got != want[name] {
					t.Errorf("%s = %+v, want %+v", name, got, want[name])
				}
				if !updated.Equal(written) {
					t.Errorf("migration touched updated_at of %s", name)
				}
			}
			if n != len(want) {
				t.Errorf("tenant has %d KPIs, want %d", n, len(want))
			}
			return rows.Err()
		})
	}
}
