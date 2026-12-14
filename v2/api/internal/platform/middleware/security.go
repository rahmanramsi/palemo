package middleware

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// BodyLimit caps every request body at maxBytes via http.MaxBytesReader.
// Handlers decoding JSON apply a tighter per-route limit (httpx.DecodeJSON);
// exceeding either yields *http.MaxBytesError, mapped to 413 by httpx.
func BodyLimit(maxBytes int64) Middleware {
	return BodyLimitRoutes(maxBytes, nil, nil)
}

// BodyLimitRoutes is BodyLimit with per-route caps: a request whose mux
// pattern (match) is in routes gets that cap instead of maxBytes (e.g. the
// 50 MiB document upload; the per-operation limit still applies inside).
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

// CrossOrigin wires http.CrossOriginProtection (CSRF defence without tokens,
// PLAN K4/§2a). Non-safe cross-origin browser requests get a 403 problem.
// trustedOrigins are exact "scheme://host[:port]" values (e.g. the Vite dev
// server); bypassPatterns exempt exact server-to-server routes.
func CrossOrigin(trustedOrigins []string, bypassPatterns ...string) (Middleware, error) {
	cop := http.NewCrossOriginProtection()
	// Server-to-server endpoints authenticated by HMAC/JWT (no cookies), e.g.
	// "POST /webhooks/ecopa", "POST /oidc/backchannel-logout" (ECOPA.md §3).
	for _, p := range bypassPatterns {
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

// APISecurityHeaders sets conservative headers for JSON API responses.
// The SPA handler (phase 1b) sets its own CSP for HTML.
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

// NoStore sets Cache-Control: no-store on every response whose path is under
// one of prefixes (PLAN §2c: all of /api/v1, errors included). It is set
// before the handler runs so 404/405/413/403 problems carry it too. A prefix
// "/api/v1" matches "/api/v1" and "/api/v1/…", not "/api/v10".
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
