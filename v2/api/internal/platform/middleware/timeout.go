package middleware

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Deadline gives every request a context deadline (PLAN §2c: 10 s default).
// Handlers and the database layer observe it through r.Context(); an expired
// deadline surfaces as context.DeadlineExceeded (or a cancelled query) and is
// mapped to 503 `timeout` by httpx.WriteError. It does not buffer or hijack
// the response (unlike http.TimeoutHandler).
//
// override is the hook for slower routes (e.g. 20 s for dashboard/audit,
// keyed by mux pattern): it returns the route's timeout and true, or false to
// use def. It may be nil.
func Deadline(def time.Duration, override func(*http.Request) (time.Duration, bool)) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			d := def
			if override != nil {
				if o, ok := override(r); ok {
					d = o
				}
			}
			if d <= 0 {
				next.ServeHTTP(w, r)
				return
			}
			ctx, cancel := context.WithTimeout(r.Context(), d)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// Route deadlines (PLAN §2c).
const (
	DefaultRouteTimeout   = 10 * time.Second
	ExpensiveRouteTimeout = 20 * time.Second
)

// RouteTimeouts is a declarative per-route deadline table keyed by mux
// pattern exactly as registered ("GET /api/v1/dashboard/overview"); routes
// not listed use the default. Pass it as server.Options.RouteTimeouts, which
// feeds Deadline's override through Router.Pattern.
type RouteTimeouts map[string]time.Duration

// ExpensiveRoutes returns a table giving each pattern ExpensiveRouteTimeout.
// Patterns are "METHOD /path" relative to basePath, e.g.
// ExpensiveRoutes("/api/v1", "GET /dashboard/overview").
func ExpensiveRoutes(basePath string, patterns ...string) RouteTimeouts {
	t := make(RouteTimeouts, len(patterns))
	for _, p := range patterns {
		method, path, ok := strings.Cut(p, " ")
		if !ok {
			t[p] = ExpensiveRouteTimeout // let Validate report it
			continue
		}
		t[method+" "+basePath+path] = ExpensiveRouteTimeout
	}
	return t
}

// Validate reports table entries that match no registered pattern (typos
// would otherwise silently fall back to the default). Call it with
// httpx.Router.Patterns() after all routes are registered.
func (t RouteTimeouts) Validate(registered []string) error {
	known := make(map[string]bool, len(registered))
	for _, p := range registered {
		known[p] = true
	}
	var errs []error
	for p, d := range t {
		if !known[p] {
			errs = append(errs, fmt.Errorf("route timeout for unregistered pattern %q", p))
		}
		if d <= 0 {
			errs = append(errs, fmt.Errorf("route timeout for %q must be positive", p))
		}
	}
	return errors.Join(errs...)
}
