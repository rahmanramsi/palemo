package server_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/apicodec"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/objectstore/objectstoretest"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func (f *fixture) seedDocumentVersion(t *testing.T, tenant, item, author uuid.UUID, original []byte) uuid.UUID {
	t.Helper()
	vid := uuid.NewV7()
	key := knowledge.ObjectKey(tenant, item, vid)
	content := []byte(canvasText("foreign"))
	put := func(key string, data []byte) [32]byte {
		if err := f.store.Put(context.Background(), key, bytes.NewReader(data), int64(len(data)), "application/octet-stream"); err != nil {
			t.Fatal(err)
		}
		return sha256.Sum256(data)
	}
	sum, originalSum := put(key, content), put(knowledge.OriginalKey(tenant, item, vid), original)
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_document_versions (tenant_id, id, item_id, number, object_key,
			size_bytes, sha256, extraction_status, reading, created_by, comment_group_ids,
			original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses)
			VALUES ($1, $2, $3, 1, $4, $5, $6, 'ok', '{"blocks":[],"truncated":false}', $7, '{}', $2, $8, $9, $10, '[]')`,
			tenant, vid, item, key, len(content), sum[:], author, docx.MediaDocx, len(original), originalSum[:]); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO knowledge_documents (tenant_id, item_id, current_version_id, updated_by)
			VALUES ($1, $2, $3, $4)`, tenant, item, vid, author)
		return err
	})
	return vid
}

