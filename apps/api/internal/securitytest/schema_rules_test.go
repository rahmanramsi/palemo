package securitytest

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/db"
)

type sqlCall struct {
	sql  string
	args []any
}

func (f fixture) try(ctx context.Context, tenant uuid.UUID, calls ...sqlCall) error {
	return db.InTenantTx(ctx, f.d.App, tenant, func(tx pgx.Tx) error {
		for _, c := range calls {
			if _, err := tx.Exec(ctx, c.sql, c.args...); err != nil {
				return err
			}
		}
		return nil
	})
}

func (f fixture) must(t *testing.T, tenant uuid.UUID, calls ...sqlCall) {
	t.Helper()
	if err := f.try(t.Context(), tenant, calls...); err != nil {
		t.Fatal(err)
	}
}

func (f fixture) text(t *testing.T, tenant uuid.UUID, sql string, args ...any) string {
	t.Helper()
	var out string
	if err := db.InTenantTx(t.Context(), f.d.App, tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(t.Context(), sql, args...).Scan(&out)
	}); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return out
}

func TestBoardColumnsLabelsAndArchiveFollowTheTaskAndStayInTheTenant(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	project, task, otherTask, label, column := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	f.must(t, f.tenantA,
		sqlCall{`INSERT INTO projects (id, tenant_id, division_id, name, start_date, finish_date, created_by) VALUES ($1, $2, $3, 'P', current_date, current_date + 30, $4)`,
			[]any{project, f.tenantA, f.divisionA, f.userA}},
		sqlCall{`INSERT INTO tasks (id, tenant_id, division_id, project_id, title, status, created_by, number) VALUES ($1, $2, $3, $4, 'T', 'in_progress', $5, 1)`,
			[]any{task, f.tenantA, f.divisionA, project, f.userA}},
		sqlCall{`INSERT INTO task_labels (id, tenant_id, division_id, name, color, created_by) VALUES ($1, $2, $3, 'Urgent', 'red', $4)`,
			[]any{label, f.tenantA, f.divisionA, f.userA}},
		sqlCall{`INSERT INTO task_label_links (tenant_id, task_id, label_id, created_by) VALUES ($1, $2, $3, $4)`, []any{f.tenantA, task, label, f.userA}},
		sqlCall{`INSERT INTO project_board_columns (id, tenant_id, project_id, name, category, position, created_by) VALUES ($1, $2, $3, 'Testing', 'in_progress', 0, $4)`,
			[]any{column, f.tenantA, project, f.userA}},
		sqlCall{`UPDATE tasks SET board_column_id = $2 WHERE id = $1`, []any{task, column}})
	f.must(t, f.tenantB, sqlCall{`INSERT INTO tasks (id, tenant_id, division_id, title, created_by, number) VALUES ($1, $2, $3, 'T', $4, 1)`,
		[]any{otherTask, f.tenantB, f.divisionB, f.userB}})

	f.must(t, f.tenantA, sqlCall{`UPDATE tasks SET status = 'done', completed_at = now() WHERE id = $1`, []any{task}},
		sqlCall{`UPDATE tasks SET archived_at = now(), archived_by = created_by WHERE id = $1`, []any{task}})
	if got := f.text(t, f.tenantA, `SELECT concat_ws(' ', board_column_id IS NULL, archived_by IS NULL) FROM tasks WHERE id = $1`, task); got != "t f" {
		t.Errorf("done and archived: column cleared, archive cleared = %q, want t f", got)
	}
	f.must(t, f.tenantA, sqlCall{`UPDATE tasks SET status = 'todo', completed_at = NULL WHERE id = $1`, []any{task}})
	if got := f.text(t, f.tenantA, `SELECT (archived_by IS NULL)::text FROM tasks WHERE id = $1`, task); got != "true" {
		t.Error("reopening kept the archive")
	}

	if got := f.text(t, f.tenantB, `SELECT ((SELECT count(*) FROM task_labels) + (SELECT count(*) FROM task_label_links) + (SELECT count(*) FROM project_board_columns))::text`); got != "0" {
		t.Errorf("tenant B sees %s rows of tenant A", got)
	}
	if err := f.try(t.Context(), f.tenantB, sqlCall{`INSERT INTO task_label_links (tenant_id, task_id, label_id, created_by) VALUES ($1, $2, $3, $4)`,
		[]any{f.tenantB, otherTask, label, f.userB}}); err == nil {
		t.Error("tenant B linked a label of tenant A")
	}
	if err := f.try(t.Context(), f.tenantB, sqlCall{`UPDATE tasks SET board_column_id = $2 WHERE id = $1`, []any{otherTask, column}}); err == nil {
		t.Error("tenant B used a column of tenant A")
	}
}

func TestTaskStatusAndDefaultBoardRank(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	insert := func(status string, number int) sqlCall {
		return sqlCall{`INSERT INTO tasks (tenant_id, division_id, title, status, created_by, number) VALUES ($1, $2, 'T', $3, $4, $5)`,
			[]any{f.tenantA, f.divisionA, status, f.userA, number}}
	}
	f.must(t, f.tenantA, insert("in_progress", 1))
	wantSQLState(t, f.try(t.Context(), f.tenantA, insert("revision", 2)), sqlStateCheckViolation)
	if rank := f.text(t, f.tenantA, `SELECT board_rank FROM tasks WHERE number = 1`); !strings.HasPrefix(rank, "1") {
		t.Errorf("new task rank %q must sort after ranks that start with 0", rank)
	}
}

func TestImportedKnowledgeVersionNamesItsOriginalWordFile(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	item := uuid.NewV7()
	f.must(t, f.tenantA, sqlCall{`INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title) VALUES ($1, $2, $3, $4, 'sop', 'S')`,
		[]any{item, f.tenantA, f.divisionA, f.userA}})
	const word = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	const original = ", comment_group_ids, original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses"
	from := func(version uuid.UUID, media, size string) string {
		return ", '{g1}', '" + version.String() + "', '" + media + "', " + size + ", sha256('w'), '[]'"
	}
	insert := func(id uuid.UUID, columns, values string) error {
		return f.try(t.Context(), f.tenantA, sqlCall{`INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, size_bytes, sha256, created_by` + columns + `)
			SELECT $1::uuid, $2::uuid, $3::uuid, coalesce(max(number), 0) + 1, 'tenants/' || $1::uuid || '/knowledge/' || $3::uuid || '/versions/' || $2::uuid, 10, sha256('x'), $4::uuid` + values + `
			FROM knowledge_document_versions WHERE item_id = $3::uuid`, []any{f.tenantA, id, item, f.userA}})
	}
	imported := uuid.NewV7()
	for name, err := range map[string]error{
		"an original without losses":    insert(imported, strings.TrimSuffix(original, ", conversion_losses"), strings.TrimSuffix(from(imported, word, "9"), ", '[]'")),
		"an original of nowhere":        insert(uuid.NewV7(), original, from(uuid.NewV7(), word, "9")),
		"an original that is no Word":   insert(imported, original, from(imported, "application/pdf", "9")),
		"an original above the maximum": insert(imported, original, from(imported, word, "52428801")),
	} {
		if err == nil {
			t.Errorf("a version with %s is accepted", name)
		}
	}
	if err := insert(imported, original, from(imported, word, "9")); err != nil {
		t.Fatalf("imported version: %v", err)
	}
	if err := insert(uuid.NewV7(), original, from(imported, word, "9")); err != nil {
		t.Fatalf("copy of the imported version: %v", err)
	}
}
