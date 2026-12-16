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

func TestMigration56MovesRevisionTasksPerTenant(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000056_")
	ctx := context.Background()
	type seeded struct{ tenant, revision, open, review uuid.UUID }
	var all []seeded
	for _, name := range []string{"Alpha", "Beta"} {
		s := seeded{tenant: uuid.NewV7(), revision: uuid.NewV7(), open: uuid.NewV7(), review: uuid.NewV7()}
		user, decider, division := uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
		db.Seed(t, s.tenant, func(tx pgx.Tx) error {
			for _, st := range []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tenants (id, name) VALUES ($1, $2)`, []any{s.tenant, name}},
				{`INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'U', 'staff'), ($4, $2, $5, 'S', 'supervisor')`,
					[]any{user, s.tenant, strings.ToLower(name) + "@example.test", decider, strings.ToLower(name) + "-s@example.test"}},
				{`INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'D')`, []any{division, s.tenant}},
				{`INSERT INTO tasks (id, tenant_id, division_id, title, status, assignee_id, created_by, updated_at)
					VALUES ($1, $4, $5, 'R', 'revision', $6, $6, '2026-01-01T00:00:00Z'),
					       ($2, $4, $5, 'O', 'in_progress', $6, $6, '2026-01-01T00:00:00Z'),
					       ($3, $4, $5, 'V', 'review', $6, $6, '2026-01-01T00:00:00Z')`,
					[]any{s.revision, s.open, s.review, s.tenant, division, user}},
				{`INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool,
					status, notes, decided_by, decided_at)
					VALUES ($1, $2, $3, 1, $4, $4, 'division_supervisors', 'revision_requested', 'Fix', $5, '2026-01-02T00:00:00Z')`,
					[]any{s.tenant, s.revision, division, user, decider}},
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
			rows, err := tx.Query(ctx, `SELECT id, status, revision_requested_at, updated_at FROM tasks WHERE tenant_id = $1`, s.tenant)
			if err != nil {
				return err
			}
			defer rows.Close()
			n := 0
			for rows.Next() {
				var id uuid.UUID
				var status string
				var requested *time.Time
				var updated time.Time
				if err := rows.Scan(&id, &status, &requested, &updated); err != nil {
					return err
				}
				n++
				switch id {
				case s.revision:
					if status != "in_progress" || requested == nil || !requested.Equal(time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)) {
						t.Errorf("revision task = %s, requested %v", status, requested)
					}
				case s.open:
					if status != "in_progress" || requested != nil {
						t.Errorf("open task = %s, requested %v", status, requested)
					}
				case s.review:
					if status != "review" || requested != nil {
						t.Errorf("review task = %s, requested %v", status, requested)
					}
				}
				if !updated.Equal(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)) {
					t.Errorf("migration touched updated_at of %s", id)
				}
			}
			if n != 3 {
				t.Errorf("tenant %s tasks = %d", s.tenant, n)
			}
			var reviews int
			if err := tx.QueryRow(ctx, `SELECT count(*) FROM reviews WHERE tenant_id = $1 AND status = 'revision_requested'`, s.tenant).Scan(&reviews); err != nil {
				return err
			}
			if reviews != 1 {
				t.Errorf("review history lost: %d", reviews)
			}
			sp, err := tx.Begin(ctx)
			if err != nil {
				return err
			}
			if _, err := sp.Exec(ctx, `UPDATE tasks SET status = 'revision' WHERE id = $1`, s.open); err == nil {
				t.Error("status revision still accepted")
			}
			return sp.Rollback(ctx)
		})
	}
}
