package server_test

import (
	"context"
	"encoding/json/v2"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/docx"
	dt "github.com/palemo/palemo/api/internal/docx/docxtest"
	"github.com/palemo/palemo/api/internal/knowledge"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/httpx"
)

func newImport(division uuid.UUID, cookie, name string, data []byte) *http.Request {
	return dsRaw(http.MethodPost, "/api/v1/knowledge/import?"+url.Values{"division_id": {division.String()}, "file_name": {name}}.Encode(),
		cookie, docx.MediaDocx, data)
}

type importedDetail struct {
	draftDetail
	Document *struct {
		VersionID     string          `json:"version_id"`
		VersionNumber int32           `json:"version_number"`
		Conversion    *conversionJSON `json:"conversion"`
	} `json:"document"`
}

func (w *documentWorld) nothingAdded(t *testing.T, what string) {
	t.Helper()
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_items`); n != 1 {
		t.Errorf("%s: %d items, want 1", what, n)
	}
	if keys := w.objectKeys(t, "tenants/"+w.tenant.String()+"/knowledge/"); len(keys) != 0 {
		t.Errorf("%s: objects %v", what, keys)
	}
}

func TestImportCreatesADocument(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	file := dt.WithPictures()
	r := newImport(w.div, w.cookie, "SOP Pengadaan.docx", file)
	key := r.Header.Get("Idempotency-Key")
	rw := do(w.h, r)
	made := decodeAs[importedDetail](t, rw, http.StatusCreated)
	item := "/api/v1/knowledge/" + made.ID
	if made.Title != "SOP Pengadaan" || made.Status != knowledge.StatusDraft || made.Kind != knowledge.DefaultKind || made.DivisionID != w.div.String() ||
		rw.Header().Get("Location") != item || rw.Header().Get("ETag") != `"`+itoa(made.Version)+`"` {
		t.Fatalf("created %+v %v", made, rw.Header())
	}
	if made.Document == nil || made.Document.VersionNumber != 1 || made.Document.Conversion == nil || len(made.Document.Conversion.Losses) == 0 {
		t.Fatalf("document %+v", made.Document)
	}
	original := do(w.h, req(http.MethodGet, originalOf(item, made.Document.VersionID), w.cookie, ""))
	if original.Code != http.StatusOK || original.Body.String() != string(file) {
		t.Fatalf("original = %d, %d bytes", original.Code, original.Body.Len())
	}
	mustStatus(t, do(w.h, req(http.MethodGet, item+"/document/content", w.cookie, "")), http.StatusOK)

	again := newImport(w.div, w.cookie, "SOP Pengadaan.docx", file)
	again.Header.Set("Idempotency-Key", key)
	if replay := decodeAs[importedDetail](t, do(w.h, again), http.StatusCreated); replay.ID != made.ID {
		t.Fatalf("replay made %s, want %s", replay.ID, made.ID)
	}
	other := newImport(w.div, w.cookie, "SOP Pengadaan.docx", dt.Minimal("other"))
	other.Header.Set("Idempotency-Key", key)
	if reused := do(w.h, other); reused.Code/100 != 4 {
		t.Fatalf("key reused for another file = %d %s", reused.Code, reused.Body)
	}
	if n := w.countRows(t, w.tenant, `SELECT count(*) FROM knowledge_items`); n != 2 {
		t.Fatalf("%d items, want 2", n)
	}
	for _, action := range []string{"knowledge_item.create", "knowledge_item.import_document"} {
		if n := w.countRows(t, w.tenant, `SELECT count(*) FROM audit_events WHERE entity_id = $1 AND action = $2 AND actor_id = $3`,
			uuid.MustParse(made.ID), action, w.author); n != 1 {
			t.Errorf("%s recorded %d times, want 1", action, n)
		}
	}

	peer := w.addUser(t, w.tenant, "peer@example.test", "")
	w.addMember(t, w.tenant, w.div, peer, "staff")
	mustStatus(t, do(w.h, req(http.MethodGet, item, w.login(t, peer), "")), http.StatusNotFound)
}

func TestImportTitles(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	w.db.Seed(t, w.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(t.Context(), `UPDATE users SET locale_follow_browser = true WHERE id = $1`, w.author)
		return err
	})
	for _, tc := range []struct{ name, locale, want string }{
		{"\x01.docx", "id", "Dokumen tanpa judul"},
		{".docx", "en", "Untitled document"},
		{strings.Repeat("a", 300) + ".docx", "id", strings.Repeat("a", knowledge.MaxTitle)},
	} {
		r := newImport(w.div, w.cookie, tc.name, dt.Minimal("x"))
		r.Header.Set("Accept-Language", tc.locale)
		if got := decodeAs[importedDetail](t, do(w.h, r), http.StatusCreated); got.Title != tc.want {
			t.Errorf("%q in %s = %q, want %q", tc.name, tc.locale, got.Title, tc.want)
		}
	}
}

func TestImportForEveryRole(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	f := w.fixture
	divB := f.seedDivision(t, f.tenant, "B")
	user := func(name, role string) (uuid.UUID, string) {
		id := f.addUser(t, f.tenant, name+"@example.test", role)
		return id, f.login(t, id)
	}
	_, manager := user("manager", "manager")
	supervisorID, supervisor := user("supervisor", "")
	f.seedSupervisor(t, f.tenant, w.div, supervisorID, f.admin)
	outsiderID, outsider := user("outsider", "")
	f.addMember(t, f.tenant, divB, outsiderID, "supervisor")
	_, nobody := user("nobody", "")
	other := f.db.SeedTenant(t, "Other")
	foreign := f.loginIn(t, other, f.addUser(t, other, "foreign@example.test", "admin"))
	create := func(division uuid.UUID, cookie string) *http.Request {
		return dsIdem(http.MethodPost, "/api/v1/knowledge", cookie, `{"division_id":"`+division.String()+`","kind":"note","status":"draft"}`)
	}
	for _, tc := range []struct {
		actor, cookie string
		division      uuid.UUID
		allowed       bool
	}{
		{"staff", w.cookie, w.div, true}, {"supervisor", supervisor, w.div, true}, {"manager", manager, w.div, true}, {"admin", f.cookie, w.div, true},
		{"staff in another division", w.cookie, divB, false}, {"supervisor of another division", outsider, w.div, false}, {"no division", nobody, w.div, false},
		{"other tenant", foreign, w.div, false}, {"signed out", "", w.div, false}, {"unknown division", f.cookie, uuid.NewV7(), false},
	} {
		got, want := do(w.h, newImport(tc.division, tc.cookie, "a.docx", dt.Minimal("a"))), do(w.h, create(tc.division, tc.cookie))
		if got.Code != want.Code || tc.allowed != (got.Code == http.StatusCreated) {
			t.Errorf("%s = %d %s, create gives %d", tc.actor, got.Code, got.Body, want.Code)
		}
	}
}

func TestRefusedImportLeavesNothing(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	for name, tc := range map[string]struct {
		data []byte
		code string
	}{
		"not a zip":     {[]byte("PK nonsense"), "document_invalid"},
		"cut":           {dt.Minimal("x")[:200], "document_invalid"},
		"no main part":  {dt.Zip(dt.ContentTypes(false), dt.RootRels()), knowledge.CodeNotConvertible},
		"too much text": {dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Document(strings.Repeat(" ", docx.MaxConversionXML))), knowledge.CodeNotConvertible},
	} {
		rw := do(w.h, newImport(w.div, w.cookie, name+".docx", tc.data))
		var p httpx.Problem
		if err := json.Unmarshal(rw.Body.Bytes(), &p); err != nil || rw.Code/100 != 4 || p.Code != tc.code {
			t.Errorf("%s = %d %s, want %s", name, rw.Code, rw.Body, tc.code)
		}
		w.nothingAdded(t, name)
	}
	noKey := newImport(w.div, w.cookie, "a.docx", dt.Minimal("a"))
	noKey.Header.Del("Idempotency-Key")
	mustStatus(t, do(w.h, noKey), http.StatusBadRequest)
	wrongType := newImport(w.div, w.cookie, "a.docx", dt.Minimal("a"))
	wrongType.Header.Set("Content-Type", "application/pdf")
	mustStatus(t, do(w.h, wrongType), http.StatusUnsupportedMediaType)
	w.nothingAdded(t, "refused request")
}

type cancellingPut struct {
	objectstore.Store
	puts, cancelAt int
	cancel         context.CancelFunc
}

func (c *cancellingPut) Put(ctx context.Context, key string, body io.Reader, size int64, ct string) error {
	err := c.Store.Put(ctx, key, body, size, ct)
	if c.puts++; c.puts == c.cancelAt {
		c.cancel()
	}
	return err
}

func TestInterruptedImportLeavesNothing(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	kept := w.store
	for at := 1; at <= 3; at++ {
		w.store = &failingPut{Store: kept, failAt: at}
		rw := do(w.documentHandler(t), newImport(w.div, w.cookie, "a.docx", dt.WithPictures()))
		if rw.Code != http.StatusInternalServerError {
			t.Errorf("store failing at %d = %d %s", at, rw.Code, rw.Body)
		}
		w.nothingAdded(t, "failing store")
	}
	for at := 1; at <= 3; at++ {
		ctx, cancel := context.WithCancel(t.Context())
		w.store = &cancellingPut{Store: kept, cancelAt: at, cancel: cancel}
		r := newImport(w.div, w.cookie, "a.docx", dt.WithPictures()).WithContext(ctx)
		if rw := do(w.documentHandler(t), r); rw.Code == http.StatusCreated {
			t.Errorf("cancelled after object %d = %d %s", at, rw.Code, rw.Body)
		}
		w.nothingAdded(t, "cancelled request")
	}
}

func TestImportLeavesOutTheRepeatedTitle(t *testing.T) {
	t.Parallel()
	w := newDocumentWorld(t)
	item, _ := w.create(t, w.h, "draft")
	file := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.DocumentRels(""), dt.Document(dt.Para(" sop  PENGADAAN ")+dt.Para("SOP Pengadaan berlaku mulai Januari")))
	check := func(what string, rw *httptest.ResponseRecorder, status int, dropped bool) {
		t.Helper()
		made := decodeAs[importedDetail](t, rw, status)
		if made.Document == nil || made.Document.Conversion == nil || len(made.Document.Conversion.Losses) != 0 {
			t.Fatalf("%s: document %+v", what, made.Document)
		}
		content := do(w.h, req(http.MethodGet, "/api/v1/knowledge/"+made.ID+"/document/content", w.cookie, ""))
		mustStatus(t, content, http.StatusOK)
		if !strings.Contains(content.Body.String(), "berlaku mulai Januari") || strings.Contains(content.Body.String(), "PENGADAAN") == dropped {
			t.Errorf("%s: %s", what, content.Body)
		}
	}
	check("new document", do(w.h, newImport(w.div, w.cookie, "SOP Pengadaan.docx", file)), http.StatusCreated, true)
	check("another file name", do(w.h, newImport(w.div, w.cookie, "Rancangan.docx", file)), http.StatusCreated, false)
	check("another title", do(w.h, putDoc(item+"/document", w.cookie, "1", docx.MediaDocx, file)), http.StatusOK, false)
	renamed := item + "/document?" + url.Values{"title": {"SOP Pengadaan"}}.Encode()
	check("title about to be set", do(w.h, putDoc(renamed, w.cookie, "2", docx.MediaDocx, file)), http.StatusOK, true)
	mustStatus(t, do(w.h, ifMatchReq(http.MethodPatch, item, w.cookie, "3", "", `{"title":"SOP Pengadaan"}`)), http.StatusOK)
	check("title of the document", do(w.h, putDoc(item+"/document", w.cookie, "4", docx.MediaDocx, file)), http.StatusOK, true)
}