type versionItem struct {
	ID                 string          `json:"id"`
	Number             int32           `json:"number"`
	SizeBytes          int64           `json:"size_bytes"`
	Sha256             string          `json:"sha256"`
	IsCurrent          bool            `json:"is_current"`
	RestoredFromNumber *int32          `json:"restored_from_number"`
	Conversion         *conversionJSON `json:"conversion"`
	CreatedBy          struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"created_by"`
}

type versionPage struct {
	Items      []versionItem `json:"items"`
	NextCursor *string       `json:"next_cursor"`
	PrevCursor *string       `json:"prev_cursor"`
}

type docWithVersion struct {
	Version  int32 `json:"version"`
	Document struct {
		VersionID     string          `json:"version_id"`
		VersionNumber int32           `json:"version_number"`
		Sha256        string          `json:"sha256"`
		Conversion    *conversionJSON `json:"conversion"`
	} `json:"document"`
}

type versionDetail struct {
	Number  int32 `json:"number"`
	Reading struct {
		Blocks []struct {
			Image *struct {
				Src string `json:"src"`
			} `json:"image"`
		} `json:"blocks"`
	} `json:"reading"`
}

func decodeOK[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if w.Code != http.StatusOK {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func restoreReq(path, cookie, ifMatch, key string) *http.Request {
	r := req(http.MethodPost, path, cookie, "")
	if ifMatch != "" {
		r.Header.Set("If-Match", `"`+ifMatch+`"`)
	}
	if key != "" {
		r.Header.Set("Idempotency-Key", key)
	}
	return r
}

func (f *fixture) objectKeys(t *testing.T, prefix string) []string {
	t.Helper()
	list, err := f.store.List(context.Background(), prefix, "", 1000)
	if err != nil {
		t.Fatal(err)
	}
	keys := make([]string, 0, len(list))
	for _, o := range list {
		keys = append(keys, o.Key)
	}
	return keys
}

func TestKnowledgeDocumentVersions(t *testing.T) {
	t.Parallel()
	runVersionFlow(t, newFixture(t))
}

func TestKnowledgeDocumentVersionsOnSeaweedFS(t *testing.T) {
	t.Parallel()
	s, _ := objectstoretest.Integration(t)
	f := newFixture(t)
	s.SetOwner(f.owner)
	f.store = s
	t.Cleanup(func() {
		ctx := context.Background()
		list, err := s.List(ctx, "", "", 1000)
		if err != nil {
			t.Errorf("cleanup list: %v", err)
		}
		for _, o := range list {
			if err := s.Delete(ctx, o.Key); err != nil {
				t.Errorf("cleanup delete: %v", err)
			}
		}
	})
	runVersionFlow(t, f)
	ctx := context.Background()
	list, err := s.List(ctx, "", "", 1000)
	if err != nil || len(list) < 3 {
		t.Fatalf("objects after the flow: %d %v", len(list), err)
	}
	for _, o := range list {
		if owner, err := s.OwnerOf(ctx, o.Key); err != nil || owner != f.owner {
			t.Fatalf("owner of %s = %q %v", o.Key, owner, err)
		}
	}
}

func runVersionFlow(t *testing.T, f *fixture) {
	t.Helper()
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	reader := f.addUser(t, f.tenant, "reader@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "A Team", author)
	f.seedTeam(t, f.tenant, divB, "B Team", reader)
	ac, rc := f.login(t, author), f.login(t, reader)

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Handbook","shares":[{"type":"division","id":"`+divB.String()+`"}]}`), "ver-create"))
	item := w.Header().Get("Location")
	itemID := uuid.MustParse(item[len(item)-36:])
	doc, versions := item+"/document", item+"/document/versions"
	if p := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions, ac, ""))); len(p.Items) != 0 || p.NextCursor != nil {
		t.Fatalf("versions before any document: %+v", p)
	}

	v1, v2 := dt.WithPictures(), dt.Minimal("second edition")
	if w := do(h, putDoc(doc, ac, "1", docx.MediaDocx, v1)); w.Code != http.StatusOK {
		t.Fatalf("upload 1 = %d %s", w.Code, w.Body)
	}
	w = do(h, putDoc(doc, ac, "2", docx.MediaDocx, v2))
	detail := decodeOK[docWithVersion](t, w)
	if detail.Document.VersionNumber != 2 || detail.Document.Conversion == nil || detail.Document.Conversion.Original.Sha256 != sha(v2) || detail.Version != 3 {
		t.Fatalf("upload 2: %s", w.Body)
	}
	if keys := f.objectKeys(t, "tenants/"+f.tenant.String()+"/knowledge/"+itemID.String()+"/"); len(keys) != 5 {
		t.Fatalf("objects after two uploads: %v", keys)
	}

	page := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions, rc, "")))
	if len(page.Items) != 2 || page.Items[0].Number != 2 || !page.Items[0].IsCurrent || page.Items[1].Number != 1 ||
		page.Items[1].IsCurrent || page.Items[1].Conversion == nil || page.Items[1].Conversion.Original.Sha256 != sha(v1) || page.Items[1].Conversion.Original.SizeBytes != int64(len(v1)) ||
		page.Items[0].ID != detail.Document.VersionID || page.Items[1].CreatedBy.ID != author.String() || page.Items[1].RestoredFromNumber != nil {
		t.Fatalf("versions: %+v", page)
	}
	first, firstSum := page.Items[1].ID, page.Items[1].Sha256

	p1 := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions+"?limit=1", ac, "")))
	if len(p1.Items) != 1 || p1.Items[0].Number != 2 || p1.NextCursor == nil || p1.PrevCursor != nil {
		t.Fatalf("page 1: %+v", p1)
	}
	p2 := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions+"?limit=1&cursor="+*p1.NextCursor, ac, "")))
	if len(p2.Items) != 1 || p2.Items[0].Number != 1 || p2.NextCursor != nil || p2.PrevCursor == nil {
		t.Fatalf("page 2: %+v", p2)
	}
	back := decodeOK[versionPage](t, do(h, req(http.MethodGet, versions+"?limit=1&cursor="+*p2.PrevCursor, ac, "")))
	if len(back.Items) != 1 || back.Items[0].Number != 2 {
		t.Fatalf("page back: %+v", back)
	}
	problemOf(t, do(h, req(http.MethodGet, versions+"?cursor=garbage", ac, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)

	w = do(h, req(http.MethodGet, versions+"/"+first, rc, ""))
	vd := decodeOK[versionDetail](t, w)
	var src string
	for _, b := range vd.Reading.Blocks {
		if b.Image != nil {
			src = b.Image.Src
			break
		}
	}
	wantPrefix := "/api/v1/knowledge/" + itemID.String() + "/document/versions/" + first + "/media/"
	if vd.Number != 1 || !strings.HasPrefix(src, wantPrefix) || strings.Contains(src, "?") {
		t.Fatalf("version detail: %s", w.Body)
	}
	if w := do(h, req(http.MethodGet, src, rc, "")); w.Code != http.StatusOK || !strings.HasPrefix(w.Header().Get("Content-Type"), "image/") ||
		w.Header().Get("Cache-Control") != "private, max-age=86400" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("version media = %d %v", w.Code, w.Header())
	}
	problemOf(t, do(h, req(http.MethodGet, wantPrefix+"missing.png", rc, "")), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, req(http.MethodGet, versions+"/"+first+"/file", rc, ""))
	if w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "Before") || w.Header().Get("Content-Type") != docx.MediaDocx ||
		w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" ||
		!strings.Contains(w.Header().Get("Content-Disposition"), `filename="Handbook v1.docx"`) {
		t.Fatalf("version file = %d %v", w.Code, w.Header())
	}
	w = do(h, req(http.MethodGet, versions+"/"+first+"/original", rc, ""))
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), v1) || w.Header().Get("Content-Type") != docx.MediaDocx ||
		w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" ||
		!strings.Contains(w.Header().Get("Content-Disposition"), `attachment; filename="Handbook v1.docx"`) {
		t.Fatalf("version original = %d %v", w.Code, w.Header())
	}
	firstContent := do(h, req(http.MethodGet, versions+"/"+first+"/content", rc, "")).Body.String()

	restore := versions + "/" + first + "/restore"
	problemOf(t, do(h, restoreReq(restore, ac, "", "restore-key-1")), http.StatusPreconditionRequired, apicodec.CodePreconditionRequired)
	problemOf(t, do(h, restoreReq(restore, ac, "2", "restore-key-2")), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	problemOf(t, do(h, restoreReq(restore, rc, "3", "restore-key-3")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, restoreReq(versions+"/"+uuid.NewV7().String()+"/restore", ac, "3", "restore-key-4")), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, restoreReq(restore, ac, "3", "restore-key-5"))
	if w.Code != http.StatusOK || w.Header().Get("ETag") != `"4"` {
		t.Fatalf("restore = %d %v %s", w.Code, w.Header(), w.Body)
	}
	body := w.Body.String()
	replay := do(h, restoreReq(restore, ac, "3", "restore-key-5"))
	if replay.Code != http.StatusOK || replay.Body.String() != body || replay.Header().Get("ETag") != `"4"` {
		t.Fatalf("replay = %d %s", replay.Code, replay.Body)
	}
	if w := do(h, req(http.MethodGet, doc, rc, "")); w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "Before") || w.Header().Get("ETag") != `"4"` {
		t.Fatalf("download after restore = %d", w.Code)
	}
	restoredTo := decodeOK[contentJSON](t, do(h, req(http.MethodGet, doc+"/content", rc, "")))
	if !strings.Contains(firstContent, string(restoredTo.Content)) || *restoredTo.VersionNumber != 3 {
		t.Fatalf("content after restore: %s", restoredTo.Content)
	}
	page = decodeOK[versionPage](t, do(h, req(http.MethodGet, versions, ac, "")))
	if len(page.Items) != 3 || page.Items[0].Number != 3 || !page.Items[0].IsCurrent || page.Items[0].RestoredFromNumber == nil ||
		*page.Items[0].RestoredFromNumber != 1 || page.Items[0].Sha256 != firstSum || page.Items[0].ID == first {
		t.Fatalf("versions after restore: %+v", page)
	}
	if keys := f.objectKeys(t, "tenants/"+f.tenant.String()+"/knowledge/"+itemID.String()+"/"); len(keys) != 6 {
		t.Fatalf("objects after restore: %v", keys)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.restore_document_version'
		AND after->>'restored_from_number' = '1' AND after->>'version_number' = '3' AND NOT after ? 'content'`); n != 1 {
		t.Errorf("restore audit rows = %d, want 1", n)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+divA.String()+"&q=edition", ac, ""))); len(ids) != 0 {
		t.Errorf("search still finds the replaced text after restore: %v", ids)
	}

	w = do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Other"}`), "ver-other"))
	other := w.Header().Get("Location")
	picture := strings.TrimPrefix(src, wantPrefix)
	if w := do(h, putDoc(other+"/document", ac, "1", docx.MediaDocx, dt.Minimal("other"))); w.Code != http.StatusOK {
		t.Fatalf("other upload = %d", w.Code)
	}
	for _, p := range []string{"", "/file", "/original", "/content", "/media/" + picture} {
		problemOf(t, do(h, req(http.MethodGet, other+"/document/versions/"+first+p, ac, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, restoreReq(other+"/document/versions/"+first+"/restore", ac, "2", "restore-key-6")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, other+"/document/versions?limit=1&cursor="+*p1.NextCursor, ac, "")), http.StatusBadRequest, httpx.CodeInvalidCursor)

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE divisions SET archived_at = now() WHERE id = $1`, divA)
		return err
	})
	problemOf(t, do(h, restoreReq(restore, ac, "4", "restore-key-7")), http.StatusConflict, "division_archived")
	if keys := f.objectKeys(t, "tenants/"+f.tenant.String()+"/knowledge/"+itemID.String()+"/"); len(keys) != 6 {
		t.Fatalf("restore rejected by the archive guard left an object: %v", keys)
	}
}

func TestKnowledgeDocumentVersionsCrossTenant404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	id := uuid.NewV7()
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret')`, id, other, otherDiv, otherAdmin)
		return err
	})
	vid := f.seedDocumentVersion(t, other, id, otherAdmin, dt.Minimal("foreign"))
	base := "/api/v1/knowledge/" + id.String() + "/document/versions"
	for _, p := range []string{"", "/" + vid.String(), "/" + vid.String() + "/file", "/" + vid.String() + "/original", "/" + vid.String() + "/content", "/" + vid.String() + "/media/" + strings.Repeat("0", 32) + ".png"} {
		problemOf(t, do(h, req(http.MethodGet, base+p, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, restoreReq(base+"/"+vid.String()+"/restore", f.cookie, "1", "cross-tenant-restore")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, base+"/not-a-uuid", f.cookie, "")); w.Code != http.StatusBadRequest {
		t.Fatalf("malformed version id = %d", w.Code)
	}
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_document_versions WHERE item_id = $1`, id); n != 1 {
		t.Fatalf("foreign versions = %d", n)
	}
}

type putHook struct {
	objectstore.Store
	afterPut func()
}

func (p *putHook) Put(ctx context.Context, key string, body io.Reader, size int64, ct string) error {
	err := p.Store.Put(ctx, key, body, size, ct)
	if err == nil && p.afterPut != nil {
		p.afterPut()
	}
	return err
}

func TestKnowledgeDocumentUploadDeletesObjectWhenTransactionFails(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	div := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "A Team", author)
	c := f.login(t, author)
	hook := &putHook{Store: f.store}
	d := f.deps()
	d.ObjectStore = hook
	h := f.handler(t, handlers.New(d), server.Options{})
	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", c, `{"division_id":"`+div.String()+`","kind":"sop","title":"Race"}`), "race"))
	item := w.Header().Get("Location")
	itemID := uuid.MustParse(item[len(item)-36:])
	hook.afterPut = func() {
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), `UPDATE knowledge_items SET version = version + 1 WHERE id = $1`, itemID)
			return err
		})
	}
	problemOf(t, do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("lost race"))), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	if keys := f.objectKeys(t, "tenants/"+f.tenant.String()+"/knowledge/"+itemID.String()+"/"); len(keys) != 0 {
		t.Fatalf("orphan objects after a failed transaction: %v", keys)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM knowledge_document_versions WHERE item_id = $1`, itemID); n != 0 {
		t.Fatalf("versions after a failed transaction: %d", n)
	}
}

