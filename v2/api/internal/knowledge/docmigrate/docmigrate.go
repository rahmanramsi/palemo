package docmigrate

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

type IO struct {
	Stdout io.Writer
	Stderr io.Writer
	Getenv func(string) string
}

const usage = `usage: palemo-api knowledge <command> [flags]

commands:
  migrate-documents [--dry-run]
           copy every knowledge document still stored in PostgreSQL to the object store
           as a new document version (idempotent; prints counts)
  verify-documents
           read every document version back from the object store and compare its SHA-256
`

const tenantsPerPage = 500

func Main(ctx context.Context, args []string, o IO) int {
	if o.Getenv == nil {
		o.Getenv = os.Getenv
	}
	fail := func(err error) int {
		_, _ = fmt.Fprintln(o.Stderr, "palemo-api knowledge:", err)
		return 1
	}
	if len(args) == 0 || (args[0] != "migrate-documents" && args[0] != "verify-documents") {
		_, _ = fmt.Fprint(o.Stderr, usage)
		return 2
	}
	fs := flag.NewFlagSet(args[0], flag.ContinueOnError)
	fs.SetOutput(o.Stderr)
	dry := fs.Bool("dry-run", false, "report what would be moved without writing")
	if err := fs.Parse(args[1:]); err != nil || fs.NArg() != 0 || (*dry && args[0] != "migrate-documents") {
		_, _ = fmt.Fprint(o.Stderr, usage)
		return 2
	}
	env := config.Env(o.Getenv("APP_ENV"))
	osc, err := config.LoadObjectStore(o.Getenv, env)
	if err != nil {
		return fail(err)
	}
	dsn, err := config.OwnerDatabaseURL(o.Getenv)
	if err != nil {
		return fail(err)
	}
	pc, err := pgxpool.ParseConfig(dsn)
	if err != nil {
		return fail(errors.New("invalid owner database URL"))
	}
	pc.MaxConns = 2
	pc.ConnConfig.RuntimeParams["application_name"] = "palemo-docmigrate"
	cctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	pool, err := pgxpool.NewWithConfig(cctx, pc)
	if err == nil {
		err = pool.Ping(cctx)
	}
	cancel()
	if err != nil {
		if pool != nil {
			pool.Close()
		}
		return fail(errors.New("cannot connect to the database with the owner DSN"))
	}
	defer pool.Close()
	store, err := objectstore.New(osc)
	if err != nil {
		return fail(err)
	}
	owner, err := knowledge.DeploymentOwner(ctx, pool)
	if err != nil {
		return fail(err)
	}
	store.SetOwner(owner)
	if err := store.EnsureBucket(ctx, osc.CreateBucket); err != nil {
		return fail(err)
	}
	m := &Migrator{Pool: pool, Store: store, Out: o.Stdout}
	if args[0] == "verify-documents" {
		r, err := m.Verify(ctx)
		r.Print(o.Stdout)
		if err != nil {
			return fail(err)
		}
		if r.Mismatched > 0 || r.Missing > 0 {
			return 1
		}
		return 0
	}
	r, err := m.Migrate(ctx, *dry)
	r.Print(o.Stdout)
	if err != nil {
		return fail(err)
	}
	if r.Failed > 0 || (!*dry && r.UnmigratedAfter > 0) {
		return 1
	}
	return 0
}

type Migrator struct {
	Pool  *pgxpool.Pool
	Store objectstore.Store
	Out   io.Writer
}

type Report struct {
	DryRun           bool
	LegacySchema     bool
	Tenants          int
	DocumentsBefore  int64
	DocumentsAfter   int64
	VersionsBefore   int64
	VersionsAfter    int64
	Candidates       int
	Moved            int
	Superseded       int
	Skipped          int
	Failed           int
	UnmigratedBefore int64
	UnmigratedAfter  int64
}

