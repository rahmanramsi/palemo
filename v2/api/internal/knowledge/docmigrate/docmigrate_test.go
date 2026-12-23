package docmigrate_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge/docmigrate"
	"github.com/palemo/palemo/v2/api/internal/objectstore/objectstoretest"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func migration(t *testing.T, name string) string {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "..", "db", "migrations", name))
	if err != nil {
		t.Fatal(err)
	}
	return string(b)
}

func exec(t *testing.T, d *testdb.DB, sql string) error {
	t.Helper()
	_, err := d.Owner.Exec(context.Background(), sql, pgx.QueryExecModeSimpleProtocol)
	return err
}

type seed struct {
	tenant, user, division uuid.UUID
}

func seedTenant(t *testing.T, d *testdb.DB, name string) seed {
	t.Helper()
	s := seed{tenant: d.SeedTenant(t, name), user: uuid.NewV7(), division: uuid.NewV7()}
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, tenant_role) VALUES ($1, $2, $3, 'Author', 'admin')`,
			s.user, s.tenant, name+"@example.test"); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO divisions (id, tenant_id, name, task_prefix) VALUES ($1, $2, 'D', 'D')`, s.division, s.tenant)
		return err
	})
	return s
}

func (s seed) legacyDocument(t *testing.T, d *testdb.DB, content []byte) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	sum := sha256.Sum256(content)
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown, content_format, document_text)
			VALUES ($1, $2, $3, $4, 'guide', 'Legacy', '', 'docx', 'legacy text')`, id, s.tenant, s.division, s.user); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO knowledge_documents (tenant_id, item_id, media_type, content, size_bytes, sha256, extraction_status, reading, updated_by)
			VALUES ($1, $2, $3, $4, $5, $6, 'ok', '{"blocks":[]}', $7)`, s.tenant, id, docx.MediaDocx, content, len(content), sum[:], s.user)
		return err
	})
	return id
}

func count(t *testing.T, d *testdb.DB, tenant uuid.UUID, sql string, args ...any) (n int) {
	t.Helper()
	d.Seed(t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&n) })
	return n
}

