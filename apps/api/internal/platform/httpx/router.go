package httpx

import (
	"net/http"
)

type Router struct {
	mux      *http.ServeMux
	patterns []string
}

func NewRouter() *Router { return &Router{mux: http.NewServeMux()} }

func (rt *Router) Handle(pattern string, h http.Handler) {
	rt.mux.Handle(pattern, h)
	rt.patterns = append(rt.patterns, pattern)
}

func (rt *Router) HandleFunc(pattern string, f func(http.ResponseWriter, *http.Request)) {
	rt.mux.HandleFunc(pattern, f)
	rt.patterns = append(rt.patterns, pattern)
}

func (rt *Router) Patterns() []string { return append([]string(nil), rt.patterns...) }

func (rt *Router) Pattern(r *http.Request) string {
	_, pattern := rt.mux.Handler(r)
	return pattern
}

func (rt *Router) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	unmatchedFallback, pattern := rt.mux.Handler(r)
	if pattern != "" {
		rt.mux.ServeHTTP(w, r)
		return
	}
	cw := &captureWriter{header: http.Header{}}
	unmatchedFallback.ServeHTTP(cw, r)
	switch cw.status {
	case http.StatusNotFound:
		WriteProblem(w, r, NewProblem(http.StatusNotFound, CodeNotFound, ""))
	case http.StatusMethodNotAllowed:
		if allow := cw.header.Get("Allow"); allow != "" {
			w.Header().Set("Allow", allow)
		}
		WriteProblem(w, r, NewProblem(http.StatusMethodNotAllowed, CodeMethodNotAllowed, ""))
	default:
		replayRedirectWithoutBody(w, cw)
	}
}

func replayRedirectWithoutBody(w http.ResponseWriter, cw *captureWriter) {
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
