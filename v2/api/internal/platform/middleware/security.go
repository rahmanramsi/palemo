package middleware

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

func BodyLimit(maxBytes int64) Middleware {
	return BodyLimitRoutes(maxBytes, nil, nil)
}

func BodyLimitRoutes(maxBytes int64, match func(*http.Request) string, routes map[string]int64) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			maxBytes := maxBytes
			if match != nil && len(routes) > 0 {
				if n, ok := routes[match(r)]; ok {
					maxBytes = n
				}
			}
			if r.ContentLength > maxBytes {
				httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge, "Request body is too large."))
				return
			}
			if r.Body != nil && r.Body != http.NoBody {
				r.Body = http.MaxBytesReader(w, r.Body, maxBytes)
			}
			next.ServeHTTP(w, r)
		})
	}
}

func CrossOrigin(trustedOrigins []string, cookielessServerToServerPatterns ...string) (Middleware, error) {
	cop := http.NewCrossOriginProtection()
	for _, p := range cookielessServerToServerPatterns {
		cop.AddInsecureBypassPattern(p)
	}
	for _, o := range trustedOrigins {
		if err := cop.AddTrustedOrigin(o); err != nil {
			return nil, fmt.Errorf("trusted origin %q: %w", o, err)
		}
	}
	cop.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		httpx.WriteProblem(w, r, httpx.NewProblem(http.StatusForbidden, httpx.CodeCrossOriginBlocked, "Cross-origin request rejected."))
	}))
	return func(next http.Handler) http.Handler { return cop.Handler(next) }, nil
}

func APISecurityHeaders() Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := w.Header()
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("Referrer-Policy", "no-referrer")
			h.Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
			h.Set("Cross-Origin-Resource-Policy", "same-origin")
			next.ServeHTTP(w, r)
		})
	}
}

func NoStore(prefixes ...string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			for _, p := range prefixes {
				if rest, ok := strings.CutPrefix(r.URL.Path, p); ok && (rest == "" || rest[0] == '/') {
					w.Header().Set("Cache-Control", "no-store")
					break
				}
			}
			next.ServeHTTP(w, r)
		})
	}
}