func TestMigrateDocumentsMovesLegacyContentIdempotently(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	if err := exec(t, d, migration(t, "000037_knowledge_documents_drop_content.down.sql")); err != nil {
		t.Fatalf("down to M1: %v", err)
	}
	ctx := context.Background()
	store := objectstoretest.New(t)
	a, b := seedTenant(t, d, "a"), seedTenant(t, d, "b")
	docA, docB := dt.Minimal("alpha"), dt.WithImage("beta", 2<<20)
	itemA, itemB := a.legacyDocument(t, d, docA), b.legacyDocument(t, d, docB)
	var out bytes.Buffer
	m := &docmigrate.Migrator{Pool: d.Owner, Store: store, Out: &out}

	if err := exec(t, d, migration(t, "000037_knowledge_documents_drop_content.up.sql")); err == nil ||
		!strings.Contains(err.Error(), "migrate-documents") {
		t.Fatalf("M2 before moving the documents: %v", err)
	}

	r, err := m.Migrate(ctx, true)
	if err != nil || !r.LegacySchema || r.Candidates != 2 || r.Moved != 0 || r.UnmigratedBefore != 2 || r.VersionsAfter != 0 {
		t.Fatalf("dry run: %+v %v", r, err)
	}
	if keys, _ := store.List(ctx, "tenants/", "", 10); len(keys) != 0 {
		t.Fatalf("dry run wrote objects: %v", keys)
	}

	r, err = m.Migrate(ctx, false)
	if err != nil || r.Moved != 2 || r.Failed != 0 || r.UnmigratedAfter != 0 || r.DocumentsBefore != 2 ||
		r.DocumentsAfter != 2 || r.VersionsAfter != 2 {
		t.Fatalf("migrate: %+v %v\n%s", r, err, out.String())
	}
	if n := count(t, d, a.tenant, `SELECT count(*) FROM knowledge_documents kd JOIN knowledge_document_versions v
		ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id
		WHERE kd.item_id = $1 AND v.number = 1 AND v.sha256 = kd.sha256 AND v.created_by = kd.updated_by
		AND v.created_at <= kd.updated_at AND v.document_text = 'legacy text' AND v.reading IS NOT NULL`, itemA); n != 1 {
		t.Fatalf("version row of tenant a: %d", n)
	}

	r, err = m.Migrate(ctx, false)
	if err != nil || r.Candidates != 0 || r.Moved != 0 || r.VersionsAfter != 2 {
		t.Fatalf("second run: %+v %v", r, err)
	}
	v, err := m.Verify(ctx)
	if err != nil || v.Versions != 2 || v.Verified != 2 || v.Mismatched != 0 || v.Missing != 0 || v.NoPointer != 0 {
		t.Fatalf("verify: %+v %v", v, err)
	}

	newer := dt.Minimal("written by the previous binary")
	sum := sha256.Sum256(newer)
	d.Seed(t, b.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE knowledge_documents SET content = $2, size_bytes = $3, sha256 = $4 WHERE item_id = $1`,
			itemB, newer, len(newer), sum[:])
		return err
	})
	if n := count(t, d, b.tenant, `SELECT count(*) FROM knowledge_documents WHERE item_id = $1 AND current_version_id IS NULL`, itemB); n != 1 {
		t.Fatalf("a legacy write must clear the pointer (trigger), got %d rows without pointer", n)
	}
	r, err = m.Migrate(ctx, false)
	if err != nil || r.Moved != 1 || r.UnmigratedAfter != 0 {
		t.Fatalf("after a legacy write: %+v %v", r, err)
	}
	if n := count(t, d, b.tenant, `SELECT count(*) FROM knowledge_documents kd JOIN knowledge_document_versions v
		ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id WHERE kd.item_id = $1 AND v.number = 2 AND v.sha256 = $2`, itemB, sum[:]); n != 1 {
		t.Fatalf("legacy write did not become version 2")
	}

	d.Seed(t, a.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE knowledge_documents SET sha256 = $2 WHERE item_id = $1`, itemA, make([]byte, 32))
		return err
	})
	r, err = m.Migrate(ctx, false)
	if err != nil || r.Failed != 1 || r.UnmigratedAfter != 1 {
		t.Fatalf("corrupt legacy row must fail without a version: %+v %v", r, err)
	}
	d.Seed(t, a.tenant, func(tx pgx.Tx) error {
		s := sha256.Sum256(docA)
		_, err := tx.Exec(ctx, `UPDATE knowledge_documents SET sha256 = $2 WHERE item_id = $1`, itemA, s[:])
		return err
	})
	if r, err = m.Migrate(ctx, false); err != nil || r.UnmigratedAfter != 0 {
		t.Fatalf("repaired row: %+v %v", r, err)
	}

	if err := exec(t, d, migration(t, "000037_knowledge_documents_drop_content.up.sql")); err != nil {
		t.Fatalf("M2 after moving the documents: %v", err)
	}
	r, err = m.Migrate(ctx, false)
	if err != nil || r.LegacySchema || r.Candidates != 0 || r.DocumentsAfter != 2 {
		t.Fatalf("migrate on M2: %+v %v", r, err)
	}
	if v, err = m.Verify(ctx); err != nil || v.Verified != v.Versions || v.Versions < 4 {
		t.Fatalf("verify on M2: %+v %v", v, err)
	}
	keys, err := store.List(ctx, "tenants/", "", 100)
	if err != nil || len(keys) != v.Versions {
		t.Fatalf("objects %d vs versions %d: %v", len(keys), v.Versions, err)
	}
}

func TestVerifyDetectsTamperedObject(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	ctx := context.Background()
	store := objectstoretest.New(t)
	s := seedTenant(t, d, "v")
	item, vid := uuid.NewV7(), uuid.NewV7()
	key := "tenants/" + s.tenant.String() + "/knowledge/" + item.String() + "/versions/" + vid.String()
	content := dt.Minimal("genuine")
	sum := sha256.Sum256(content)
	d.Seed(t, s.tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown, content_format)
			VALUES ($1, $2, $3, $4, 'guide', 'T', '', 'docx')`, item, s.tenant, s.division, s.user); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key, media_type, size_bytes, sha256, extraction_status, created_by)
			VALUES ($1, $2, $3, 1, $4, $5, $6, $7, 'ok', $8)`, s.tenant, vid, item, key, docx.MediaDocx, len(content), sum[:], s.user); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by) VALUES ($1, $2, $3, $4)`,
			s.tenant, item, vid, s.user)
		return err
	})
	tampered := bytes.Clone(content)
	tampered[len(tampered)-1] ^= 1
	if err := store.Put(ctx, key, bytes.NewReader(tampered), int64(len(tampered)), docx.MediaDocx); err != nil {
		t.Fatal(err)
	}
	m := &docmigrate.Migrator{Pool: d.Owner, Store: store}
	v, err := m.Verify(ctx)
	if err != nil || v.Mismatched != 1 || v.Verified != 0 {
		t.Fatalf("tampered: %+v %v", v, err)
	}
	if err := store.Delete(ctx, key); err != nil {
		t.Fatal(err)
	}
	if v, err = m.Verify(ctx); err != nil || v.Missing != 1 {
		t.Fatalf("missing: %+v %v", v, err)
	}
}
