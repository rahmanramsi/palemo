package server_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/apicodec"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func putDoc(path, cookie, version, contentType string, body []byte) *http.Request {
	r := httptest.NewRequest(http.MethodPut, path, bytes.NewReader(body))
	r.Header.Set("Content-Type", contentType)
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	if version != "" {
		r.Header.Set("If-Match", `"`+version+`"`)
	}
	return r
}

type docDetail struct {
	Version  int32 `json:"version"`
	Document *struct {
		VersionID        string          `json:"version_id"`
		Conversion       *conversionJSON `json:"conversion"`
		Sha256           string          `json:"sha256"`
		ExtractionStatus string          `json:"extraction_status"`
	} `json:"document"`
	Reading *struct {
		Blocks []struct {
			Type    string `json:"type"`
			Inlines []struct {
				Text string `json:"text"`
			} `json:"inlines"`
		} `json:"blocks"`
		Truncated bool `json:"truncated"`
	} `json:"reading"`
}

func decodeDetail(t *testing.T, w *httptest.ResponseRecorder) docDetail {
	t.Helper()
	if w.Code != http.StatusOK && w.Code != http.StatusCreated {
		t.Fatalf("status %d: %s", w.Code, w.Body)
	}
	var d docDetail
	if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
		t.Fatal(err)
	}
	return d
}

