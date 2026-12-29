package web

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestDocumentEditorFiles(t *testing.T) {
	t.Parallel()
	base := t.TempDir()
	dir := filepath.Join(base, "editor")
	must(t, os.MkdirAll(filepath.Join(dir, "chunks"), 0o755))
	must(t, os.WriteFile(filepath.Join(base, "secret.txt"), []byte("outside"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, ".htaccess"), []byte("dot"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "chunks", "app.js"), []byte("identity"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "chunks", "app.js.br"), []byte("BR"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "chunks", "app.js.gz"), []byte("GZ"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "plain.css"), []byte("p{}"), 0o600))
	must(t, os.Symlink(filepath.Join(base, "secret.txt"), filepath.Join(dir, "link.txt")))

	spa := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })
	h := Mount(DocumentEditorPrefix, NewDocumentEditor(dir), spa)
	get := func(p, ae string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.URL.Path = p
		if ae != "" {
			r.Header.Set("Accept-Encoding", ae)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	tags := map[string]string{}
	for _, tc := range []struct{ ae, enc, body string }{
		{"gzip, deflate, br", "br", "BR"},
		{"gzip", "gzip", "GZ"},
		{"br;q=0, gzip;q=0.5", "gzip", "GZ"},
		{"", "", "identity"},
		{"identity", "", "identity"},
	} {
		w := get("/canvas-editor/chunks/app.js", tc.ae)
		if w.Code != http.StatusOK || w.Header().Get("Content-Encoding") != tc.enc || w.Body.String() != tc.body {
			t.Errorf("AE %q: status %d encoding %q body %q", tc.ae, w.Code, w.Header().Get("Content-Encoding"), w.Body.String())
		}
		if ct := w.Header().Get("Content-Type"); ct != "text/javascript; charset=utf-8" {
			t.Errorf("AE %q: Content-Type %q", tc.ae, ct)
		}
		if cc := w.Header().Get("Cache-Control"); cc != cacheOnlyAfterSessionCheck {
			t.Errorf("AE %q: Cache-Control %q", tc.ae, cc)
		}
		if !strings.Contains(w.Header().Get("Vary"), "Accept-Encoding") || w.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Errorf("AE %q: headers %v", tc.ae, w.Header())
		}
		tag := w.Header().Get("ETag")
		if other, seen := tags[tag]; tag == "" || seen && other != tc.body {
			t.Errorf("AE %q: ETag %q also names %q", tc.ae, tag, other)
		}
		tags[tag] = tc.body
	}
	if w := get("/canvas-editor/plain.css", "br"); w.Code != http.StatusOK || w.Header().Get("Content-Encoding") != "" ||
		w.Header().Get("Content-Type") != "text/css; charset=utf-8" {
		t.Errorf("css: %d %v", w.Code, w.Header())
	}
	for _, p := range []string{"/canvas-editor", "/canvas-editor/", "/canvas-editor/link.txt", "/canvas-editor/.htaccess", "/canvas-editor/missing.js",
		"/canvas-editor/chunks/app.js.br", "/canvas-editor/chunks/app.js.gz", "/canvas-editor/chunks", "/canvas-editor/chunks/"} {
		if w := get(p, ""); w.Code != http.StatusNotFound || strings.Contains(w.Body.String(), "outside") {
			t.Errorf("%s: status %d", p, w.Code)
		}
	}
	for _, p := range []string{"/", "/canvas-editorx", "/canvas-editor/../tasks", "/canvas-editor/../secret.txt", "/editor/", "/knowledge"} {
		if w := get(p, ""); w.Code != http.StatusTeapot {
			t.Errorf("%s: status %d, want SPA", p, w.Code)
		}
	}
}

func TestDocumentEditorWriteDeadlineRollsForwardForSlowClients(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	big := make([]byte, 12<<20)
	for i := range big {
		big[i] = byte(i * 7)
	}
	must(t, os.WriteFile(filepath.Join(dir, "editor.js"), big, 0o600))
	srv := httptest.NewUnstartedServer(Mount(DocumentEditorPrefix, NewDocumentEditor(dir), http.NotFoundHandler()))
	srv.Config.WriteTimeout = time.Second
	srv.Start()
	t.Cleanup(srv.Close)

	res, err := srv.Client().Get(srv.URL + "/canvas-editor/editor.js")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	start := time.Now()
	var got bytes.Buffer
	buf := make([]byte, 256<<10)
	for {
		n, err := io.ReadFull(res.Body, buf)
		got.Write(buf[:n])
		if err != nil {
			break
		}
		time.Sleep(50 * time.Millisecond)
	}
	if !bytes.Equal(got.Bytes(), big) || time.Since(start) < 1500*time.Millisecond {
		t.Fatalf("slow client got %d of %d bytes in %s", got.Len(), len(big), time.Since(start))
	}

	r, _ := http.NewRequest(http.MethodGet, srv.URL+"/canvas-editor/editor.js", nil)
	r.Header.Set("Range", "bytes=100-199")
	rr, err := srv.Client().Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer rr.Body.Close()
	part, _ := io.ReadAll(rr.Body)
	if rr.StatusCode != http.StatusPartialContent || !bytes.Equal(part, big[100:200]) {
		t.Fatalf("range = %d, %d bytes", rr.StatusCode, len(part))
	}
}
