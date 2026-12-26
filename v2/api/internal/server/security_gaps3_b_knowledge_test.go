package server_test

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"net/http"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/canvasdoc"
	"github.com/palemo/palemo/v2/api/internal/docx"
	dt "github.com/palemo/palemo/v2/api/internal/docx/docxtest"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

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

	item := create("dv-1")
	w := do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("one")))
	check("first upload", item, w.Body.Bytes(), w.Header().Get("ETag"), `"2"`, 2, 1)
	problemOf(t, do(h, putDoc(item+"/document", c, "1", docx.MediaDocx, dt.Minimal("racer"))), http.StatusPreconditionFailed, httpx.CodeVersionMismatch)
	w = do(h, putDoc(item+"/document", c, "2", docx.MediaDocx, dt.Minimal("two")))
	check("second upload", item, w.Body.Bytes(), w.Header().Get("ETag"), `"3"`, 3, 2)
	w = do(h, withIfMatch(http.MethodPatch, item, c, `{"title":"Renamed"}`, "3"))
	check("patch", item, w.Body.Bytes(), w.Header().Get("ETag"), `"4"`, 4, 3)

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
	var src string
	for _, b := range d.Reading.Blocks {
		if b.Image != nil {
			if src != "" || b.Type != "paragraph" || len(b.Inlines) != 0 {
				t.Fatalf("image blocks: %s", w.Body)
			}
			im := b.Image
			sum := sha256.Sum256(dt.PNG)
			name := hex.EncodeToString(sum[:16]) + ".png"
			want := item + "/document/media/" + name
			if im.Name != name || im.Src != want || im.Alt == nil || *im.Alt != "Chart" ||
				im.Width == nil || *im.Width != 1 || im.Height == nil || *im.Height != 2 {
				t.Fatalf("image: %+v (want src %s)", *im, want)
			}
			src = im.Src
		} else if b.Type == canvasdoc.BlockImage {
			t.Fatalf("internal image type leaked: %s", w.Body)
		}
	}
	if src == "" || !strings.Contains(w.Body.String(), `"image":null`) {
		t.Fatalf("no image block / null image: %s", w.Body)
	}

	w = do(h, req(http.MethodGet, src, authorC, ""))
	hd := w.Header()
	if w.Code != http.StatusOK || !bytes.Equal(w.Body.Bytes(), dt.PNG) || hd.Get("Content-Type") != "image/png" ||
		hd.Get("X-Content-Type-Options") != "nosniff" || hd.Get("Content-Disposition") != "inline" ||
		hd.Get("Cache-Control") != "private, max-age=86400" || hd.Get("X-Request-Id") == "" {
		t.Fatalf("media: %d %v", w.Code, hd)
	}

	dir := src[:strings.LastIndex(src, "/")+1]
	for _, p := range []string{
		dir + "image1.png", dir + "document.xml", dir + "..%2Fdocument.xml", dir + "%2E%2E", dir + ".hidden",
		dir + strings.Repeat("0", 32) + ".png", strings.TrimSuffix(src, ".png") + ".jpg", strings.TrimSuffix(src, ".png"),
	} {
		problemOf(t, do(h, req(http.MethodGet, p, authorC, "")), http.StatusNotFound, httpx.CodeNotFound)
	}
	problemOf(t, do(h, req(http.MethodGet, src, bC, "")), http.StatusNotFound, httpx.CodeNotFound)
	if w := do(h, req(http.MethodGet, src, "", "")); w.Code != http.StatusUnauthorized {
		t.Errorf("anonymous = %d", w.Code)
	}
	mustStatus(t, do(h, putDoc(item+"/document", authorC, "2", docx.MediaDocx, dt.Minimal("no pictures"))), http.StatusOK)
	mustStatus(t, do(h, req(http.MethodGet, src, authorC, "")), http.StatusOK)
	problemOf(t, do(h, req(http.MethodGet, src, bC, "")), http.StatusNotFound, httpx.CodeNotFound)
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
	id, picture := uuid.NewV7(), uuid.NewV7()
	sum := sha256.Sum256(dt.PNG)
	name, key := hex.EncodeToString(sum[:16])+".png", knowledge.MediaKey(other, id, picture)
	f.db.Seed(t, other, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO knowledge_items (id, tenant_id, division_id, author_id, kind, title, document_text)
			VALUES ($1, $2, $3, $4, 'guide', 'Secret', 'x')`, id, other, otherDiv, otherAdmin)
		return err
	})
	vid := f.seedDocumentVersion(t, other, id, otherAdmin, dt.WithPictures())
	f.exec(t, other, `INSERT INTO knowledge_document_media (id, tenant_id, item_id, name, object_key, media_type, size_bytes, sha256, created_by)
		VALUES ($1, $2, $3, $4, $5, 'image/png', $6, $7, $8)`, picture, other, id, name, key, len(dt.PNG), sum[:], otherAdmin)
	if err := f.store.Put(context.Background(), key, bytes.NewReader(dt.PNG), int64(len(dt.PNG)), "image/png"); err != nil {
		t.Fatal(err)
	}
	doc := "/api/v1/knowledge/" + id.String() + "/document"
	for _, path := range []string{"/media/" + name, "/versions/" + vid.String() + "/media/" + name} {
		problemOf(t, do(h, req(http.MethodGet, doc+path, f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)
		mustStatus(t, do(h, req(http.MethodGet, doc+path, f.loginIn(t, other, otherAdmin), "")), http.StatusOK)
	}
}
