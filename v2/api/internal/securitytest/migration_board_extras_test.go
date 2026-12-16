package securitytest

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func TestMigration44BoardExtrasAreTenantScoped(t *testing.T) {
	t.Parallel()
	db := testdb.NewBefore(t, "000044_")
	ctx := context.Background()
	type seeded struct{ tenant, user, division, project, task uuid.UUID }
	var all []seeded
	for _, name := range []string{"Alpha", "Beta"} {
		s := seeded{tenant: uuid.NewV7(), user: uuid.NewV7(), division: uuid.NewV7(), project: uuid.NewV7(), task: uuid.NewV7()}
		db.Seed(t, s.tenant, func(tx pgx.Tx) error {
			for _, st := range []struct {
				sql  string
				args []any
			}{
				{`INSERT INTO tenants (id, name) VALUES ($1, $2)`, []any{s.tenant, name}},
				{`INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'U', 'supervisor')`,
					[]any{s.user, s.tenant, strings.ToLower(name) + "@example.test"}},
				{`INSERT INTO divisions (id, tenant_id, name) VALUES ($1, $2, 'D')`, []any{s.division, s.tenant}},
				{`INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, 'P', current_date, current_date + 30, $4)`,
					[]any{s.project, s.tenant, s.division, s.user}},
				{`INSERT INTO tasks (id, tenant_id, division_id, project_id, title, status, created_by) VALUES ($1, $2, $3, $4, 'T', 'in_progress', $5)`,
					[]any{s.task, s.tenant, s.division, s.project, s.user}},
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

	a, b := all[0], all[1]
	label, column := uuid.NewV7(), uuid.NewV7()
	db.Seed(t, a.tenant, func(tx pgx.Tx) error {
		var archived, column2 *uuid.UUID
		for _, st := range []struct {
			sql  string
			args []any
		}{
			{`INSERT INTO task_labels (id, tenant_id, division_id, name, color, created_by) VALUES ($1, $2, $3, 'Urgent', 'red', $4)`,
				[]any{label, a.tenant, a.division, a.user}},
			{`INSERT INTO task_label_links (tenant_id, task_id, label_id, created_by) VALUES ($1, $2, $3, $4)`,
				[]any{a.tenant, a.task, label, a.user}},
			{`INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by) VALUES ($1, $2, $3, 'Testing', 'in_progress', 0, $4)`,
				[]any{column, a.tenant, a.project, a.user}},
			{`UPDATE tasks SET board_column_id = $2 WHERE id = $1`, []any{a.task, column}},
			{`UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, []any{a.task}},
			{`UPDATE tasks SET archived_at = now(), archived_by = created_by WHERE id = $1`, []any{a.task}},
		} {
			if _, err := tx.Exec(ctx, st.sql, st.args...); err != nil {
				return err
			}
		}
		if err := tx.QueryRow(ctx, `SELECT board_column_id FROM tasks WHERE id = $1`, a.task).Scan(&column2); err != nil {
			return err
		}
		if column2 != nil {
			t.Error("a status change kept the board column")
		}
		if _, err := tx.Exec(ctx, `UPDATE tasks SET status = 'todo', completed_at = NULL WHERE id = $1`, a.task); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT archived_by FROM tasks WHERE id = $1`, a.task).Scan(&archived); err != nil {
			return err
		}
		if archived != nil {
			t.Error("reopening kept the archive")
		}
		return nil
	})

	db.Seed(t, b.tenant, func(tx pgx.Tx) error {
		var n int
		if err := tx.QueryRow(ctx, `SELECT (SELECT count(*) FROM task_labels) + (SELECT count(*) FROM task_label_links) + (SELECT count(*) FROM project_board_columns)`).Scan(&n); err != nil {
			return err
		}
		if n != 0 {
			t.Errorf("tenant B sees %d rows of tenant A", n)
		}
		return nil
	})
	if err := trySeed(db.Owner, b.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO task_label_links (tenant_id, task_id, label_id, created_by) VALUES ($1, $2, $3, $4)`,
			b.tenant, b.task, label, b.user)
		return err
	}); err == nil {
		t.Error("tenant B linked a label of tenant A")
	}
	if err := trySeed(db.Owner, b.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE tasks SET board_column_id = $2 WHERE id = $1`, b.task, column)
		return err
	}); err == nil {
		t.Error("tenant B used a column of tenant A")
	}
}

func trySeed(pool interface {
	Begin(context.Context) (pgx.Tx, error)
}, tenant uuid.UUID, fn func(tx pgx.Tx) error) error {
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tenant.String()); err != nil {
		return err
	}
	return fn(tx)
}
