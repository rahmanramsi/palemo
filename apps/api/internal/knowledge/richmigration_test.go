package knowledge_test

import (
	"context"
	"strings"
	"testing"
	"uuid"

	"github.com/palemo/palemo/api/internal/platform/testdb"
)

const (
	richMigration   = "000099_knowledge_rich_documents_delete_canvas_documents"
	signalMigration = "000100_signal_knowledge"
)

func seedCanvasKnowledge(t *testing.T, d *testdb.DB, name string) migrationTenant {
	t.Helper()
	m := migrationTenant{d: d, tenant: d.SeedTenant(t, name), user: uuid.NewV7(), division: uuid.NewV7(), word: uuid.NewV7(), empty: uuid.NewV7(), doc: uuid.NewV7()}
	m.must(t, `INSERT INTO users (id, tenant_id, email, display_name) VALUES ($1, $2, 'a@example.test', 'Author')`, m.user, m.tenant)
	m.must(t, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'D', 'D')`, m.division, m.tenant)
	m.must(t, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, document_text, open_comment_count, version, updated_at)
		VALUES ($1, $3, $4, $5, 'sop', 'Prosedur', 'katalama', 1, 7, '2026-01-02'), ($2, $3, $4, $5, 'note', 'Kosong', '', 0, 3, '2026-01-02')`,
		m.word, m.empty, m.tenant, m.division, m.user)
	m.must(t, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, size_bytes, sha256, extraction_status, reading, created_by, comment_group_ids)
		VALUES ($1, $2, $3, 1, 'tenants/' || $1::uuid || '/knowledge/' || $3::uuid || '/versions/' || $2::uuid, 10, sha256('x'), 'ok', '{"blocks":[],"truncated":false}', $4, '{g1}')`,
		m.tenant, m.doc, m.word, m.user)
	m.must(t, `INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by) VALUES ($1, $2, $3, $4)`, m.tenant, m.word, m.doc, m.user)
	m.must(t, `INSERT INTO knowledge_document_working (tenant_id, item_id, id, object_key, size_bytes, sha256, extraction_status, reading, updated_by, comment_group_ids)
		VALUES ($1, $2, $3, 'tenants/' || $1::uuid || '/knowledge/' || $2::uuid || '/working/' || $3::uuid, 10, sha256('x'), 'ok', '{"blocks":[],"truncated":false}', $4, '{}')`,
		m.tenant, m.word, uuid.NewV7(), m.user)
	m.must(t, `INSERT INTO knowledge_document_comments (tenant_id, item_id, group_id, author_id, body) VALUES ($1, $2, 'g1', $3, 'x')`, m.tenant, m.word, m.user)
	m.must(t, `INSERT INTO knowledge_document_media (id, tenant_id, item_id, name, object_key, media_type, size_bytes, sha256, created_by)
		VALUES ($1, $2, $3, encode(substring(sha256('p') FROM 1 FOR 16), 'hex') || '.png', 'tenants/' || $2::uuid || '/knowledge/' || $3::uuid || '/media/' || $1::uuid, 'image/png', 1, sha256('p'), $4)`,
		uuid.NewV7(), m.tenant, m.word, m.user)
	m.must(t, `INSERT INTO knowledge_shares (tenant_id, item_id, division_id) VALUES ($1, $2, $3)`, m.tenant, m.word, m.division)
	return m
}

func TestRichMigrationEmptiesCanvasDocuments(t *testing.T) {
	t.Parallel()
	d := testdb.NewBefore(t, richMigration)
	one, two := seedCanvasKnowledge(t, d.DB, "Acme"), seedCanvasKnowledge(t, d.DB, "Beta")
	up := func(name string) []string {
		t.Helper()
		warnings, err := migrate(t, d.DB, name+".up.sql")
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		return warnings
	}
	const warned = "WARNING: deleting all canvas content of Knowledge: 2 version(s), 2 working copies, 2 comment(s), 2 picture(s); 2 item(s) stay as empty documents"
	if warnings := up(richMigration); len(warnings) != 1 || !strings.HasPrefix(warnings[0], warned) {
		t.Fatalf("warnings: %q", warnings)
	}
	up(signalMigration)
	for _, m := range []migrationTenant{one, two} {
		if got, want := m.text(t, d.App, keptItems), "Kosong|note|published|3|2026-01-02|0|,Prosedur|sop|published|8|2026-01-02|0|"; got != want {
			t.Errorf("items:\n%s\n%s", got, want)
		}
		if got := m.text(t, d.App, `SELECT concat_ws(' ', (SELECT count(*) FROM knowledge_document_versions), (SELECT count(*) FROM knowledge_documents),
			(SELECT count(*) FROM knowledge_document_working), (SELECT count(*) FROM knowledge_document_comments), (SELECT count(*) FROM knowledge_document_media), (SELECT count(*) FROM knowledge_shares))`); got != "0 0 0 0 0 1" {
			t.Errorf("content and shares: %s", got)
		}
	}
	for name, sql := range map[string]string{
		"forced row security": `SELECT string_agg(relname, ' ') FROM pg_class WHERE relkind = 'r' AND relname LIKE 'knowledge%' AND NOT (relrowsecurity AND relforcerowsecurity)`,
		"triggers":            `SELECT string_agg(tgname, ' ') FROM pg_trigger WHERE tgenabled <> 'O' AND tgrelid = 'knowledge_items'::regclass`,
		"old columns":         `SELECT string_agg(table_name || '.' || column_name, ' ') FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'knowledge%' AND column_name IN ('reading', 'extraction_status')`,
	} {
		var left *string
		if err := d.Owner.QueryRow(context.Background(), sql).Scan(&left); err != nil || left != nil {
			t.Errorf("%s: %v %v", name, left, err)
		}
	}

	one.must(t, `INSERT INTO knowledge_document_comments (tenant_id, item_id, group_id, author_id, body) VALUES ($1, $2, 'g2', $3, 'x')`, one.tenant, one.word, one.user)
	if _, err := migrate(t, d.DB, signalMigration+".down.sql"); err != nil {
		t.Fatalf("down of the signals: %v", err)
	}
	if _, err := migrate(t, d.DB, richMigration+".down.sql"); err == nil || !strings.Contains(err.Error(), "rich content still exists") {
		t.Fatalf("down with content: %v", err)
	}
	one.must(t, `DELETE FROM knowledge_document_comments WHERE item_id = $1`, one.word)
	if warnings, err := migrate(t, d.DB, richMigration+".down.sql"); err != nil || len(warnings) != 1 || !strings.Contains(warnings[0], "does not come back") {
		t.Fatalf("down: %v %q", err, warnings)
	}
	if warnings := up(richMigration); len(warnings) != 0 {
		t.Fatalf("up again: %q", warnings)
	}
	up(signalMigration)
}
