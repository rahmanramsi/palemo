package httpx

import (
	"net/http"
)

// Router wraps http.ServeMux (Go 1.22+ patterns) so unmatched routes and
// method mismatches answer with problem+json instead of text/plain.
// It satisfies the ServeMux interface used by oapi-codegen's std-http-server
// output (HandleFunc + ServeHTTP).
type Router struct {
	mux      *http.ServeMux
	patterns []string
}

// NewRouter returns an empty Router.
func NewRouter() *Router { return &Router{mux: http.NewServeMux()} }

// Handle registers h for pattern.
func (rt *Router) Handle(pattern string, h http.Handler) {
	rt.mux.Handle(pattern, h)
	rt.patterns = append(rt.patterns, pattern)
}

// HandleFunc registers f for pattern.
func (rt *Router) HandleFunc(pattern string, f func(http.ResponseWriter, *http.Request)) {
	rt.mux.HandleFunc(pattern, f)
	rt.patterns = append(rt.patterns, pattern)
}

// Patterns returns every registered pattern in registration order (used by
// the route ↔ OpenAPI parity test).
func (rt *Router) Patterns() []string { return append([]string(nil), rt.patterns...) }

// Pattern returns the pattern that would serve r ("" when none matches).
// Middleware outside the router uses it for per-route policy (e.g. deadlines).
func (rt *Router) Pattern(r *http.Request) string {
	_, pattern := rt.mux.Handler(r)
	return pattern
}

func (rt *Router) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h, pattern := rt.mux.Handler(r)
	if pattern != "" {
		rt.mux.ServeHTTP(w, r) // ServeHTTP sets PathValue wildcards
		return
	}
	// No pattern: the mux would answer 404, 405 (with Allow) or a redirect.
	// Capture its status/headers and replace the text body with a problem.
	cw := &captureWriter{header: http.Header{}}
	h.ServeHTTP(cw, r)
	switch cw.status {
	case http.StatusNotFound:
		WriteProblem(w, r, NewProblem(http.StatusNotFound, CodeNotFound, ""))
	case http.StatusMethodNotAllowed:
		if allow := cw.header.Get("Allow"); allow != "" {
			w.Header().Set("Allow", allow)
		}
		WriteProblem(w, r, NewProblem(http.StatusMethodNotAllowed, CodeMethodNotAllowed, ""))
	default:
		// Redirects (e.g. path cleaning, trailing slash): replay as-is, no body.
		for k, v := range cw.header {
			if k == "Location" || k == "Allow" {
				w.Header()[k] = v
			}
		}
		if cw.status == 0 {
			cw.status = http.StatusOK
		}
		w.WriteHeader(cw.status)
	}
}

type captureWriter struct {
	header http.Header
	status int
}

func (c *captureWriter) Header() http.Header { return c.header }
func (c *captureWriter) Write(b []byte) (int, error) {
	if c.status == 0 {
		c.status = http.StatusOK
	}
	return len(b), nil
}
func (c *captureWriter) WriteHeader(code int) {
	if c.status == 0 {
		c.status = code
	}
}
