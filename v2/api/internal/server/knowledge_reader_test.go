package server_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func TestKnowledgeReaderCannotWriteTheDocument(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	divA := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	reader := f.addUser(t, f.tenant, "reader@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "A Team", author, reader)
	ac, rc := f.login(t, author), f.login(t, reader)

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", ac, `{"division_id":"`+divA.String()+`","status":"draft","kind":"sop"}`), "reader-draft"))
	draft := decodeAs[draftDetail](t, w, http.StatusCreated)
	item := w.Header().Get("Location")
	original := canvasText("reader guard original")
	w = do(h, autosaveContent(item, ac, "1", original))
	version := itoa(decodeAs[draftDetail](t, w, http.StatusOK).Version)

	problemOf(t, do(h, ifMatchReq(http.MethodPatch, item, rc, version, "", `{"status":"published"}`)), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, autosaveContent(item, rc, version, canvasText("x"))), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, ifMatchReq(http.MethodPatch, item, ac, version, "", `{"status":"published"}`))
	published := decodeAs[draftDetail](t, w, http.StatusOK)
	version = itoa(published.Version)
	if w := do(h, req(http.MethodGet, item, rc, "")); w.Code != http.StatusOK {
		t.Fatalf("reader GET published = %d", w.Code)
	}

	tampered := canvasText("reader guard tampered")
	problemOf(t, do(h, autosaveContent(item, rc, version, tampered)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, putContent(item, rc, version, tampered)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, putDoc(item+"/document", rc, version, docx.MediaDocx, dt.Minimal("reader guard tampered"))), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, ifMatchReq(http.MethodPost, item+"/document/versions", rc, version, "reader-named", `{"name":"Mine"}`)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, ifMatchReq(http.MethodPatch, item, rc, version, "", `{"title":"Reader title"}`)), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, ifMatchReq(http.MethodPatch, item, rc, version, "", `{"status":"published"}`)), http.StatusForbidden, httpx.CodeForbidden)

	problemOf(t, do(h, ifMatchReq(http.MethodPost, item+"/close", rc, "", "reader-close", "")), http.StatusForbidden, httpx.CodeForbidden)

	after := decodeAs[draftDetail](t, do(h, req(http.MethodGet, item, ac, "")), http.StatusOK)
	if after.Version != published.Version || after.Title != draft.Title {
		t.Fatalf("reader requests changed the item: version %d → %d, title %q", published.Version, after.Version, after.Title)
	}
	if c := decodeAs[contentJSON](t, do(h, req(http.MethodGet, item+"/document/content", rc, "")), http.StatusOK); string(c.Content) != original {
		t.Fatalf("reader sees a changed document: %s", c.Content)
	}
	if w := do(h, req(http.MethodGet, item+"/document", rc, "")); w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "reader guard original") {
		t.Fatalf("reader download = %d", w.Code)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE actor_id = $1 AND entity_type = 'knowledge_item'`, reader); n != 0 {
		t.Fatalf("reader audit rows = %d, want 0", n)
	}
}
