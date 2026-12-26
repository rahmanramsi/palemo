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

const DefaultDir = "../web/dist"

const EnvDir = "WEB_DIST_DIR"

const (
	indexName       = "index.html"
	assetsPrefix    = "assets/"
	cacheImmutable  = "public, max-age=31536000, immutable"
	cacheRevalidate = "no-cache"
	hstsValue       = "max-age=31536000"
	permissions     = "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()"
)

type Options struct {
	Dir       string
	Logger    *slog.Logger
	ClientIP  *clientip.Resolver
	APIPrefix string
	Reserved  []string
}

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

type SPA struct {
	logger *slog.Logger
	ips    *clientip.Resolver
	fsys   fs.FS

	mu    sync.RWMutex
	index *indexFile
}

type indexFile struct {
	body    []byte
	modTime time.Time
	etag    string
	csp     string
}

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

var spaPolicyAfterScript = []string{
	"style-src 'self'",
	"img-src 'self'",
	"font-src 'self'",
	"connect-src 'self'",
	"manifest-src 'self'",
	"worker-src 'self'",
	"object-src 'none'",
	"base-uri 'none'",
	"frame-ancestors 'none'",
	"form-action 'self'",
}

func buildCSP(scriptHashes []string) string {
	script := "script-src 'self'"
	if len(scriptHashes) > 0 {
		script += " " + strings.Join(scriptHashes, " ")
	}
	return strings.Join(append([]string{"default-src 'self'", script}, spaPolicyAfterScript...), "; ")
}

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
	w.Header().Add("Vary", "Accept")
	missingAssetMustFailNotGetHTML := strings.HasPrefix(name+"/", assetsPrefix)
	if !missingAssetMustFailNotGetHTML && acceptsHTML(r) {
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
	if err != nil || !st.Mode().IsRegular() {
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
