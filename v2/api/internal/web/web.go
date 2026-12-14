// Package web serves the single-page web app (v2/web/dist) from the API's
// origin (PLAN §2a, phase 1b): index.html revalidated on every load, hashed
// assets cached for a year, SPA fallback for client-side routes, and strict
// security headers on HTML. /api/* is never served from here.
//
// Files are read only through an os.Root opened on the dist directory, so
// path traversal and symlinks pointing outside dist are rejected by the OS
// layer, in addition to path cleaning and a dotfile ban.
package web

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// DefaultDir is the dist directory relative to the working directory (v2/api).
const DefaultDir = "../web/dist"

// EnvDir overrides the dist directory.
const EnvDir = "WEB_DIST_DIR"

const (
	indexName    = "index.html"
	assetsPrefix = "assets/"
	// Hashed build output: immutable for a year.
	cacheImmutable = "public, max-age=31536000, immutable"
	// index.html and other unhashed files: always revalidate.
	cacheRevalidate = "no-cache"
	hstsValue       = "max-age=31536000"
	permissions     = "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()"
)

// Options configures Wrap.
type Options struct {
	// Dir is the dist directory; "" reads WEB_DIST_DIR, then DefaultDir.
	Dir    string
	Logger *slog.Logger
	// ClientIP decides whether X-Forwarded-Proto can be trusted (HSTS).
	ClientIP *clientip.Resolver
	// APIPrefix is never served by the SPA (default "/api").
	APIPrefix string
	// Reserved are further server-owned paths or prefixes (e.g. "/auth",
	// "/oidc", "/webhooks", "/livez") that are never answered with the SPA:
	// unknown paths and wrong methods under them get the router's problem
	// 404/405 instead of index.html.
	Reserved []string
}

// Wrap returns a handler that sends every request matched by the router
// (match returns its pattern) and every path under APIPrefix to next, and
// serves the SPA for the rest. A missing dist directory does not fail: it is
// logged once and non-API paths answer 404 as before.
func Wrap(next http.Handler, match func(*http.Request) string, o Options) http.Handler {
	s := New(o)
	prefix := o.APIPrefix
	if prefix == "" {
		prefix = "/api"
	}
	reserved := append([]string{prefix}, o.Reserved...)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if reservedPath(r.URL.Path, reserved) || match(r) != "" {
			next.ServeHTTP(w, r)
			return
		}
		s.ServeHTTP(w, r)
	})
}

func reservedPath(p string, prefixes []string) bool {
	// Cleaned, so "/x/../auth/…" or "//auth" cannot reach the SPA either.
	p = path.Clean("/" + p)
	for _, prefix := range prefixes {
		if under(p, prefix) {
			return true
		}
	}
	return false
}

func under(p, prefix string) bool {
	rest, ok := strings.CutPrefix(p, prefix)
	return ok && (rest == "" || rest[0] == '/')
}

// SPA serves the dist directory.
type SPA struct {
	logger *slog.Logger
	ips    *clientip.Resolver
	fsys   fs.FS // nil when dist is missing

	mu    sync.RWMutex
	index *indexFile
}

type indexFile struct {
	body    []byte
	modTime time.Time
	etag    string
	csp     string
}

// New opens the dist directory and loads index.html.
func New(o Options) *SPA {
	logger := o.Logger
	if logger == nil {
		logger = slog.Default()
	}
	ips := o.ClientIP
	if ips == nil {
		ips = clientip.New(nil)
	}
	s := &SPA{logger: logger, ips: ips}
	dir := o.Dir
	if dir == "" {
		dir = strings.TrimSpace(os.Getenv(EnvDir))
	}
	if dir == "" {
		dir = DefaultDir
	}
	abs, _ := filepath.Abs(dir)
	root, err := os.OpenRoot(dir)
	if err != nil {
		logger.Warn("web: dist directory not available; SPA not served (non-API paths answer 404)",
			slog.String("dir", abs), slog.String("error", err.Error()))
		return s
	}
	s.fsys = root.FS()
	idx, err := loadIndex(s.fsys)
	if err != nil {
		logger.Warn("web: index.html not loadable; SPA fallback disabled", slog.String("dir", abs), slog.String("error", err.Error()))
	} else {
		s.index = idx
	}
	logger.Info("web: serving SPA", slog.String("dir", abs), slog.Bool("index", s.index != nil))
	return s
}

