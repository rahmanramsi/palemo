package server_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// api-gaps-3 items 7 and 8: display_version after create + first upload,
// and the reading-view pictures served by getKnowledgeDocumentMedia (same
// read rule as getKnowledge, tenant isolation, only referenced PNG/JPEG/
// GIF/WebP pictures, strict names, safe headers).

type gapsDetail struct {
	Version        int32 `json:"version"`
	DisplayVersion int32 `json:"display_version"`
	Reading        *struct {
		Blocks []struct {
			Type    string     `json:"type"`
			Inlines []struct{} `json:"inlines"`
			Image   *struct {
				Name   string  `json:"name"`
				Src    string  `json:"src"`
				Alt    *string `json:"alt"`
				Width  *int32  `json:"width"`
				Height *int32  `json:"height"`
			} `json:"image"`
		} `json:"blocks"`
	} `json:"reading"`
}

func gapsDecode(t *testing.T, body []byte) gapsDetail {
	t.Helper()
	var d gapsDetail
	if err := json.Unmarshal(body, &d); err != nil {
		t.Fatalf("decode: %v %s", err, body)
	}
	return d
}

func TestGaps3KnowledgeDisplayVersion(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	div := f.seedDivision(t, f.tenant, "A")
	author := f.addUser(t, f.tenant, "author@example.test", "staff")
	f.seedTeam(t, f.tenant, div, "A Team", author)
	c := f.login(t, author)
	create := func(key string) string {
		w := do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", c,
			`{"division_id":"`+div.String()+`","kind":"sop","title":"T `+key+`"}`), key))
		if d := gapsDecode(t, w.Body.Bytes()); w.Code != http.StatusCreated || d.Version != 1 || d.DisplayVersion != 1 {
			t.Fatalf("create: %d %s", w.Code, w.Body)
		}
		return w.Header().Get("Location")
	}
	check := func(name, item string, body []byte, code, etag string, version, display int32) {
		t.Helper()
		d := gapsDecode(t, body)
		if code != etag || d.Version != version || d.DisplayVersion != display {
			t.Fatalf("%s: ETag %s version %d display %d, want %s/%d/%d", name, code, d.Version, d.DisplayVersion, etag, version, display)
		}
		g := do(h, req(http.MethodGet, item, c, ""))
		if gd := gapsDecode(t, g.Body.Bytes()); g.Header().Get("ETag") != etag || gd.DisplayVersion != display {
			t.Fatalf("%s: GET ETag %s display %d", name, g.Header().Get("ETag"), gd.DisplayVersion)
		}
	}

	// Create + first document: ETag "2" (If-Match keeps working), display 1.
	item := create("dv-1")
	w := do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("one")))
	check("first upload", item, w.Body.Bytes(), w.Header().Get("ETag"), `"2"`, 2, 1)
	// A stale If-Match "1" cannot overwrite the first document.
	problemOf(t, do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("racer"))), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	// Later changes keep the offset: display = version − 1.
	w = do(h, putDoc(item+"/document", c, "2", docx.MediaDocx, dt.Minimal("two")))
	check("second upload", item, w.Body.Bytes(), w.Header().Get("ETag"), `"3"`, 3, 2)
	w = do(h, withIfMatch(http.MethodPatch, item, c, `{"title":"Renamed"}`, "3"))
	check("patch", item, w.Body.Bytes(), w.Header().Get("ETag"), `"4"`, 4, 3)

	// Edited before the first upload: no offset (display = version).
	item2 := create("dv-2")
	w = do(h, withIfMatch(http.MethodPatch, item2, c, `{"title":"Edited"}`, "1"))
	check("patch first", item2, w.Body.Bytes(), w.Header().Get("ETag"), `"2"`, 2, 2)
	w = do(h, putDoc(item2+"/document", c, "2", docx.MediaDocx, dt.Minimal("x")))
	check("upload after edit", item2, w.Body.Bytes(), w.Header().Get("ETag"), `"3"`, 3, 3)
}

