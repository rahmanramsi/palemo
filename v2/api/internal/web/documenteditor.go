package web

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json/v2"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"os"
	"path"
	"strconv"
	"strings"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

const (
	DocumentEditorPrefix   = "/canvas-editor"
	documentEditorManifest = "manifest.json"
)

type DocumentEditor struct {
	files fs.FS
}

func NewDocumentEditor(dir string) *DocumentEditor {
	d := &DocumentEditor{}
	if root, err := os.OpenRoot(dir); err == nil {
		d.files = root.FS()
	}
	return d
}

func CheckDocumentEditor(dir string) error {
	root, err := os.OpenRoot(dir)
	if err != nil {
		return fmt.Errorf("web: document editor directory: %w", err)
	}
	defer root.Close()
	raw, err := root.ReadFile(documentEditorManifest)
	if err != nil {
		return fmt.Errorf("web: document editor manifest: %w", err)
	}
	var m struct {
		Entry string `json:"entry"`
		Style string `json:"style"`
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return fmt.Errorf("web: document editor manifest: %w", err)
	}
	for _, name := range []string{m.Entry, m.Style} {
		if st, err := root.Stat(name); name == "" || err != nil || !st.Mode().IsRegular() {
			return fmt.Errorf("web: document editor manifest names a file that is not installed: %q", name)
		}
	}
	return nil
}

const cacheOnlyAfterSessionCheck = "private, no-cache"

const documentEditorCSP = "default-src 'none'; script-src 'self'; frame-ancestors 'none'"

func (d *DocumentEditor) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("Content-Security-Policy", documentEditorCSP)
	_, name, _ := strings.Cut(strings.TrimPrefix(path.Clean(r.URL.Path), "/"), "/")
	ext := path.Ext(name)
	if d.files == nil || hasDotSegment(name) || ext == ".br" || ext == ".gz" || !d.serve(w, r, name) {
		notFound(w, r)
	}
}

func (d *DocumentEditor) serve(w http.ResponseWriter, r *http.Request, name string) bool {
	f, content, ok := d.openRegular(name)
	if !ok {
		return false
	}
	defer f.Close()
	encoding := ""
	br, gz := acceptedEncodings(r)
	for _, c := range []struct {
		accepted bool
		suffix   string
		encoding string
	}{{br, ".br", "br"}, {gz, ".gz", "gzip"}} {
		if !c.accepted {
			continue
		}
		if cf, compressed, ok := d.openRegular(name + c.suffix); ok {
			defer cf.Close()
			content, encoding = compressed, c.encoding
			break
		}
	}
	tag, err := contentTag(content)
	if err != nil {
		return false
	}
	h := w.Header()
	h.Set("Content-Type", editorType(name))
	h.Set("Cache-Control", cacheOnlyAfterSessionCheck)
	h.Set("ETag", tag)
	h.Add("Vary", "Accept-Encoding")
	if encoding != "" {
		h.Set("Content-Encoding", encoding)
	}
	http.ServeContent(w, r, name, time.Time{}, httpx.NewProgressReader(w, content))
	return true
}

func contentTag(content io.ReadSeeker) (string, error) {
	sum := sha256.New()
	if _, err := io.Copy(sum, content); err != nil {
		return "", err
	}
	if _, err := content.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	return `"` + hex.EncodeToString(sum.Sum(nil)[:16]) + `"`, nil
}

func (d *DocumentEditor) openRegular(name string) (fs.File, io.ReadSeeker, bool) {
	f, err := d.files.Open(name)
	if err != nil {
		return nil, nil, false
	}
	st, err := f.Stat()
	rs, ok := f.(io.ReadSeeker)
	if err != nil || !st.Mode().IsRegular() || !ok {
		f.Close()
		return nil, nil, false
	}
	return f, rs, true
}

func Mount(prefix string, h, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if under(path.Clean("/"+r.URL.Path), prefix) {
			h.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func acceptedEncodings(r *http.Request) (br, gz bool) {
	for part := range strings.SplitSeq(r.Header.Get("Accept-Encoding"), ",") {
		coding, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		q := 1.0
		if v, ok := strings.CutPrefix(strings.TrimSpace(params), "q="); ok {
			if f, err := strconv.ParseFloat(strings.TrimSpace(v), 64); err == nil {
				q = f
			}
		}
		if q <= 0 {
			continue
		}
		switch strings.ToLower(strings.TrimSpace(coding)) {
		case "br":
			br = true
		case "gzip":
			gz = true
		}
	}
	return br, gz
}

var editorTypes = map[string]string{
	".wasm": "application/wasm",
	".js":   "text/javascript; charset=utf-8",
	".mjs":  "text/javascript; charset=utf-8",
	".html": "text/html; charset=utf-8",
	".css":  "text/css; charset=utf-8",
	".json": "application/json",
	".ico":  "image/x-icon",
	".svg":  "image/svg+xml",
	".md":   "text/plain; charset=utf-8",
	".txt":  "text/plain; charset=utf-8",
}

func editorType(name string) string {
	ext := strings.ToLower(path.Ext(name))
	if t, ok := editorTypes[ext]; ok {
		return t
	}
	if t := mime.TypeByExtension(ext); t != "" {
		return t
	}
	if path.Base(name) == "NOTICE" || strings.HasPrefix(path.Base(name), "LICENSE") {
		return "text/plain; charset=utf-8"
	}
	return "application/octet-stream"
}
