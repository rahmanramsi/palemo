package knowledge_test

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/api/internal/platform/testdb"
)

const canvasMigration = "000087_knowledge_canvas_documents_delete_word_documents"

func migrate(t *testing.T, d *testdb.DB, name string) ([]string, error) {
	t.Helper()
	sql, err := os.ReadFile(filepath.Join("..", "..", "db", "migrations", name))
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	var warnings []string
	cfg := d.Owner.Config().ConnConfig.Copy()
	cfg.OnNotice = func(_ *pgconn.PgConn, n *pgconn.Notice) { warnings = append(warnings, n.Severity+": "+n.Message) }
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close(ctx)
	tx, err := conn.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, string(sql), pgx.QueryExecModeSimpleProtocol); err != nil {
		return warnings, err
	}
	return warnings, tx.Commit(ctx)
}

type migrationTenant struct {
	d                                                  *testdb.DB
	tenant, user, division, markdown, word, empty, doc uuid.UUID
}

func (m migrationTenant) run(t *testing.T, sql string, args ...any) error {
	t.Helper()
	ctx := context.Background()
	tx, err := m.d.Owner.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, m.tenant.String()); err != nil {
		t.Fatal(err)
	}
	if _, err := tx.Exec(ctx, sql, args...); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (m migrationTenant) must(t *testing.T, sql string, args ...any) {
	t.Helper()
	if err := m.run(t, sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func (m migrationTenant) text(t *testing.T, pool interface {
	BeginTx(context.Context, pgx.TxOptions) (pgx.Tx, error)
}, sql string, args ...any) string {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.BeginTx(ctx, pgx.TxOptions{})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, m.tenant.String()); err != nil {
		t.Fatal(err)
	}
	var out string
	if err := tx.QueryRow(ctx, sql, args...).Scan(&out); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return out
}

const wordMedia = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

func seedOldKnowledge(t *testing.T, d *testdb.DB, name string) migrationTenant {
	t.Helper()
	m := migrationTenant{d: d, tenant: d.SeedTenant(t, name), user: uuid.NewV7(), division: uuid.NewV7(),
		markdown: uuid.NewV7(), word: uuid.NewV7(), empty: uuid.NewV7(), doc: uuid.NewV7()}
	objective, kpi, checkin, other := uuid.NewV7(), uuid.NewV7(), uuid.NewV7(), uuid.NewV7()
	m.must(t, `INSERT INTO users (id, tenant_id, email, display_name) VALUES ($1, $2, 'a@example.test', 'Author')`, m.user, m.tenant)
	m.must(t, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $3, 'D', 'D'), ($2, $3, 'E', 'E')`, m.division, other, m.tenant)
	m.must(t, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown, content_format, document_text, open_comment_count, version, updated_at)
		VALUES ($1, $4, $5, $6, 'guide', 'Catatan', 'katalama', 'markdown', '', 0, 1, '2026-01-02'),
		       ($2, $4, $5, $6, 'sop', 'Prosedur', '', 'docx', 'katalama', 1, 7, '2026-01-02'),
		       ($3, $4, $5, $6, 'note', 'Kosong', '', 'markdown', '', 0, 3, '2026-01-02')`, m.markdown, m.word, m.empty, m.tenant, m.division, m.user)
	m.must(t, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, media_type, size_bytes, sha256, extraction_status, created_by, comments, open_comment_count)
		VALUES ($1, $2, $3, 1, 'tenants/' || $1::uuid || '/knowledge/' || $3::uuid || '/versions/' || $2::uuid, $4, 10, sha256('x'), 'ok', $5, '[{"id":"0"}]', 1)`,
		m.tenant, m.doc, m.word, wordMedia, m.user)
	m.must(t, `INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by) VALUES ($1, $2, $3, $4)`, m.tenant, m.word, m.doc, m.user)
	m.must(t, `INSERT INTO knowledge_document_working (tenant_id, item_id, id, object_key, media_type, size_bytes, sha256, extraction_status, updated_by)
		VALUES ($1, $2, $3, 'tenants/' || $1::uuid || '/knowledge/' || $2::uuid || '/working/' || $3::uuid, $4, 10, sha256('x'), 'failed', $5)`,
		m.tenant, m.word, uuid.NewV7(), wordMedia, m.user)
	m.must(t, `INSERT INTO knowledge_shares (tenant_id, item_id, division_id) VALUES ($1, $2, $3)`, m.tenant, m.word, other)
	m.must(t, `INSERT INTO knowledge_recent_opens (tenant_id, user_id, item_id) VALUES ($1, $2, $3)`, m.tenant, m.user, m.word)
	m.must(t, `INSERT INTO division_missions (tenant_id, division_id, position, text) SELECT $1, $2, 1, 'M'
		WHERE NOT EXISTS (SELECT 1 FROM division_missions WHERE tenant_id = $1 AND division_id = $2)`, m.tenant, m.division)
	m.must(t, `INSERT INTO objectives (id, tenant_id, division_id, year, name, created_by, mission_id)
		SELECT $1, $2, $3, 2026, 'O', $4, id FROM division_missions WHERE tenant_id = $2 AND division_id = $3 LIMIT 1`, objective, m.tenant, m.division, m.user)
	m.must(t, `INSERT INTO kpis (id, tenant_id, division_id, objective_id, name, baseline, target, actual_source, weight, created_by)
		VALUES ($1, $2, $3, $4, 'K', 0, 100, 'manual', 100, $5)`, kpi, m.tenant, m.division, objective, m.user)
	m.must(t, `INSERT INTO kpi_checkins (id, tenant_id, kpi_id, period_start, value, created_by, updated_by) VALUES ($1, $2, $3, '2026-01-01', 1, $4, $4)`,
		checkin, m.tenant, kpi, m.user)
	m.must(t, `INSERT INTO kpi_checkin_evidence (tenant_id, kpi_id, checkin_id, kind, knowledge_id, created_by) VALUES ($1, $2, $3, 'knowledge', $4, $5)`,
		m.tenant, kpi, checkin, m.word, m.user)
	return m
}

const keptItems = `SELECT string_agg(k.title || '|' || k.kind || '|' || k.status || '|' || k.version || '|' || k.updated_at::date || '|' || k.open_comment_count || '|' || k.document_text, ',' ORDER BY k.title)
	FROM knowledge_items k`

func TestCanvasMigrationDeletesOldContentAndKeepsItems(t *testing.T) {
	t.Parallel()
	d := testdb.NewBefore(t, canvasMigration)
	one, two := seedOldKnowledge(t, d.DB, "Acme"), seedOldKnowledge(t, d.DB, "Beta")

	warnings, err := migrate(t, d.DB, canvasMigration+".up.sql")
	if err != nil {
		t.Fatalf("up: %v", err)
	}
	const warned = "WARNING: deleting all Word and Markdown content of Knowledge: 2 version(s), 2 working copies, 2 Markdown text(s); 4 item(s) stay as empty documents"
	if len(warnings) != 1 || !strings.HasPrefix(warnings[0], warned) {
		t.Fatalf("warnings: %q", warnings)
	}
	for _, m := range []migrationTenant{one, two} {
		if got, want := m.text(t, d.App, keptItems), "Catatan|guide|published|2|2026-01-02|0|,Kosong|note|published|3|2026-01-02|0|,Prosedur|sop|published|8|2026-01-02|0|"; got != want {
			t.Errorf("items:\n%s\n%s", got, want)
		}
		if got := m.text(t, d.App, `SELECT concat_ws(' ', (SELECT count(*) FROM knowledge_document_versions), (SELECT count(*) FROM knowledge_documents),
			(SELECT count(*) FROM knowledge_document_working), (SELECT count(*) FROM knowledge_document_comments), (SELECT count(*) FROM knowledge_document_media))`); got != "0 0 0 0 0" {
			t.Errorf("content left: %s", got)
		}
		if got := m.text(t, d.App, `SELECT concat_ws(' ', (SELECT count(*) FROM knowledge_shares), (SELECT count(*) FROM knowledge_recent_opens), (SELECT count(*) FROM kpi_checkin_evidence WHERE knowledge_id = $1))`, m.word); got != "1 1 1" {
			t.Errorf("shares, recent opens and evidence: %s", got)
		}
		if got := m.text(t, d.App, `SELECT count(*) || ' ' || count(*) FILTER (WHERE search_vector @@ to_tsquery('simple', 'katalama')) FROM knowledge_items WHERE search_vector @@ to_tsquery('simple', 'katalama | prosedur')`); got != "1 0" {
			t.Errorf("search: %s", got)
		}
	}
	nobody := one
	nobody.tenant = uuid.NewV7()
	if got := nobody.text(t, d.App, `SELECT count(*)::text FROM knowledge_items`); got != "0" {
		t.Errorf("another tenant sees %s items", got)
	}
	for name, sql := range map[string]string{
		"forced row security": `SELECT string_agg(relname, ' ') FROM pg_class WHERE relkind = 'r' AND relname LIKE 'knowledge%' AND NOT (relrowsecurity AND relforcerowsecurity)`,
		"triggers":            `SELECT string_agg(tgname, ' ') FROM pg_trigger WHERE tgenabled <> 'O' AND tgrelid = 'knowledge_items'::regclass`,
	} {
		var off *string
		if err := d.Owner.QueryRow(context.Background(), sql).Scan(&off); err != nil || off != nil {
			t.Errorf("%s: %v %v", name, off, err)
		}
	}
}

func TestCanvasMigrationUpAndDown(t *testing.T) {
	t.Parallel()
	d := testdb.NewBefore(t, canvasMigration)
	m := seedOldKnowledge(t, d.DB, "Acme")
	if _, err := migrate(t, d.DB, canvasMigration+".up.sql"); err != nil {
		t.Fatalf("up: %v", err)
	}

	down := func() ([]string, error) { return migrate(t, d.DB, canvasMigration+".down.sql") }
	warnings, err := down()
	if err != nil || len(warnings) != 1 || !strings.Contains(warnings[0], "does not come back") {
		t.Fatalf("down without canvas content: %v %q", err, warnings)
	}
	if got := m.text(t, d.App, `SELECT string_agg(content_format || length(body_markdown), ' ') FROM knowledge_items`); got != "markdown0 markdown0 markdown0" {
		t.Fatalf("items after down: %s", got)
	}
	if warnings, err = migrate(t, d.DB, canvasMigration+".up.sql"); err != nil || len(warnings) != 0 {
		t.Fatalf("up again: %v %q", err, warnings)
	}

	insert := func(id uuid.UUID, columns, values string) error {
		return m.run(t, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, size_bytes, sha256, extraction_status, created_by, reading`+columns+`)
			SELECT $1::uuid, $2::uuid, $3::uuid, coalesce(max(number), 0) + 1, 'tenants/' || $1::uuid || '/knowledge/' || $3::uuid || '/versions/' || $2::uuid, 10, sha256('x'), 'ok', $4::uuid,
				'{"blocks":[],"truncated":false}'`+values+`
			FROM knowledge_document_versions WHERE item_id = $3::uuid`, m.tenant, id, m.word, m.user)
	}
	const original = ", comment_group_ids, original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses"
	from := func(version uuid.UUID, media, size string) string {
		return ", '{g1}', '" + version.String() + "', '" + media + "', " + size + ", sha256('w'), '[]'"
	}
	imported := uuid.NewV7()
	for name, err := range map[string]error{
		"no groups":                     insert(uuid.NewV7(), "", ""),
		"an original without losses":    insert(uuid.NewV7(), strings.TrimSuffix(original, ", conversion_losses"), strings.TrimSuffix(from(imported, wordMedia, "9"), ", '[]'")),
		"an original of nowhere":        insert(uuid.NewV7(), original, from(uuid.NewV7(), wordMedia, "9")),
		"an original that is no Word":   insert(imported, original, from(imported, "application/pdf", "9")),
		"an original above the maximum": insert(imported, original, from(imported, wordMedia, "52428801")),
	} {
		if err == nil {
			t.Errorf("a version with %s is accepted", name)
		}
	}
	if err := insert(imported, original, from(imported, wordMedia, "9")); err != nil {
		t.Fatalf("imported version: %v", err)
	}
	if err := insert(uuid.NewV7(), original, from(imported, wordMedia, "9")); err != nil {
		t.Fatalf("copy of the imported version: %v", err)
	}

	refused := func(what string) {
		t.Helper()
		if _, err := down(); err == nil || !strings.Contains(err.Error(), "canvas content still exists") {
			t.Fatalf("down with %s: %v", what, err)
		}
	}
	refused("canvas versions")
	m.must(t, `DELETE FROM knowledge_document_versions WHERE item_id = $1`, m.word)
	m.must(t, `INSERT INTO knowledge_document_comments (tenant_id, item_id, group_id, author_id, body) VALUES ($1, $2, 'g1', $3, 'x')`, m.tenant, m.word, m.user)
	refused("a comment")
	m.must(t, `DELETE FROM knowledge_document_comments WHERE item_id = $1`, m.word)
	m.must(t, `INSERT INTO knowledge_document_media (id, tenant_id, item_id, name, object_key, media_type, size_bytes, sha256, created_by)
		VALUES ($1, $2, $3, encode(substring(sha256('p') FROM 1 FOR 16), 'hex') || '.png', 'tenants/' || $2::uuid || '/knowledge/' || $3::uuid || '/media/' || $1::uuid, 'image/png', 1, sha256('p'), $4)`,
		uuid.NewV7(), m.tenant, m.word, m.user)
	refused("a picture")
	m.must(t, `DELETE FROM knowledge_document_media WHERE item_id = $1`, m.word)
	m.must(t, `INSERT INTO knowledge_document_working (tenant_id, item_id, id, object_key, size_bytes, sha256, extraction_status, updated_by, reading, comment_group_ids)
		VALUES ($1, $2, $3, 'tenants/' || $1::uuid || '/knowledge/' || $2::uuid || '/working/' || $3::uuid, 10, sha256('x'), 'ok', $4, '{"blocks":[],"truncated":false}', '{}')`,
		m.tenant, m.word, uuid.NewV7(), m.user)
	refused("a working copy")
	m.must(t, `DELETE FROM knowledge_document_working WHERE item_id = $1`, m.word)
	if _, err := down(); err != nil {
		t.Fatalf("down after removing the content: %v", err)
	}
}