func TestGaps3KnowledgeMedia(t *testing.T) {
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
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Pictures"}`), "media-create"))
	item := w.Header().Get("Location")
	pkg := dt.WithPictures()
	w = do(h, putDoc(item+"/document", authorC, "1", docx.MediaDocx, pkg))
	d := gapsDecode(t, w.Body.Bytes())
	if w.Code != http.StatusOK || d.Reading == nil {
		t.Fatalf("upload: %d %s", w.Code, w.Body)
	}
	// Exactly one picture (PNG in a paragraph); SVG/EMF/external/table/missing skipped.
	var src string
	for _, b := range d.Reading.Blocks {
		if b.Image != nil {
			// Picture block = paragraph with empty inlines (no `image` enum value).
			if src != "" || b.Type != "paragraph" || len(b.Inlines) != 0 {
				t.Fatalf("image blocks: %s", w.Body)
			}
			im := b.Image
			sum := sha256.Sum256(pkg)
			want := item + "/document/media/image1.png?v=" + strings.ToLower(hexs(sum[:])[:16])
			if im.Name != "image1.png" || im.Src != want || im.Alt == nil || *im.Alt != "Chart" ||
				im.Width == nil || *im.Width != 1 || im.Height == nil || *im.Height != 2 {
				t.Fatalf("image: %+v (want src %s)", *im, want)
			}
			src = im.Src
		} else if b.Type == docx.BlockImage {
			t.Fatalf("internal image type leaked: %s", w.Body)
		}
	}
	if src == "" || !strings.Contains(w.Body.String(), `"image":null`) {
		t.Fatalf("no image block / null image: %s", w.Body)
	}

	// Served: exact bytes, sniffed type, nosniff, inline, private cache.
	w = do(h, req(http.MethodGet, src, authorC, ""))
	hd := w.Header()
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), dt.PNG) || hd.Get("Content-Type") != "image/png" ||
		hd.Get("X-Content-Type-Options") != "nosniff" || hd.Get("Content-Disposition") != "inline" ||
		hd.Get("Cache-Control") != "private, max-age=86400" || hd.Get("X-Request-Id") == "" {
		t.Fatalf("media: %d %v", w.Code, hd)
	}

	base, v, _ := strings.Cut(src, "?")
	dir := base[:strings.LastIndex(base, "/")+1]
	// 404: not referenced / unsupported format / bad names / wrong version.
	for _, p := range []string{
		dir + "image2.svg?" + v, dir + "image3.png?" + v, dir + "image4.png?" + v, dir + "image5.png?" + v,
		dir + "document.xml?" + v, dir + "..%2Fdocument.xml?" + v, dir + "%2E%2E?" + v, dir + ".hidden?" + v,
		dir + "image1.png?v=0000000000000000",
	} {
		problemOf(t, do(h, req(http.MethodGet, p, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	// 400: missing or malformed v.
	for _, p := range []string{base, base + "?v=ABC", base + "?v=0123456789abcdeg"} {
		if w := do(h, req(http.MethodGet, p, authorC, "")); w.Code != http.StatusBadRequest {
			t.Errorf("%s = %d, want 400", p, w.Code)
		}
	}
	// Unreadable item (other division, not shared) → 404; unauthenticated → 401.
	problemOf(t, do(h, req(http.MethodGet, src, bC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, src, "", "")); w.Code != http.StatusUnauthorized {
		t.Errorf("anonymous = %d", w.Code)
	}
	// Replaced document: the old URL is 404 (v pinned to the digest).
	do(h, putDoc(item+"/document", authorC, "2", docx.MediaDocx, dt.Minimal("no pictures")))
	problemOf(t, do(h, req(http.MethodGet, src, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)
	// Deleted item → 404.
	w = do(h, knowIdem(req(http.MethodPost, "/api/v1/knowledge", authorC,
		`{"division_id":"`+divA.String()+`","kind":"sop","title":"Del"}`), "media-del"))
	item2 := w.Header().Get("Location")
	if w := do(h, putDoc(item2+"/document", authorC, "1", docx.MediaDocx, pkg)); w.Code != http.StatusOK {
		t.Fatalf("second upload = %d", w.Code)
	}
	src2 := strings.Replace(src, item, item2, 1)
	if w := do(h, req(http.MethodGet, src2, authorC, "")); w.Code != http.StatusOK {
		t.Fatalf("second item media = %d", w.Code)
	}
	if w := do(h, withIfMatch(http.MethodDelete, item2, authorC, "", "2")); w.Code != http.StatusNoContent {
		t.Fatalf("delete = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, src2, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func TestGaps3KnowledgeMediaCrossTenant404(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	other := f.db.SeedTenant(t, "Other")
	otherAdmin := f.addUser(t, other, "admin@other.test", "admin")
	otherDiv := f.seedDivision(t, other, "Secret")
	id := uuid.NewV7()
	pkg := dt.WithPictures()
	res, err := docx.Inspect(context.Background(), pkg)
	if err != nil {
		t.Fatal(err)
	}
	reading, err := json.Marshal(res.Reading)
	if err != nil {
		t.Fatal(err)
	}
	sum := sha256.Sum256(pkg)
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, body_markdown, content_format, document_text)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret', '', 'docx', 'x')`, id, other, otherDiv, otherAdmin); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `INSERT INTO knowledge_documents (tenant_id, item_id, media_type, content, size_bytes, sha256, extraction_status, reading, updated_by)
			VALUES ($1, $2, $3, $4, $5, $6, 'ok', $7, $8)`, other, id, docx.MediaDocx, pkg, len(pkg), sum[:], reading, otherAdmin)
		return err
	})
	src := "/api/v1/knowledge/" + id.String() + "/document/media/image1.png?v=" + hexs(sum[:])[:16]
	// The caller is an admin of its own tenant.
	problemOf(t, do(h, req(http.MethodGet, src, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
}

func hexs(b []byte) string {
	const digits = "0123456789abcdef"
	out := make([]byte, 0, len(b)*2)
	for _, c := range b {
		out = append(out, digits[c>>4], digits[c&0xf])
	}
	return string(out)
}
