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
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Owner decision 2026-12-13 #3 (knowledge = .docx edited in Wordcraft):
// document upload/download keep the knowledge read/write rules and tenant
// isolation, require If-Match, enforce 50 MiB (413), reject corrupt zips and
// DTD/entity XML (422) but accept large images and .docm (byte-identical
// download), and never audit the content.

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
	Version  int32  `json:"version"`
	Format   string `json:"format"`
	Document *struct {
		MediaType        string `json:"media_type"`
		SizeBytes        int64  `json:"size_bytes"`
		Sha256           string `json:"sha256"`
		ExtractionStatus string `json:"extraction_status"`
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
	LinkedTargets []any `json:"linked_targets"`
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

	// Create without body_markdown (optional now): markdown format, no document.
	w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", authorC,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Résumé: SOP \"x\"/y"}`), "docx-create"))
	d := decodeDetail(t, w)
	if d.Format != knowledge.FormatMarkdown || d.Document != nil || d.Reading != nil || d.LinkedTargets == nil {
		t.Fatalf("new item: %s", w.Body)
	}
	item := w.Header().Get("Location")
	doc := item + "/document"
	problemOf(t, do(h, req(http.MethodGet, doc, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)

	const ct = docx.MediaDocx
	file := dt.Minimal("wombatquokka procedure")
	// If-Match required (428) and checked (412); other media types 415.
	problemOf(t, do(h, putDoc(doc, authorC, "", ct, file)), http.StatusPreconditionRequired, apicodec.CodePreconditionRequired)
	problemOf(t, do(h, putDoc(doc, authorC, "9", ct, file)), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	for _, bad := range []string{"application/json", "text/plain", "multipart/form-data; boundary=x", ""} {
		problemOf(t, do(h, putDoc(doc, authorC, "1", bad, file)), http.StatusUnsupportedMediaType, httpx.CodeUnsupportedMedia)
	}
	// Not readable → 404 for both; readable-but-not-writable → 403 (below).
	problemOf(t, do(h, putDoc(doc, bC, "1", ct, file)), http.StatusNotFound, httpx.CodeNotFound)

	// Upload: version 2, docx, metadata, reading view, searchable.
	w = do(h, putDoc(doc, authorC, "1", ct, file))
	d = decodeDetail(t, w)
	if w.Header().Get("ETag") != `"2"` || d.Version != 2 || d.Format != knowledge.FormatDocx || d.Document == nil ||
		d.Document.Sha256 != sha(file) || d.Document.SizeBytes != int64(len(file)) || d.Document.MediaType != ct ||
		d.Document.ExtractionStatus != docx.StatusOK || d.Reading == nil || len(d.Reading.Blocks) != 1 ||
		d.Reading.Blocks[0].Inlines[0].Text != "wombatquokka procedure" {
		t.Fatalf("upload: %s %s", w.Header(), w.Body)
	}
	id := item[len(item)-36:]
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?q=wombatquokka", authorC, ""))); !slices.Contains(ids, id) {
		t.Errorf("search by document text: %v", ids)
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge", authorC, ""))); !slices.Contains(ids, id) {
		t.Errorf("list: %v", ids)
	}
	if !strings.Contains(do(h, req(http.MethodGet, "/api/v1/knowledge", authorC, "")).Body.String(), `"format":"docx"`) {
		t.Errorf("list item lacks format docx")
	}

	// Download: identical bytes and safe headers.
	w = do(h, req(http.MethodGet, doc, authorC, ""))
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), file) {
		t.Fatalf("download = %d (%d bytes)", w.Code, w.Body.Len())
	}
	hd := w.Header()
	cd := hd.Get("Content-Disposition")
	if hd.Get("Content-Type") != ct || hd.Get("X-Content-Type-Options") != "nosniff" || hd.Get("Cache-Control") != "no-store" ||
		hd.Get("ETag") != `"2"` || !strings.HasPrefix(cd, `attachment; filename="R_sum__ SOP _x__y.docx"; filename*=UTF-8''R%C3%A9sum%C3%A9_%20SOP%20_x__y.docx`) {
		t.Errorf("download headers: %v", hd)
	}

	// Division share: B reads (GET 200) but may not replace (403).
	if w := do(h, withIfMatch(http.MethodPatch, item, authorC, `{"shares":[{"type":"division","id":"`+divB.String()+`"}]}`, "2")); w.Code != http.StatusOK {
		t.Fatalf("share = %d %s", w.Code, w.Body)
	}
	if w := do(h, req(http.MethodGet, doc, bC, "")); w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), file) {
		t.Errorf("shared download = %d", w.Code)
	}
	problemOf(t, do(h, putDoc(doc, bC, "3", ct, file)), http.StatusForbidden, httpx.CodeForbidden)

	// Rejections keep the version: corrupt zip, DTD/external entity, empty body.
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

	// .docm sent as application/octet-stream: detected, stored as is, served as .docm.
	docm := dt.Docm("macro body")
	w = do(h, putDoc(doc, authorC, "3", "application/octet-stream", docm))
	if d = decodeDetail(t, w); d.Document.MediaType != docx.MediaDocm || d.Version != 4 {
		t.Fatalf("docm: %s", w.Body)
	}
	w = do(h, req(http.MethodGet, doc, authorC, ""))
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), docm) || w.Header().Get("Content-Type") != docx.MediaDocm ||
		!strings.Contains(w.Header().Get("Content-Disposition"), `.docm"`) {
		t.Errorf("docm download: %d %v", w.Code, w.Header())
	}

	// A legitimate .docx with a 20 MiB image (above the 4 KiB global test cap).
	big := dt.WithImage("photo report", 20<<20)
	w = do(h, putDoc(doc, authorC, "4", ct, big))
	if d = decodeDetail(t, w); d.Document.SizeBytes != int64(len(big)) || d.Document.ExtractionStatus != docx.StatusOK {
		t.Fatalf("big image: %s", w.Body)
	}

	// > 50 MiB → 413, with a declared length and when streamed (unknown length).
	huge := make([]byte, docx.MaxDocumentBytes+1)
	problemOf(t, do(h, putDoc(doc, authorC, "5", ct, huge)), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	r := putDoc(doc, authorC, "5", ct, nil)
	r.Body, r.ContentLength = io.NopCloser(io.MultiReader(bytes.NewReader(huge), strings.NewReader("x"))), -1
	problemOf(t, do(h, r), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	if v := decodeDetail(t, do(h, req(http.MethodGet, item, authorC, ""))).Version; v != 5 {
		t.Errorf("version after rejected uploads = %d, want 5", v)
	}

	// Audit: one event per stored upload, digest only — never the content.
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM audit_events WHERE action = 'knowledge_item.put_document'
		AND after ? 'sha256' AND after ? 'size_bytes' AND NOT after ? 'content'`); n != 3 {
		t.Errorf("put_document audit rows = %d, want 3", n)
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
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown, content_format, document_text)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret', '', 'docx', 'platypus secret')`, id, other, otherDiv, otherAdmin); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO knowledge_documents (tenant_id, item_id, media_type, content, size_bytes, sha256, extraction_status, updated_by)
			VALUES ($1, $2, $3, $4, $5, $6, 'ok', $7)`, other, id, docx.MediaDocx, secret, len(secret), sum[:], otherAdmin)
		return err
	})
	doc := "/api/v1/knowledge/" + id.String() + "/document"
	// The caller is an admin of its own tenant (reads every item there).
	problemOf(t, do(h, req(http.MethodGet, doc, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
	problemOf(t, do(h, putDoc(doc, f.cookie, "1", docx.MediaDocx, dt.Minimal("pwned"))), http.StatusNotFound, httpx.CodeNotFound)
	if n := f.countRows(t, other, `SELECT count(*) FROM knowledge_documents WHERE tenant_id = $1 AND item_id = $2 AND sha256 = $3`, other, id, sum[:]); n != 1 {
		t.Errorf("other tenant's document changed")
	}
	if ids := listIDs(t, do(h, req(http.MethodGet, "/api/v1/knowledge?q=platypus", f.cookie, ""))); len(ids) != 0 {
		t.Errorf("search finds a foreign document: %v", ids)
	}
}

// Downloads are streamed from the database in chunks and keep the
// connection alive while a slow client reads (review PERF-1/PERF-2): with a
// 1 s server WriteTimeout, a 12 MiB document read over ~2.5 s still arrives
// complete. Replacing the document mid-download aborts the transfer (short
// body) instead of mixing two versions.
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
	if w := do(h, putDoc(doc, c, "1", docx.MediaDocx, big)); w.Code != http.StatusOK {
		t.Fatalf("upload = %d %s", w.Code, w.Body)
	}

	srv := httptest.NewUnstartedServer(h)
	srv.Config.WriteTimeout = time.Second
	srv.Start()
	t.Cleanup(srv.Close)
	get := func() io.Reader {
		r, err := http.NewRequest(http.MethodGet, srv.URL+doc, nil)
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

	// Replaced while downloading: the stream stops short of Content-Length.
	body := get()
	if _, err := slowRead(body, 1<<20); err != nil {
		t.Fatal(err)
	}
	if w := do(h, putDoc(doc, c, "2", docx.MediaDocx, dt.Minimal("replacement"))); w.Code != http.StatusOK {
		t.Fatalf("replace = %d %s", w.Code, w.Body)
	}
	rest, err := io.ReadAll(body)
	if err == nil || 1<<20+len(rest) >= len(big) {
		t.Fatalf("download across a replacement: err=%v, %d bytes", err, 1<<20+len(rest))
	}
}
