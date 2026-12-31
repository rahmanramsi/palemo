package middleware

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
)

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

const (
	DefaultRouteTimeout   = 10 * time.Second
	ExpensiveRouteTimeout = 20 * time.Second
)

type RouteTimeouts map[string]time.Duration

func ExpensiveRoutes(basePath string, patterns ...string) RouteTimeouts {
	t := make(RouteTimeouts, len(patterns))
	for _, p := range patterns {
		method, path, ok := strings.Cut(p, " ")
		if !ok {
			malformedPatternLeftForValidate := p
			t[malformedPatternLeftForValidate] = ExpensiveRouteTimeout
			continue
		}
		t[method+" "+basePath+path] = ExpensiveRouteTimeout
	}
	return t
}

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
