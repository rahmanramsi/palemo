package web

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Security guards for SPA serving: no file outside dist, no dotfiles, no
// directory listings, /api never answered with index.html, strict CSP.
func TestSPASecurity(t *testing.T) {
	base := t.TempDir()
	dist := filepath.Join(base, "dist")
	must(t, os.MkdirAll(filepath.Join(dist, "assets"), 0o755))
	must(t, os.WriteFile(filepath.Join(base, "secret.txt"), []byte("outside"), 0o600))
	must(t, os.WriteFile(filepath.Join(dist, ".env"), []byte("dot"), 0o600))
	must(t, os.WriteFile(filepath.Join(dist, "index.html"), []byte(`<html><script>boot()</script><script src="/a.js"></script></html>`), 0o600))
	must(t, os.WriteFile(filepath.Join(dist, "assets", "app-abc.js"), []byte("x"), 0o600))
	must(t, os.Symlink(filepath.Join(base, "secret.txt"), filepath.Join(dist, "link.txt")))

	api := http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusTeapot) })
	h := Wrap(api, func(*http.Request) string { return "" }, Options{Dir: dist, Logger: slog.New(slog.DiscardHandler),
		Reserved: []string{"/auth", "/oidc", "/webhooks", "/livez"}})

	get := func(p, accept string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		r.URL.Path = p // bypass client-side cleaning
		r.Header.Set("Accept", accept)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	for _, p := range []string{"/../secret.txt", "/assets/../../secret.txt", "/link.txt", "/.env", "/assets/", "/assets/missing.js"} {
		if w := get(p, "*/*"); w.Code != http.StatusNotFound || strings.Contains(w.Body.String(), "outside") {
			t.Errorf("%s: status %d body %q, want 404", p, w.Code, w.Body.String())
		}
	}
	// The assets directory and missing assets never get index.html.
	for _, p := range []string{"/assets", "/assets/", "/assets/missing.js"} {
		if w := get(p, "text/html"); w.Code != http.StatusNotFound {
			t.Errorf("%s (text/html): status %d, want 404", p, w.Code)
		}
	}
	// Server-owned root paths (unknown sub-paths, wrong methods: the router
	// answers) never get index.html, also via unclean paths.
	for _, p := range []string{"/api", "/api/v1/unknown", "/api/x", "/auth/unknown", "/auth", "/oidc/x",
		"/webhooks/ecopa", "/livez", "//auth/x", "/tasks/../auth/x"} {
		if w := get(p, "text/html"); w.Code != http.StatusTeapot {
			t.Errorf("%s: status %d, want API handler", p, w.Code)
		}
	}
	w := get("/tasks/123", "text/html,application/xhtml+xml")
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), "boot()") {
		t.Fatalf("SPA fallback: status %d", w.Code)
	}
	csp := w.Header().Get("Content-Security-Policy")
	for _, want := range []string{"script-src 'self' 'sha256-", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'",
		"img-src 'self' data: blob:"} { // reading-view pictures are same-origin (api-gaps-3 item 8) {
		if !strings.Contains(csp, want) {
			t.Errorf("CSP %q lacks %q", csp, want)
		}
	}
	if strings.Contains(csp, "unsafe-inline") || w.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("index headers: CSP %q, Cache-Control %q", csp, w.Header().Get("Cache-Control"))
	}
	if w.Header().Get("Strict-Transport-Security") != "" {
		t.Error("HSTS sent over plain HTTP from an untrusted peer")
	}
	if w := get("/assets/app-abc.js", "*/*"); w.Code != http.StatusOK || !strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
		t.Errorf("asset: status %d cache %q", w.Code, w.Header().Get("Cache-Control"))
	}
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
