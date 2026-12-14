package web

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// The Wordcraft web editor (owner decision 2026-12-13 #3) is served
// same-origin under EditorPrefix from a directory filled by
// scripts/fetch-wordcraft.sh (pinned release, SHA-256 verified, with .br and
// .gz siblings). The web app frames /editor/?host=parent and exchanges the
// document with it by postMessage (Wordcraft HOSTING.md, craft-web-host v1).
//
// Headers follow Wordcraft's HOSTING.md: application/wasm, precompressed
// Content-Encoding chosen from Accept-Encoding (br > gzip > identity, Vary:
// Accept-Encoding), immutable caching for content-hashed files, no-cache for
// index.html, no COOP/COEP. The editor gets its own CSP (EditorCSP), looser
// than the SPA's where Wordcraft needs it; the rest of the app keeps the
// strict policies.

// EditorPrefix is the URL path of the editor.
const EditorPrefix = "/editor"

// EnvEditorDir overrides the editor directory.
const EnvEditorDir = "WORDCRAFT_DIR"

// DefaultEditorDir is where scripts/fetch-wordcraft.sh installs the pinned
// release (relative to the working directory v2/api; gitignored).
const DefaultEditorDir = ".wordcraft/0.21.0"

// EditorOptions configures NewEditor.
type EditorOptions struct {
	// Dir is the extracted release; "" reads WORDCRAFT_DIR, then DefaultEditorDir.
	Dir      string
	Logger   *slog.Logger
	ClientIP *clientip.Resolver
}

// Editor serves the Wordcraft static files.
type Editor struct {
	logger *slog.Logger
	ips    *clientip.Resolver
	fsys   fs.FS // nil when the directory is missing

	mu    sync.RWMutex
	index *indexFile
}

// NewEditor opens the editor directory. A missing directory does not fail
// startup: it is logged and /editor/ answers 404.
func NewEditor(o EditorOptions) *Editor {
	logger := o.Logger
	if logger == nil {
		logger = slog.Default()
	}
	ips := o.ClientIP
	if ips == nil {
		ips = clientip.New(nil)
	}
	e := &Editor{logger: logger, ips: ips}
	dir := o.Dir
	if dir == "" {
		dir = strings.TrimSpace(os.Getenv(EnvEditorDir))
	}
	if dir == "" {
		dir = DefaultEditorDir
	}
	abs, _ := filepath.Abs(dir)
	root, err := os.OpenRoot(dir)
	if err != nil {
		logger.Warn("web: Wordcraft editor not installed; "+EditorPrefix+"/ answers 404 (run scripts/fetch-wordcraft.sh)",
			slog.String("dir", abs), slog.String("error", err.Error()))
		return e
	}
	e.fsys = root.FS()
	if _, err := fs.Stat(e.fsys, indexName); err != nil {
		logger.Warn("web: Wordcraft editor directory has no index.html; "+EditorPrefix+"/ answers 404",
			slog.String("dir", abs))
	}
	logger.Info("web: serving Wordcraft editor", slog.String("dir", abs), slog.String("path", EditorPrefix+"/"))
	return e
}

// Mount sends requests for prefix (and everything under it) to h, the rest
// to next. The path is cleaned first, so "/editor/../api" is not the editor.
func Mount(prefix string, h, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if under(path.Clean("/"+r.URL.Path), prefix) {
			h.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// EditorCSP is the editor's Content-Security-Policy. Compared with the SPA:
//   - script-src adds 'wasm-unsafe-eval' (WebAssembly compilation) and the
//     hashes of index.html's inline module script (no 'unsafe-inline');
//   - style-src allows 'unsafe-inline' (index.html has an inline <style>,
//     and the egui text agent styles its input element at runtime);
//   - img/font/media/connect/worker sources add blob: and data: (canvas
//     exports, user-added fonts, saved files);
//   - frame-ancestors 'self' (the web app frames the editor same-origin).
//
// Popups and downloads (e.g. "Get the Missing Fonts" opens the publisher's
// page) are navigations, which CSP does not restrict.
func EditorCSP(scriptHashes []string) string {
	script := "script-src 'self' 'wasm-unsafe-eval'"
	if len(scriptHashes) > 0 {
		script += " " + strings.Join(scriptHashes, " ")
	}
	return strings.Join([]string{
		"default-src 'self'",
		script,
		"style-src 'self' 'unsafe-inline'",
		"img-src 'self' data: blob:",
		"font-src 'self' data: blob:",
		"media-src 'self' data: blob:",
		"connect-src 'self' data: blob:",
		"worker-src 'self' blob:",
		"child-src 'self' blob:",
		"frame-src 'self' blob:",
		"manifest-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors 'self'",
	}, "; ")
}

const editorPermissions = "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=(), clipboard-read=(self), clipboard-write=(self), fullscreen=(self)"

// Content-hashed build outputs (trunk): name-<16 hex>[_bg].ext and the
// snippets/<crate>-<16 hex>/ directories.
var reHashed = regexp.MustCompile(`(^|/)[^/]*-[0-9a-f]{16}(_bg)?\.[a-z0-9]+$|^snippets/[^/]+-[0-9a-f]{16}/`)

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

func (e *Editor) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusMethodNotAllowed, httpx.CodeMethodNotAllowed, ""))
		return
	}
	e.securityHeaders(w, r)
	clean := path.Clean("/" + r.URL.Path)
	if clean == EditorPrefix && !strings.HasSuffix(r.URL.Path, "/") {
		target := EditorPrefix + "/"
		if r.URL.RawQuery != "" {
			target += "?" + r.URL.RawQuery
		}
		http.Redirect(w, r, target, http.StatusMovedPermanently) //nolint:gosec // fixed same-origin path; only the query is carried over
		return
	}
	if e.fsys == nil {
		notFound(w, r)
		return
	}
	name := strings.TrimPrefix(strings.TrimPrefix(clean, EditorPrefix), "/")
	if name == "" || name == indexName {
		e.serveIndex(w, r)
		return
	}
	ext := strings.ToLower(path.Ext(name))
	if !fs.ValidPath(name) || hasDotSegment(name) || ext == ".br" || ext == ".gz" {
		notFound(w, r)
		return
	}
	if !e.serveStatic(w, r, name) {
		notFound(w, r)
	}
}