func sha(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func TestOwnerDocxDocument(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	divA, divB := f.seedDivision(t, f.tenant, "A"), f.seedDivision(t, f.tenant, "B")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	staffB := f.addUser(t, f.tenant, "b@example.test", "staff")
	f.seedTeam(t, f.tenant, divA, "A Team", author)
	f.seedTeam(t, f.tenant, divB, "B Team", staffB)
	authorC, bC := f.login(t, author), f.login(t, staffB)

	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", authorC,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Résumé: SOP \"x\"/y"}`), "docx-create"))
	d := decodeDetail(t, w)
	if d.Document != nil || d.Reading != nil {
		t.Fatalf("new item: %s", w.Body)
	}
	item := w.Header().Get("Location")
	doc := item + "/document"
	problemOf(t, do(h, req(http.MethodGet, doc, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)

	const ct = docx.MediaDocx
	file := dt.Minimal("wombatquokka procedure")
	problemOf(t, do(h, putDoc(doc, authorC, "", ct, file)), http.StatusPreconditionRequired, apicodec.CodePreconditionRequired)
	problemOf(t, do(h, putDoc(doc, authorC, "9", ct, file)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	for _, bad := range []string{"application/json", "text/plain", "multipart/form-data; boundary=x", ""} {
		problemOf(t, do(h, putDoc(doc, authorC, "1", bad, file)), http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMedia)
	}
	problemOf(t, do(h, putDoc(doc, bC, "1", ct, file)), http.StatusNotFound, httpx.CodeNotFound)

	w = do(h, putDoc(doc, authorC, "1", ct, file))
	d = decodeDetail(t, w)
	if w.Header().Get("ETag") != `"2"` || d.Version != 2 || d.Document == nil || d.Document.Conversion == nil ||
		d.Document.Conversion.Original.Sha256 != sha(file) || d.Document.Conversion.Original.SizeBytes != int64(len(file)) || d.Document.Conversion.Original.MediaType != ct ||
		d.Document.Sha256 == sha(file) || d.Document.ExtractionStatus != canvasdoc.StatusOK || d.Reading == nil || len(d.Reading.Blocks) != 1 ||
		d.Reading.Blocks[0].Inlines[0].Text != "wombatquokka procedure" {
		t.Fatalf("upload: %s %s", w.Header(), w.Body)
	}
	id := item[len(item)-36:]
	original := originalOf(item, d.Document.VersionID)
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+divA.String()+"&q=wombatquokka", authorC, ""))); !slices.Contains(ids, id) {
		t.Errorf("search by document text: %v", ids)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+divA.String(), authorC, ""))); !slices.Contains(ids, id) {
		t.Errorf("list: %v", ids)
	}
	w = do(h, req(http.MethodGet, doc, authorC, ""))
	if w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "wombatquokka procedure") {
		t.Fatalf("download = %d (%d bytes)", w.Code, w.Body.Len())
	}
	hd := w.Header()
	cd := hd.Get("Content-Disposition")
	if hd.Get("Content-Type") != ct || hd.Get("X-Content-Type-Options") != "nosniff" || hd.Get("Cache-Control") != "no-store" ||
		hd.Get("ETag") != `"2"` || !strings.HasPrefix(cd, `attachment; filename="R_sum__ SOP _x__y.docx"; filename*=UTF-8''R%C3%A9sum%C3%A9_%20SOP%20_x__y.docx`) {
		t.Errorf("download headers: %v", hd)
	}
	w = do(h, req(http.MethodGet, original, authorC, ""))
	hd = w.Header()
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), file) || hd.Get("Content-Type") != ct || hd.Get("X-Content-Type-Options") != "nosniff" ||
		hd.Get("Cache-Control") != "no-store" || hd.Get("Content-Length") != itoa(int32(len(file))) || !strings.HasPrefix(hd.Get("Content-Disposition"), "attachment; ") {
		t.Errorf("original = %d (%d bytes) %v", w.Code, w.Body.Len(), hd)
	}
	problemOf(t, do(h, req(http.MethodGet, original, bC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, original, "", "")); w.Code != http.StatusUnauthorized {
		t.Errorf("anonymous original = %d", w.Code)
	}

	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"division","id":"`+divB.String()+`"}]}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("share = %d %s", w.Code, w.Body)
	}
	if w := do(h, req(http.MethodGet, doc, bC, "")); w.Code != http.StatusOK || !strings.Contains(wordFileText(t, w.Body.Bytes()), "wombatquokka") {
		t.Errorf("shared download = %d", w.Code)
	}
	if w := do(h, req(http.MethodGet, original, bC, "")); w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), file) {
		t.Errorf("shared original = %d", w.Code)
	}
	problemOf(t, do(h, putDoc(doc, bC, "3", ct, file)), http.StatusNotFound, httpx.CodeNotFound)

	xxe := dt.Zip(dt.ContentTypes(false), dt.RootRels(), dt.Part{Name: "word/document.xml", Data: []byte(
		`<?xml version="1.0"?><!DOCTYPE d [<!ENTITY e SYSTEM "file:///etc/passwd">]><w:document><w:body>&e;</w:body></w:document>`)})
	for name, tc := range map[string]struct {
		body []byte
		code string
	}{
		"corrupt": {append([]byte("PK\x03\x04garbage"), file[:len(file)/2]...), knowledge.CodeDocumentInvalid},
		"text":    {[]byte("just text"), knowledge.CodeDocumentInvalid},
		"empty":   {nil, knowledge.CodeDocumentInvalid},
		"xxe":     {xxe, knowledge.CodeDocumentUnsafe},
	} {
		t.Run(name, func(t *testing.T) {
			problemOf(t, do(h, putDoc(doc, authorC, "3", ct, tc.body)), http.StatusUnprocessableEntity, tc.code)
		})
	}

	docm := dt.Docm("macro body")
	w = do(h, putDoc(doc, authorC, "3", "application/octet-stream", docm))
	if d = decodeDetail(t, w); d.Document.Conversion.Original.MediaType != docx.MediaDocm || d.Version != 4 {
		t.Fatalf("docm: %s", w.Body)
	}
	w = do(h, req(http.MethodGet, originalOf(item, d.Document.VersionID), authorC, ""))
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), docm) || w.Header().Get("Content-Type") != docx.MediaDocm ||
		!strings.Contains(w.Header().Get("Content-Disposition"), `.docm"`) {
		t.Errorf("docm original: %d %v", w.Code, w.Header())
	}
	w = do(h, req(http.MethodGet, doc, authorC, ""))
	if w.Code != http.StatusOK || bytes.Contains(w.Body.Bytes(), []byte("vbaProject")) || w.Header().Get("Content-Type") != docx.MediaDocx ||
		!strings.Contains(w.Header().Get("Content-Disposition"), `.docx"`) {
		t.Errorf("download of a macro file: %d %v", w.Code, w.Header())
	}

	big := dt.WithImage("photo report", 20<<20)
	w = do(h, putDoc(doc, authorC, "4", ct, big))
	if d = decodeDetail(t, w); d.Document.Conversion.Original.SizeBytes != int64(len(big)) || d.Document.ExtractionStatus != canvasdoc.StatusOK {
		t.Fatalf("big image: %s", w.Body)
	}

	huge := make([]byte, docx.MaxDocumentBytes+1)
	problemOf(t, do(h, putDoc(doc, authorC, "5", ct, huge)), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	r := putDoc(doc, authorC, "5", ct, nil)
	r.Body, r.ContentLength = io.NopCloser(io.MultiReader(bytes.NewReader(huge), strings.NewReader("x"))), -1
	problemOf(t, do(h, r), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	if v := decodeDetail(t, do(h, req(http.MethodGet, item, authorC, ""))).Version; v != 5 {
		t.Errorf("version after rejected uploads = %d, want 5", v)
	}

	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.import_document'
		AND after ? 'sha256' AND after ? 'original_sha256' AND after ? 'original_size_bytes' AND NOT after ? 'content'`); n != 3 {
		t.Errorf("import_document audit rows = %d, want 3", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE coalesce(before::text, '') || coalesce(after::text, '') ILIKE '%wombatquokka%'`); n != 0 {
		t.Errorf("audit stores document text (%d rows)", n)
	}
}

