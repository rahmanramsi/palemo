package securitytest

import (
	"context"
	"strings"
	"testing"

	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestMigration40BackfillsPICsOfEveryTenant(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000040_")
	ctx := context.Background()
	type seeded struct{ tenant, user, kpi, task uuid.UUID }
	var all []seeded
	for _, name := range []string{"Alpha", "Beta"} {
		s := seeded{tenant: uuid.NewV7(), user: uuid.NewV7(), kpi: uuid.NewV7(), task: uuid.NewV7()}
		division, objective := uuid.NewV7(), uuid.NewV7()
		db.Seed(t, s.tenant, func(tx pgx.Tx) error {
			for _, st := range []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tenants (id, name) VALUES ($1, $2)`, []any{s.tenant, name}},
				{`INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'U', 'staff')`,
					[]any{s.user, s.tenant, strings.ToLower(name) + "@example.test"}},
				{`INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'D')`, []any{division, s.tenant}},
				{`INSERT INTO division_missions (tenant_id, division_id, position, text) VALUES ($1, $2, 1, 'M')`,
					[]any{s.tenant, division}},
				{`INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
					VALUES ($1, $2, $3, 2026, 'O', $4, (SELECT id FROM division_missions WHERE tenant_id = $2 AND division_id = $3))`,
					[]any{objective, s.tenant, division, s.user}},
				{`INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, target, weight, created_by, pic_id)
					VALUES ($1, $2, $3, $4, 'K', 10, 100, $5, $5)`, []any{s.kpi, s.tenant, division, objective, s.user}},
				{`INSERT INTO tasks (id, tenant_id, division_id, kpi_id, title, assignee_id, created_by)
					VALUES ($1, $2, $3, $4, 'T', $5, $5)`, []any{s.task, s.tenant, division, s.kpi, s.user}},
			} {
				if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
					return err
				}
			}
			return nil
		})
		all = append(all, s)
	}

	db.ApplyPending(t)

	for _, s := range all {
		db.Seed(t, s.tenant, func(tx pgx.Tx) error {
			var kpiPic, taskPic uuid.UUID
			var kpiPrimary, taskPrimary bool
			if err := tx.QueryRow(ctx, `SELECT user_id, is_primary FROM kpi_pics WHERE tenant_id = $1 AND kpi_id = $2`,
				s.tenant, s.kpi).Scan(&kpiPic, &kpiPrimary); err != nil {
				t.Errorf("kpi_pics of tenant %s: %v", s.tenant, err)
				return nil
			}
			if err := tx.QueryRow(ctx, `SELECT user_id, is_primary FROM task_assignees WHERE tenant_id = $1 AND task_id = $2`,
				s.tenant, s.task).Scan(&taskPic, &taskPrimary); err != nil {
				t.Errorf("task_assignees of tenant %s: %v", s.tenant, err)
				return nil
			}
			if kpiPic != s.user || !kpiPrimary || taskPic != s.user || !taskPrimary {
				t.Errorf("backfill = kpi %s/%v task %s/%v, want %s primary", kpiPic, kpiPrimary, taskPic, taskPrimary, s.user)
			}
			return nil
		})
	}
}