func (r Report) Print(w io.Writer) {
	if w == nil {
		return
	}
	_, _ = fmt.Fprintf(w, "dry_run=%t legacy_content_column=%t tenants=%d\n", r.DryRun, r.LegacySchema, r.Tenants)
	_, _ = fmt.Fprintf(w, "documents_before=%d documents_after=%d versions_before=%d versions_after=%d\n",
		r.DocumentsBefore, r.DocumentsAfter, r.VersionsBefore, r.VersionsAfter)
	_, _ = fmt.Fprintf(w, "unmigrated_before=%d candidates=%d moved=%d superseded=%d skipped=%d failed=%d unmigrated_after=%d\n",
		r.UnmigratedBefore, r.Candidates, r.Moved, r.Superseded, r.Skipped, r.Failed, r.UnmigratedAfter)
}

func (m *Migrator) say(format string, a ...any) {
	if m.Out != nil {
		_, _ = fmt.Fprintf(m.Out, format+"\n", a...)
	}
}

func (m *Migrator) hasContentColumn(ctx context.Context) (bool, error) {
	var ok bool
	err := m.Pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = 'knowledge_documents' AND column_name = 'content')`).Scan(&ok)
	return ok, err
}

func (m *Migrator) tenants(ctx context.Context) ([]uuid.UUID, error) {
	var out []uuid.UUID
	var after *uuid.UUID
	for {
		ids, err := q.New(m.Pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantsPerPage})
		if err != nil {
			return nil, err
		}
		out = append(out, ids...)
		if len(ids) < tenantsPerPage {
			return out, nil
		}
		last := ids[len(ids)-1]
		after = &last
	}
}

const unmigratedPredicate = `(kd.current_version_id IS NULL OR (kd.content IS NOT NULL AND NOT EXISTS (
	SELECT 1 FROM knowledge_document_versions v
	WHERE v.tenant_id = kd.tenant_id AND v.item_id = kd.item_id AND v.sha256 = kd.sha256)))`

type counts struct{ docs, versions, unmigrated int64 }

func (m *Migrator) count(ctx context.Context, tenant uuid.UUID, legacy bool) (counts, error) {
	var c counts
	err := db.InTenantTx(ctx, m.Pool, tenant, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM knowledge_documents WHERE tenant_id = $1`, tenant).Scan(&c.docs); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM knowledge_document_versions WHERE tenant_id = $1`, tenant).Scan(&c.versions); err != nil {
			return err
		}
		if !legacy {
			return nil
		}
		return tx.QueryRow(ctx, `SELECT count(*) FROM knowledge_documents kd WHERE kd.tenant_id = $1 AND `+unmigratedPredicate, tenant).Scan(&c.unmigrated)
	})
	return c, err
}

func (m *Migrator) Migrate(ctx context.Context, dryRun bool) (Report, error) {
	r := Report{DryRun: dryRun}
	legacy, err := m.hasContentColumn(ctx)
	if err != nil {
		return r, err
	}
	r.LegacySchema = legacy
	tenants, err := m.tenants(ctx)
	if err != nil {
		return r, err
	}
	r.Tenants = len(tenants)
	for _, t := range tenants {
		c, err := m.count(ctx, t, legacy)
		if err != nil {
			return r, err
		}
		r.DocumentsBefore += c.docs
		r.VersionsBefore += c.versions
		r.UnmigratedBefore += c.unmigrated
		if !legacy || c.unmigrated == 0 {
			continue
		}
		items, err := m.candidates(ctx, t)
		if err != nil {
			return r, err
		}
		r.Candidates += len(items)
		if dryRun {
			continue
		}
		for _, item := range items {
			outcome, err := m.moveOne(ctx, t, item)
			switch {
			case err != nil:
				r.Failed++
				m.say("failed tenant=%s item=%s error=%v", t, item, err)
			case outcome == outcomeMoved:
				r.Moved++
			case outcome == outcomeSuperseded:
				r.Superseded++
			default:
				r.Skipped++
			}
		}
	}
	for _, t := range tenants {
		c, err := m.count(ctx, t, legacy)
		if err != nil {
			return r, err
		}
		r.DocumentsAfter += c.docs
		r.VersionsAfter += c.versions
		r.UnmigratedAfter += c.unmigrated
	}
	return r, nil
}

func (m *Migrator) candidates(ctx context.Context, tenant uuid.UUID) ([]uuid.UUID, error) {
	var out []uuid.UUID
	err := db.InTenantTx(ctx, m.Pool, tenant, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT kd.item_id FROM knowledge_documents kd WHERE kd.tenant_id = $1 AND `+
			unmigratedPredicate+` ORDER BY kd.item_id`, tenant)
		if err != nil {
			return err
		}
		out, err = pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
		return err
	})
	return out, err
}

