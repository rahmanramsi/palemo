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

func TestMigration86MarksTasksOfParentsThatRequiredReview(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000086_")
	ctx := context.Background()
	type row struct {
		id       uuid.UUID
		name     string
		required bool
		bumped   bool
	}
	seeded := map[uuid.UUID][]row{}
	for _, name := range []string{"Alpha", "Beta"} {
		tenant := uuid.NewV7()
		user, reviewer, division, mission := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		project, freeProject, objective, freeObjective := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		kpi, freeKpi := uuid.NewV7(), uuid.NewV7()
		db.Seed(t, tenant, func(tx pgx.Tx) error {
			exec := func(sql string, args ...any) {
				t.Helper()
				if _, err := tx.Exec(ctx, sql, args...); err != nil {
					t.Fatalf("%s: %v", sql, err)
				}
			}
			exec(`INSERT INTO tenants (id, name) VALUES ($1, $2)`, tenant, name)
			for prefix, id := range map[string]uuid.UUID{"pic-": user, "reviewer-": reviewer} {
				exec(`INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES ($1, $2, $3, 'U', 'manager')`, id, tenant, prefix+strings.ToLower(name)+"@example.test")
			}
			exec(`INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'D', 'DDD')`, division, tenant)
			exec(`INSERT INTO division_missions (id, tenant_id, division_id, position, text) VALUES ($1, $2, $3, 1, 'M')`, mission, tenant, division)
			for id, required := range map[uuid.UUID]bool{project: true, freeProject: false} {
				exec(`INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by, review_required)
					VALUES ($1, $2, $3, 'P', '2026-01-01', '2026-12-31', $4, $5)`, id, tenant, division, user, required)
			}
			for id, required := range map[uuid.UUID]bool{objective: true, freeObjective: false} {
				exec(`INSERT INTO objectives (id, tenant_id, division_id, mission_id, year, name, created_by, review_required)
					VALUES ($1, $2, $3, $4, 2026, 'O', $5, $6)`, id, tenant, division, mission, user, required)
			}
			for id, parent := range map[uuid.UUID]uuid.UUID{kpi: objective, freeKpi: freeObjective} {
				exec(`INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, weight, created_by) VALUES ($1, $2, $3, $4, 'K', 100, $5)`,
					id, tenant, division, parent, user)
			}
			for i, c := range []struct {
				name, status   string
				project, kpi   *uuid.UUID
				marked         bool
				approved       bool
				required, bump bool
			}{
				{name: "project open", status: "todo", project: &project, required: true, bump: true},
				{name: "kpi open", status: "in_progress", kpi: &kpi, required: true, bump: true},
				{name: "already marked", status: "todo", project: &project, marked: true, required: true},
				{name: "done without approval keeps counting", status: "done", project: &project},
				{name: "done and approved", status: "done", kpi: &kpi, approved: true, required: true, bump: true},
				{name: "free project", status: "todo", project: &freeProject},
				{name: "free kpi", status: "todo", kpi: &freeKpi},
				{name: "standalone", status: "todo"},
				{name: "marked in free project", status: "todo", project: &freeProject, marked: true, required: true},
			} {
				id := uuid.NewV7()
				exec(`INSERT INTO tasks (id, tenant_id, division_id, project_id, kpi_id, title, status, completed_at, assignee_id, created_by, number, review_required, updated_at)
					VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 = 'done' THEN now() END, $8, $8, $9, $10, '2026-01-01T00:00:00Z')`,
					id, tenant, division, c.project, c.kpi, c.name, c.status, user, i+1, c.marked)
				if c.approved {
					exec(`INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool, status, decided_by, decided_at)
						VALUES ($1, $2, $3, 1, $4, $4, 'admins', 'approved', $5, now())`, tenant, id, division, user, reviewer)
				}
				seeded[tenant] = append(seeded[tenant], row{id: id, name: c.name, required: c.required, bumped: c.bump})
			}
			for title, parent := range map[string]*uuid.UUID{"series forced": &project, "series free": &freeProject} {
				exec(`INSERT INTO recurring_series (tenant_id, division_id, project_id, title, frequency, start_date, created_by)
					VALUES ($1, $2, $3, $4, 'daily', '2026-01-01', $5)`, tenant, division, parent, title, user)
			}
			return nil
		})
	}

	db.ApplyPending(t)

	for tenant, rows := range seeded {
		db.Seed(t, tenant, func(tx pgx.Tx) error {
			for _, r := range rows {
				var required, byNull bool
				var version int
				var updated time.Time
				if err := tx.QueryRow(ctx, `SELECT review_required, review_required_by IS NULL, version, updated_at FROM tasks WHERE tenant_id = $1 AND id = $2`,
					tenant, r.id).Scan(&required, &byNull, &version, &updated); err != nil {
					return err
				}
				if required != r.required || !byNull || (version == 2) != r.bumped {
					t.Errorf("%s: required = %v, by null = %v, version = %d", r.name, required, byNull, version)
				}
				if !updated.Equal(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)) {
					t.Errorf("%s: updated_at touched", r.name)
				}
			}
			var forced, free bool
			if err := tx.QueryRow(ctx, `SELECT bool_and(review_required) FILTER (WHERE title = 'series forced'), bool_or(review_required) FILTER (WHERE title = 'series free')
				FROM recurring_series WHERE tenant_id = $1`, tenant).Scan(&forced, &free); err != nil {
				return err
			}
			if !forced || free {
				t.Errorf("series: forced = %v, free = %v", forced, free)
			}
			var left int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns
				WHERE table_schema = 'public' AND table_name IN ('projects', 'objectives') AND column_name = 'review_required'`).Scan(&left); err != nil {
				return err
			}
			if left != 0 {
				t.Errorf("%d review_required columns left on parents", left)
			}
			return nil
		})
	}
}