func TestKnowledgeDocumentOrphanCleanup(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	ctx := context.Background()
	div := f.seedDivision(t, f.tenant, "A")
	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", f.cookie, `{"division_id":"`+div.String()+`","kind":"sop","title":"Keep"}`), "orphan"))
	item := w.Header().Get("Location")
	itemID := uuid.MustParse(item[len(item)-36:])
	if w := do(h, putDoc(item+"/document", f.cookie, "1", docx.MediaDocx, dt.Minimal("kept"))); w.Code != http.StatusOK {
		t.Fatalf("upload = %d", w.Code)
	}
	put := func(key string) {
		if err := f.store.Put(ctx, key, strings.NewReader("x"), 1, docx.MediaDocx); err != nil {
			t.Fatal(err)
		}
	}
	orphan := knowledge.ObjectKey(f.tenant, itemID, uuid.NewV7())
	foreign := knowledge.ObjectKey(uuid.NewV7(), uuid.NewV7(), uuid.NewV7())
	odd := "tenants/not-a-key"
	put(orphan)
	orphanOriginal := knowledge.OriginalKey(f.tenant, itemID, uuid.NewV7())
	put(orphanOriginal)
	put(foreign)
	put(odd)
	otherDeployment := knowledge.ObjectKey(f.tenant, itemID, uuid.NewV7())
	unmarked := knowledge.ObjectKey(f.tenant, itemID, uuid.NewV7())
	for key, owner := range map[string]string{otherDeployment: "copy-of-this-database", unmarked: ""} {
		if err := f.fake.WithOwner(owner).Put(ctx, key, strings.NewReader("x"), 1, docx.MediaDocx); err != nil {
			t.Fatal(err)
		}
	}
	cleaner := knowledge.NewOrphanCleaner(knowledge.OrphanDeps{Pool: f.db.App, Store: f.store, Owner: f.owner})
	res, err := cleaner.Run(ctx, f.fake.Clock.Now())
	if err != nil || res.Deleted != 0 || res.Scanned != 8 {
		t.Fatalf("fresh objects: %+v %v", res, err)
	}
	f.fake.Clock.Advance(knowledge.OrphanMinAge + time.Minute)
	young := knowledge.ObjectKey(f.tenant, itemID, uuid.NewV7())
	put(young)
	ownerless := knowledge.NewOrphanCleaner(knowledge.OrphanDeps{Pool: f.db.App, Store: f.store})
	if res, err := ownerless.Run(ctx, f.fake.Clock.Now()); err != nil || res.Deleted != 0 || res.Foreign != 4 {
		t.Fatalf("cleaner without a deployment owner: %+v %v", res, err)
	}
	res, err = cleaner.Run(ctx, f.fake.Clock.Now())
	if err != nil || res.Deleted != 2 || res.Kept != 3 || res.Foreign != 2 {
		t.Fatalf("cleanup: %+v %v", res, err)
	}
	keys := strings.Join(f.objectKeys(t, ""), " ")
	if strings.Contains(keys, orphan) || strings.Contains(keys, orphanOriginal) || !strings.Contains(keys, foreign) || !strings.Contains(keys, odd) || !strings.Contains(keys, young) ||
		!strings.Contains(keys, otherDeployment) || !strings.Contains(keys, unmarked) {
		t.Fatalf("after cleanup: %s", keys)
	}
	if w := do(h, req(http.MethodGet, item+"/document", f.cookie, "")); w.Code != http.StatusOK {
		t.Fatalf("current document after cleanup = %d", w.Code)
	}

	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `DELETE FROM knowledge_items WHERE id = $1`, itemID)
		return err
	})
	f.fake.Clock.Advance(knowledge.OrphanMinAge + time.Minute)
	if res, err = cleaner.Run(ctx, f.fake.Clock.Now()); err != nil || res.Deleted != 3 {
		t.Fatalf("cleanup after a permanent delete: %+v %v", res, err)
	}
	if left := f.objectKeys(t, "tenants/"+f.tenant.String()+"/"); len(left) != 2 {
		t.Fatalf("objects of the permanently deleted item: %v", left)
	}
}