type outcome int

const (
	outcomeSkipped outcome = iota
	outcomeMoved
	outcomeSuperseded
)

type legacyDoc struct {
	content          []byte
	mediaType        string
	sizeBytes        int64
	sha              []byte
	extractionStatus string
	reading          []byte
	updatedBy        uuid.UUID
	updatedAt        pgtype.Timestamptz
	pointer          *uuid.UUID
	documentText     string
}

const legacySelect = `SELECT kd.content, kd.media_type, kd.size_bytes, kd.sha256, kd.extraction_status, kd.reading,
	kd.updated_by, kd.updated_at, kd.current_version_id, k.document_text
	FROM knowledge_documents kd
	JOIN knowledge_items k ON k.tenant_id = kd.tenant_id AND k.id = kd.item_id
	WHERE kd.tenant_id = $1 AND kd.item_id = $2 AND ` + unmigratedPredicate

func scanLegacy(row pgx.Row) (legacyDoc, error) {
	var d legacyDoc
	err := row.Scan(&d.content, &d.mediaType, &d.sizeBytes, &d.sha, &d.extractionStatus, &d.reading,
		&d.updatedBy, &d.updatedAt, &d.pointer, &d.documentText)
	return d, err
}

var errChecksum = errors.New("stored sha256 does not match the stored content")

