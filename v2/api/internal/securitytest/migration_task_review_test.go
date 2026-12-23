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

func TestMigration43BackfillsReviewRequirementPerTenant(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000043_")
	ctx := context.Background()
	type seeded struct {
		tenant                                   uuid.UUID
		plain, revision, withReviewers, withHist uuid.UUID
	}
	var all []seeded
	for _, name := range []string{"Alpha", "Beta"} {
		s := seeded{tenant: uuid.NewV7(), plain: uuid.NewV7(), revision: uuid.NewV7(), withReviewers: uuid.NewV7(), withHist: uuid.NewV7()}
		user, division := uuid.NewV7(), uuid.NewV7()
		db.Seed(t, s.tenant, func(tx pgx.Tx) error {
			stmts := []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tenants (id, name) VALUES ($1, $2)`, []any{s.tenant, name}},
				{`INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'U', 'supervisor')`,
					[]any{user, s.tenant, strings.ToLower(name) + "@example.test"}},
				{`INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'D')`, []any{division, s.tenant}},
			}
			for i, id := range []uuid.UUID{s.plain, s.revision, s.withReviewers, s.withHist} {
				status := "todo"
				if id == s.revision {
					status = "revision"
				}
				stmts = append(stmts, struct {
					sql  string
					args []any
				}{`INSERT INTO tasks (id, tenant_id, division_id, title, status, assignee_id, created_by, position, updated_at)
					VALUES ($1, $2, $3, 'T', $4, $5, $5, $6, '2026-01-01T00:00:00Z')`, []any{id, s.tenant, division, status, user, 10 - i}})
			}
			stmts = append(stmts,
				struct {
					sql  string
					args []any
				}{`INSERT INTO task_reviewers (tenant_id, task_id, user_id) VALUES ($1, $2, $3)`, []any{s.tenant, s.withReviewers, user}},
				struct {
					sql  string
					args []any
				}{`INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by, reviewer_pool)
					VALUES ($1, $2, $3, 1, $4, $4, 'admins')`, []any{s.tenant, s.withHist, division, user}},
			)
			for _, st := range stmts {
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
			want := map[uuid.UUID]bool{s.plain: false, s.revision: true, s.withReviewers: true, s.withHist: true}
			rows, err := tx.Query(ctx, `SELECT id, review_required, review_required_by IS NULL, board_rank, updated_at
				FROM tasks WHERE tenant_id = $1 ORDER BY board_rank`, s.tenant)
			if err != nil {
				return err
			}
			defer rows.Close()
			var order []uuid.UUID
			ranks := map[string]bool{}
			for rows.Next() {
				var id uuid.UUID
				var required, byNull bool
				var rank string
				var updated time.Time
				if err := rows.Scan(&id, &required, &byNull, &rank, &updated); err != nil {
					return err
				}
				if required != want[id] || !byNull {
					t.Errorf("tenant %s task %s review_required = %v (by null %v), want %v", s.tenant, id, required, byNull, want[id])
				}
				if ranks[rank] || !strings.HasPrefix(rank, "0") {
					t.Errorf("rank %q duplicate or not a backfill rank", rank)
				}
				ranks[rank] = true
				if !updated.Equal(time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)) {
					t.Errorf("backfill touched updated_at of %s: %s", id, updated)
				}
				order = append(order, id)
			}
			if len(order) != 4 || order[0] != s.withHist || order[3] != s.plain {
				t.Errorf("backfill order = %v, want by position", order)
			}
			var newRank string
			if err := tx.QueryRow(ctx, `INSERT INTO tasks (tenant_id, division_id, title, created_by, number)
				SELECT tenant_id, division_id, 'New', created_by, 1000 FROM tasks WHERE id = $1 RETURNING board_rank`, s.plain).Scan(&newRank); err != nil {
				return err
			}
			if !strings.HasPrefix(newRank, "1") {
				t.Errorf("new task rank %q does not sort after backfilled ranks", newRank)
			}
			return nil
		})
	}
}
