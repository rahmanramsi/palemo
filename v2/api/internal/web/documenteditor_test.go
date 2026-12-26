package web

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestDocumentEditorServesOnlyInstalledFiles(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	for name, content := range map[string]string{"manifest.json": "{}", "editor-0123456789abcdef.js": "export default 1", ".secret": "x"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	installed, missing := NewDocumentEditor(dir), NewDocumentEditor(filepath.Join(dir, "none"))
	for _, tc := range []struct {
		handler http.Handler
		path    string
		status  int
	}{
		{installed, "/canvas-editor/manifest.json", http.StatusOK},
		{installed, "/canvas-editor/editor-0123456789abcdef.js", http.StatusOK},
		{installed, "/canvas-editor/.secret", http.StatusNotFound},
		{installed, "/canvas-editor/../documenteditor.go", http.StatusNotFound},
		{installed, "/canvas-editor/", http.StatusNotFound},
		{missing, "/canvas-editor/manifest.json", http.StatusNotFound},
	} {
		rec := httptest.NewRecorder()
		tc.handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, tc.path, nil))
		if rec.Code != tc.status {
			t.Errorf("%s = %d, want %d", tc.path, rec.Code, tc.status)
		}
		if tc.status == http.StatusOK {
			if got := rec.Header().Get("Cache-Control"); got != "private, no-cache" {
				t.Errorf("%s Cache-Control = %q", tc.path, got)
			}
			again := httptest.NewRequest(http.MethodGet, tc.path, nil)
			again.Header.Set("If-None-Match", rec.Header().Get("ETag"))
			unchanged := httptest.NewRecorder()
			tc.handler.ServeHTTP(unchanged, again)
			if unchanged.Code != http.StatusNotModified || unchanged.Body.Len() != 0 {
				t.Errorf("%s again = %d with %d bytes", tc.path, unchanged.Code, unchanged.Body.Len())
			}
		}
		if got := rec.Header().Get("Content-Security-Policy"); got != documentEditorCSP {
			t.Errorf("%s CSP = %q", tc.path, got)
		}
	}
}

func TestCheckDocumentEditorNeedsTheManifest(t *testing.T) {
	t.Parallel()
	dir := t.TempDir()
	if CheckDocumentEditor(dir) == nil || CheckDocumentEditor(filepath.Join(dir, "none")) == nil {
		t.Fatal("a directory without a manifest is accepted")
	}
	write := func(name, content string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	write("manifest.json", `{"entry":"editor.js","style":"editor.css"}`)
	write("editor.js", "export default 1")
	if CheckDocumentEditor(dir) == nil {
		t.Fatal("a manifest with a missing file is accepted")
	}
	write("editor.css", "")
	if err := CheckDocumentEditor(dir); err != nil {
		t.Fatal(err)
	}
}