func TestOwnerDocxCrossTenant404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	id := uuid.NewV7()
	secret := dt.Minimal("platypus secret")
	sum := sha256.Sum256(secret)
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, document_text)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret', 'platypus secret')`, id, other, otherDiv, otherAdmin)
		return err
	})
	vid := f.seedDocumentVersion(t, other, id, otherAdmin, secret)
	doc := "/api/v1/knowledge/" + id.String() + "/document"
	problemOf(t, do(h, req(http.MethodGet, doc, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, req(http.MethodGet, doc+"/versions/"+vid.String()+"/original", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, putDoc(doc, f.cookie, "1", docx.MediaDocx, dt.Minimal("pwned"))), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_documents kd JOIN knowledge_document_versions v
		ON v.tenant_id = kd.tenant_id AND v.id = kd.current_version_id WHERE kd.tenant_id = $1 AND kd.item_id = $2 AND v.original_sha256 = $3`, other, id, sum[:]); n != 1 {
		t.Errorf("other tenant's document changed")
	}
	ownDiv := f.seedDivision(t, f.tenant, "Own")
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+ownDiv.String()+"&q=platypus", f.cookie, ""))); len(ids) != 0 {
		t.Errorf("search finds a foreign document: %v", ids)
	}
	if w := do(h, req(http.MethodGet, "/api/v1/knowledge?division_id="+otherDiv.String()+"&q=platypus", f.cookie, "")); w.Code != http.StatusNotFound {
		if ids := listIDs(t, w); len(ids) != 0 {
			t.Errorf("foreign division id lists a foreign document: %v", ids)
		}
	}
}

func TestOwnerDocxStreamedDownload(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "A Team", author)
	c := f.login(t, author)
	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", c,
		`{"division_id":"`+div.String()+`","kind":"sop","title":"Big"}`), "docx-stream"))
	doc := w.Header().Get("Location") + "/document"
	big := dt.WithImage("streamed", 12<<20)
	uploaded := decodeDetail(t, do(h, putDoc(doc, c, "1", docx.MediaDocx, big)))
	original := originalOf(w.Header().Get("Location"), uploaded.Document.VersionID)

	srv := httptest.NewUnstartedServer(h)
	srv.Config.WriteTimeout = time.Second
	srv.Start()
	t.Cleanup(srv.Close)
	get := func() io.Reader {
		r, err := http.NewRequest(http.MethodGet, srv.URL+original, nil)
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Cookie", c)
		res, err := srv.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { res.Body.Close() })
		if res.StatusCode != http.StatusOK || res.ContentLength != int64(len(big)) {
			t.Fatalf("download = %d, length %d", res.StatusCode, res.ContentLength)
		}
		return res.Body
	}
	slowRead := func(r io.Reader, limit int) ([]byte, error) {
		var out bytes.Buffer
		buf := make([]byte, 256<<10)
		for out.Len() < limit {
			n, err := io.ReadFull(r, buf[:min(len(buf), limit-out.Len())])
			out.Write(buf[:n])
			if err != nil {
				return out.Bytes(), err
			}
			time.Sleep(50 * time.Millisecond)
		}
		return out.Bytes(), nil
	}

	start := time.Now()
	got, err := slowRead(get(), len(big)+1)
	if !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("slow read: %v", err)
	}
	if !bytes.Equal(got, big) || time.Since(start) < 1500*time.Millisecond {
		t.Fatalf("slow download: %d of %d bytes in %s", len(got), len(big), time.Since(start))
	}

	body := get()
	if _, err := slowRead(body, 1<<20); err != nil {
		t.Fatal(err)
	}
	if w := do(h, putDoc(doc, c, "2", docx.MediaDocx, dt.Minimal("replacement"))); w.Code != http.StatusOK {
		t.Fatalf("replace = %d %s", w.Code, w.Body)
	}
	rest, err := io.ReadAll(body)
	if err != nil || 1<<20+len(rest) != len(big) || !bytes.Equal(rest, big[1<<20:]) {
		t.Fatalf("download across a replacement must finish the version it started: err=%v, %d bytes", err, 1<<20+len(rest))
	}
}
