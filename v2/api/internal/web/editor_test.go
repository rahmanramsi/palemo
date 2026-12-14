package web

import (
	"bytes"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// The Wordcraft editor mount: precompressed encodings, MIME types, caching,
// its own CSP, no escape from the directory, and a missing directory → 404.
func TestEditorServing(t *testing.T) {
	base := t.TempDir()
	dir := filepath.Join(base, "wc")
	must(t, os.MkdirAll(filepath.Join(dir, "snippets", "eframe-d31a8450ea12dfc1"), 0o755))
	must(t, os.WriteFile(filepath.Join(base, "secret.txt"), []byte("outside"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, ".htaccess"), []byte("dot"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "index.html"), []byte(`<html><script type="module">boot()</script></html>`), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "app-b872e7deba1bf0a8_bg.wasm"), []byte("\x00asm-identity"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "app-b872e7deba1bf0a8_bg.wasm.br"), []byte("BR"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "app-b872e7deba1bf0a8_bg.wasm.gz"), []byte("GZ"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "app-b872e7deba1bf0a8.js"), []byte("export{}"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "snippets", "eframe-d31a8450ea12dfc1", "inline0.js"), []byte("x"), 0o600))
	must(t, os.WriteFile(filepath.Join(dir, "README.md"), []byte("readme"), 0o600))
	must(t, os.Symlink(filepath.Join(base, "secret.txt"), filepath.Join(dir, "link.txt")))

	spa := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })
	h := Mount(EditorPrefix, NewEditor(EditorOptions{Dir: dir, Logger: slog.New(slog.DiscardHandler)}), spa)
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

	wasm := "/editor/app-b872e7deba1bf0a8_bg.wasm"
	for _, tc := range []struct{ ae, enc, body string }{
		{"gzip, deflate, br", "br", "BR"},
		{"gzip", "gzip", "GZ"},
		{"br;q=0, gzip;q=0.5", "gzip", "GZ"},
		{"", "", "\x00asm-identity"},
		{"identity", "", "\x00asm-identity"},
	} {
		w := get(wasm, tc.ae)
		if w.Code != http.StatusOK || w.Header().Get("Content-Encoding") != tc.enc || w.Body.String() != tc.body {
			t.Errorf("AE %q: status %d encoding %q body %q", tc.ae, w.Code, w.Header().Get("Content-Encoding"), w.Body.String())
		}
		if ct := w.Header().Get("Content-Type"); ct != "application/wasm" {
			t.Errorf("AE %q: Content-Type %q", tc.ae, ct)
		}
		if cc := w.Header().Get("Cache-Control"); cc != cacheImmutable {
			t.Errorf("AE %q: Cache-Control %q", tc.ae, cc)
		}
		if !strings.Contains(w.Header().Get("Vary"), "Accept-Encoding") {
			t.Errorf("AE %q: Vary %q", tc.ae, w.Header().Get("Vary"))
		}
	}
	if w := get("/editor/app-b872e7deba1bf0a8.js", "br"); w.Header().Get("Content-Type") != "text/javascript; charset=utf-8" ||
		w.Header().Get("Cache-Control") != cacheImmutable || w.Header().Get("Content-Encoding") != "" {
		t.Errorf("js: %v", w.Header())
	}
	if w := get("/editor/snippets/eframe-d31a8450ea12dfc1/inline0.js", ""); w.Header().Get("Cache-Control") != cacheImmutable {
		t.Errorf("snippet cache: %q", w.Header().Get("Cache-Control"))
	}
	if w := get("/editor/README.md", ""); w.Header().Get("Cache-Control") != cacheRevalidate {
		t.Errorf("unhashed cache: %q", w.Header().Get("Cache-Control"))
	}

	idx := get("/editor/", "")
	csp := idx.Header().Get("Content-Security-Policy")
	if idx.Code != http.StatusOK || idx.Header().Get("Cache-Control") != cacheRevalidate || !strings.Contains(idx.Body.String(), "boot()") {
		t.Fatalf("index: %d %v", idx.Code, idx.Header())
	}
	for _, want := range []string{"'wasm-unsafe-eval'", "'sha256-", "frame-ancestors 'self'", "worker-src 'self' blob:", "object-src 'none'"} {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP lacks %q: %s", want, csp)
		}
	}
	if strings.Contains(strings.SplitN(strings.Split(csp, "script-src")[1], ";", 2)[0], "unsafe-inline") {
		t.Errorf("script-src allows unsafe-inline: %s", csp)
	}
	if idx.Header().Get("X-Frame-Options") != "SAMEORIGIN" || idx.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("index headers: %v", idx.Header())
	}

	if w := get("/editor", ""); w.Code != http.StatusMovedPermanently || w.Header().Get("Location") != "/editor/" {
		t.Errorf("/editor: %d %q", w.Code, w.Header().Get("Location"))
	}
	for _, p := range []string{"/editor/../secret.txt", "/editor/link.txt", "/editor/.htaccess", "/editor/missing.js",
		"/editor/app-b872e7deba1bf0a8_bg.wasm.br", "/editor/snippets/"} {
		if w := get(p, ""); w.Code == http.StatusOK || strings.Contains(w.Body.String(), "outside") {
			t.Errorf("%s: status %d", p, w.Code)
		}
	}
	// Other paths go to the SPA, also unclean ones that leave /editor.
	for _, p := range []string{"/", "/editorx", "/editor/../tasks", "/knowledge"} {
		if w := get(p, ""); w.Code != http.StatusTeapot {
			t.Errorf("%s: status %d, want SPA", p, w.Code)
		}
	}
	r := httptest.NewRequest(http.MethodPost, "/editor/", nil)
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != http.StatusMethodNotAllowed {
		t.Errorf("POST: %d", w.Code)
	}

	// Missing directory: 404, no panic.
	missing := Mount(EditorPrefix, NewEditor(EditorOptions{Dir: filepath.Join(base, "nope"), Logger: slog.New(slog.DiscardHandler)}), spa)
	w = httptest.NewRecorder()
	missing.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/editor/", nil))
	if w.Code != http.StatusNotFound {
		t.Errorf("missing dir: %d", w.Code)
	}
}

// The editor wasm (25–127 MB) must reach slow clients: the write deadline
// rolls forward while they read (review PERF-1), so a 1 s server
// WriteTimeout does not cut a 12 MiB file read over ~2.5 s. Range requests
// still work through the wrapper.
func TestEditorSlowClient(t *testing.T) {
	dir := t.TempDir()
	must(t, os.WriteFile(filepath.Join(dir, "index.html"), []byte(`<html></html>`), 0o600))
	big := make([]byte, 12<<20)
	for i := range big {
		big[i] = byte(i * 7)
	}
	must(t, os.WriteFile(filepath.Join(dir, "app-b872e7deba1bf0a8_bg.wasm"), big, 0o600))
	h := Mount(EditorPrefix, NewEditor(EditorOptions{Dir: dir, Logger: slog.New(slog.DiscardHandler)}),
		http.NotFoundHandler())
	srv := httptest.NewUnstartedServer(h)
	srv.Config.WriteTimeout = time.Second
	srv.Start()
	t.Cleanup(srv.Close)

	res, err := srv.Client().Get(srv.URL + "/editor/app-b872e7deba1bf0a8_bg.wasm")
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

	r, _ := http.NewRequest(http.MethodGet, srv.URL+"/editor/app-b872e7deba1bf0a8_bg.wasm", nil)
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