var reInlineScript = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script\s*>`)
var reSrcAttr = regexp.MustCompile(`(?i)\bsrc\s*=`)

func loadIndex(fsys fs.FS) (*indexFile, error) {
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
		csp:     buildCSP(inlineScriptHashes(body)),
	}, nil
}

// inlineScriptHashes returns 'sha256-…' sources for inline <script> blocks
// (none in the current build: theme-init is an external file), so an
// inline script never needs 'unsafe-inline'.
func inlineScriptHashes(body []byte) []string {
	var out []string
	for _, m := range reInlineScript.FindAllSubmatch(body, -1) {
		if reSrcAttr.Match(m[1]) || len(bytes.TrimSpace(m[2])) == 0 {
			continue
		}
		sum := sha256.Sum256(m[2])
		h := "'sha256-" + base64.StdEncoding.EncodeToString(sum[:]) + "'"
		if !slices.Contains(out, h) {
			out = append(out, h)
		}
	}
	return out
}

func buildCSP(scriptHashes []string) string {
	script := "script-src 'self'"
	if len(scriptHashes) > 0 {
		script += " " + strings.Join(scriptHashes, " ")
	}
	return strings.Join([]string{
		"default-src 'self'",
		script,
		"style-src 'self'",
		"img-src 'self' data: blob:",
		"font-src 'self'",
		"connect-src 'self'",
		"manifest-src 'self'",
		"worker-src 'self'",
		"object-src 'none'",
		"base-uri 'self'",
		"frame-ancestors 'none'",
		"form-action 'self'",
	}, "; ")
}

// currentIndex returns index.html, reloading it when the file changed on
// disk (a rebuilt dist must not keep serving stale asset references).
func (s *SPA) currentIndex() *indexFile {
	s.mu.RLock()
	idx := s.index
	s.mu.RUnlock()
	if s.fsys == nil {
		return nil
	}
	st, err := fs.Stat(s.fsys, indexName)
	if err != nil {
		return idx
	}
	if idx != nil && st.ModTime().Equal(idx.modTime) {
		return idx
	}
	fresh, err := loadIndex(s.fsys)
	if err != nil {
		return idx
	}
	s.mu.Lock()
	s.index = fresh
	s.mu.Unlock()
	return fresh
}

func (s *SPA) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusMethodNotAllowed, httpx.CodeMethodNotAllowed, ""))
		return
	}
	if s.fsys == nil {
		notFound(w, r)
		return
	}
	s.transportHeaders(w, r)
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" || name == indexName {
		s.serveIndex(w, r)
		return
	}
	if !fs.ValidPath(name) || hasDotSegment(name) {
		notFound(w, r)
		return
	}
	if s.serveFile(w, r, name) {
		return
	}
	// Unknown path: client-side route → index.html for HTML navigations only;
	// never for missing assets (a stale chunk must fail, not get HTML).
	w.Header().Add("Vary", "Accept")
	if !strings.HasPrefix(name+"/", assetsPrefix) && acceptsHTML(r) {
		s.serveIndex(w, r)
		return
	}
	notFound(w, r)
}

func (s *SPA) serveFile(w http.ResponseWriter, r *http.Request, name string) bool {
	f, err := s.fsys.Open(name)
	if err != nil {
		return false
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() { // directories: no listings
		return false
	}
	rs, ok := f.(io.ReadSeeker)
	if !ok {
		return false
	}
	if strings.HasPrefix(name, assetsPrefix) {
		w.Header().Set("Cache-Control", cacheImmutable)
	} else {
		w.Header().Set("Cache-Control", cacheRevalidate)
	}
	http.ServeContent(w, r, name, st.ModTime(), rs)
	return true
}

func (s *SPA) serveIndex(w http.ResponseWriter, r *http.Request) {
	idx := s.currentIndex()
	if idx == nil {
		notFound(w, r)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "text/html; charset=utf-8")
	h.Set("Cache-Control", cacheRevalidate)
	h.Set("ETag", idx.etag)
	h.Set("Content-Security-Policy", idx.csp)
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
	h.Set("Permissions-Policy", permissions)
	h.Set("X-Frame-Options", "DENY")
	h.Set("Cross-Origin-Opener-Policy", "same-origin")
	http.ServeContent(w, r, indexName, idx.modTime, bytes.NewReader(idx.body))
}

// transportHeaders sets HSTS only when the request reached us over TLS, or a
// trusted proxy (TRUSTED_PROXY_CIDRS) says the client used https.
func (s *SPA) transportHeaders(w http.ResponseWriter, r *http.Request) {
	if r.TLS != nil || (s.ips.PeerTrusted(r) && strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")) {
		w.Header().Set("Strict-Transport-Security", hstsValue)
	}
}

func hasDotSegment(name string) bool {
	for seg := range strings.SplitSeq(name, "/") {
		if strings.HasPrefix(seg, ".") {
			return true
		}
	}
	return false
}

func acceptsHTML(r *http.Request) bool {
	return strings.Contains(strings.ToLower(r.Header.Get("Accept")), "text/html")
}

func notFound(w http.ResponseWriter, r *http.Request) {
	httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusNotFound, httpx.CodeNotFound, ""))
}