// securityHeaders replaces the API defaults (default-src 'none',
// frame-ancestors 'none') with the editor policy.
func (e *Editor) securityHeaders(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	h.Set("X-Frame-Options", "SAMEORIGIN")
	h.Set("Cross-Origin-Resource-Policy", "same-origin")
	h.Set("Permissions-Policy", editorPermissions)
	h.Set("Content-Security-Policy", EditorCSP(nil))
	if r.TLS != nil || (e.ips.PeerTrusted(r) && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")) {
		h.Set("Strict-Transport-Security", hstsValue)
	}
}

// acceptedEncodings returns the codings the client accepts (q > 0).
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

// openRegular opens name when it is a regular seekable file.
func (e *Editor) openRegular(name string) (fs.File, io.ReadSeeker, time.Time, bool) {
	f, err := e.fsys.Open(name)
	if err != nil {
		return nil, nil, time.Time{}, false
	}
	st, err := f.Stat()
	rs, ok := f.(io.ReadSeeker)
	if err != nil || !st.Mode().IsRegular() || !ok {
		f.Close()
		return nil, nil, time.Time{}, false
	}
	return f, rs, st.ModTime(), true
}

func (e *Editor) serveStatic(w http.ResponseWriter, r *http.Request, name string) bool {
	f, rs, mod, ok := e.openRegular(name)
	if !ok {
		return false
	}
	defer f.Close()
	h := w.Header()
	h.Set("Content-Type", editorType(name))
	if reHashed.MatchString(name) {
		h.Set("Cache-Control", cacheImmutable)
	} else {
		h.Set("Cache-Control", cacheRevalidate)
	}
	h.Add("Vary", "Accept-Encoding")
	br, gz := acceptedEncodings(r)
	for _, c := range []struct {
		ok       bool
		suffix   string
		encoding string
	}{{br, ".br", "br"}, {gz, ".gz", "gzip"}} {
		if !c.ok {
			continue
		}
		cf, crs, _, ok := e.openRegular(name + c.suffix)
		if !ok {
			continue
		}
		defer cf.Close()
		h.Set("Content-Encoding", c.encoding)
		http.ServeContent(w, r, name, mod, httpx.NewProgressReader(w, crs))
		return true
	}
	// The wasm is 25–127 MB: the write deadline rolls forward while the
	// client keeps reading (the server-wide WriteTimeout would cut it).
	http.ServeContent(w, r, name, mod, httpx.NewProgressReader(w, rs))
	return true
}

// serveIndex serves index.html with no-cache and the CSP carrying the
// hashes of its inline scripts (reloaded when the file changes).
func (e *Editor) serveIndex(w http.ResponseWriter, r *http.Request) {
	idx := e.currentIndex()
	if idx == nil {
		notFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", cacheRevalidate)
	h.Set("ETag", idx.etag)
	h.Set("Content-Security-Policy", idx.csp)
	http.ServeContent(w, r, indexName, idx.modTime, bytes.NewReader(idx.body))
}

func (e *Editor) currentIndex() *indexFile {
	e.mu.RLock()
	idx := e.index
	e.mu.RUnlock()
	st, err := fs.Stat(e.fsys, indexName)
	if err != nil {
		return nil
	}
	if idx != nil && st.ModTime().Equal(idx.modTime) {
		return idx
	}
	fresh, err := loadEditorIndex(e.fsys)
	if err != nil {
		return idx
	}
	e.mu.Lock()
	e.index = fresh
	e.mu.Unlock()
	return fresh
}

func loadEditorIndex(fsys fs.FS) (*indexFile, error) {
	f, err := fsys.Open(indexName)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		return nil, err
	}
	body, err := io.ReadAll(io.LimitReader(f, 1<<20))
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(body)
	return &indexFile{
		body:    body,
		modTime: st.ModTime(),
		etag:    `"` + hex.EncodeToString(sum[:12]) + `"`,
		csp:     EditorCSP(inlineScriptHashes(body)),
	}, nil
}