func (m *Migrator) moveOne(ctx context.Context, tenant, item uuid.UUID) (outcome, error) {
	var d legacyDoc
	err := db.InTenantTx(ctx, m.Pool, tenant, func(tx pgx.Tx) error {
		var err error
		d, err = scanLegacy(tx.QueryRow(ctx, legacySelect, tenant, item))
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return outcomeSkipped, nil
	}
	if err != nil {
		return outcomeSkipped, err
	}
	sum := sha256.Sum256(d.content)
	if !bytes.Equal(sum[:], d.sha) || int64(len(d.content)) != d.sizeBytes {
		return outcomeSkipped, errChecksum
	}
	versionID := uuid.NewV7()
	key := knowledge.ObjectKey(tenant, item, versionID)
	if err := m.Store.Put(ctx, key, bytes.NewReader(d.content), d.sizeBytes, d.mediaType); err != nil {
		return outcomeSkipped, err
	}
	drop := func() {
		dctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer cancel()
		_ = m.Store.Delete(dctx, key)
	}
	if err := VerifyObject(ctx, m.Store, key, d.sizeBytes, d.sha); err != nil {
		drop()
		return outcomeSkipped, err
	}
	result := outcomeMoved
	bodyDone := false
	err = db.InTenantTx(ctx, m.Pool, tenant, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM knowledge_items WHERE tenant_id = $1 AND id = $2 FOR UPDATE`, tenant, item); err != nil {
			return err
		}
		now, err := scanLegacy(tx.QueryRow(ctx, legacySelect+` FOR UPDATE OF kd`, tenant, item))
		if err != nil {
			return err
		}
		if !bytes.Equal(now.sha, d.sha) {
			return errConcurrentChange
		}
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_document_versions
			(tenant_id, id, item_id, number, object_key, media_type, size_bytes, sha256, extraction_status, reading,
			 document_text, created_by, created_at)
			VALUES ($1, $2, $3,
			        (SELECT coalesce(max(e.number), 0) + 1 FROM knowledge_document_versions e WHERE e.tenant_id = $1 AND e.item_id = $3),
			        $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
			tenant, versionID, item, key, d.mediaType, d.sizeBytes, d.sha, d.extractionStatus, d.reading,
			d.documentText, d.updatedBy, d.updatedAt); err != nil {
			return err
		}
		if now.pointer != nil {
			result = outcomeSuperseded
		} else if _, err := tx.Exec(ctx, `UPDATE knowledge_documents SET current_version_id = $3 WHERE tenant_id = $1 AND item_id = $2`,
			tenant, item, versionID); err != nil {
			return err
		}
		bodyDone = true
		return nil
	})
	if err != nil && !bodyDone {
		drop()
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return outcomeSkipped, nil
	}
	if err != nil {
		return outcomeSkipped, err
	}
	return result, nil
}

var errConcurrentChange = errors.New("document changed while it was being moved; run the command again")

func VerifyObject(ctx context.Context, store objectstore.Store, key string, size int64, want []byte) error {
	rc, err := store.Open(ctx, key, size)
	if err != nil {
		return err
	}
	defer rc.Close()
	h := sha256.New()
	n, err := io.Copy(h, rc)
	if err != nil {
		return err
	}
	if n != size || !bytes.Equal(h.Sum(nil), want) {
		return fmt.Errorf("object %s does not match the recorded sha256", key)
	}
	return nil
}

type VerifyReport struct {
	Tenants    int
	Documents  int64
	Versions   int
	Verified   int
	Mismatched int
	Missing    int
	NoPointer  int64
}

func (r VerifyReport) Print(w io.Writer) {
	if w == nil {
		return
	}
	_, _ = fmt.Fprintf(w, "tenants=%d documents=%d documents_without_current_version=%d versions=%d verified=%d mismatched=%d missing=%d\n",
		r.Tenants, r.Documents, r.NoPointer, r.Versions, r.Verified, r.Mismatched, r.Missing)
}

type versionRef struct {
	item, id uuid.UUID
	key      string
	size     int64
	sha      []byte
}

func (m *Migrator) Verify(ctx context.Context) (VerifyReport, error) {
	var r VerifyReport
	tenants, err := m.tenants(ctx)
	if err != nil {
		return r, err
	}
	r.Tenants = len(tenants)
	for _, t := range tenants {
		var refs []versionRef
		var docs, noPointer int64
		err := db.InTenantTx(ctx, m.Pool, t, func(tx pgx.Tx) error {
			if err := tx.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE current_version_id IS NULL)
				FROM knowledge_documents WHERE tenant_id = $1`, t).Scan(&docs, &noPointer); err != nil {
				return err
			}
			rows, err := tx.Query(ctx, `SELECT item_id, id, object_key, size_bytes, sha256 FROM knowledge_document_versions
				WHERE tenant_id = $1 ORDER BY item_id, number`, t)
			if err != nil {
				return err
			}
			refs, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (versionRef, error) {
				var v versionRef
				err := row.Scan(&v.item, &v.id, &v.key, &v.size, &v.sha)
				return v, err
			})
			return err
		})
		if err != nil {
			return r, err
		}
		r.Documents += docs
		r.NoPointer += noPointer
		for _, v := range refs {
			r.Versions++
			switch err := VerifyObject(ctx, m.Store, v.key, v.size, v.sha); {
			case err == nil:
				r.Verified++
			case errors.Is(err, objectstore.ErrNotFound):
				r.Missing++
				m.say("missing tenant=%s item=%s version=%s", t, v.item, v.id)
			default:
				r.Mismatched++
				m.say("mismatch tenant=%s item=%s version=%s error=%v", t, v.item, v.id, err)
			}
		}
	}
	return r, nil
}
