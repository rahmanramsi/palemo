package middleware

import (
	"net/http"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// RequestIDHeader is echoed on every response.
const RequestIDHeader = "X-Request-Id"

const maxInboundRequestIDLen = 64

// RequestID always generates a UUIDv7 request ID and ignores any inbound
// X-Request-Id (no proxy is trusted). Use RequestIDTrusting to accept IDs set
// by a trusted reverse proxy.
func RequestID() Middleware { return RequestIDTrusting(nil) }

// RequestIDTrusting accepts an inbound X-Request-Id only when the immediate
// peer is a trusted proxy (proxies.PeerTrusted; TRUSTED_PROXY_CIDRS) and the
// value is a short token of [A-Za-z0-9._-] (max 64 chars); otherwise it
// generates a UUIDv7, so clients cannot forge IDs that appear in logs and
// audit rows. The ID is stored in the context (logs, problem bodies, audit)
// and always echoed. It also places the mutable per-request reqctx.Info
// holder in the context (tenant/actor/route for the access and panic logs).
// proxies may be nil (trust none).
func RequestIDTrusting(proxies *clientip.Resolver) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			id := ""
			if proxies.PeerTrusted(r) {
				id = r.Header.Get(RequestIDHeader)
			}
			if !validRequestID(id) {
				id = uuid.NewV7().String()
			}
			w.Header().Set(RequestIDHeader, id)
			ctx, _ := reqctx.WithInfo(reqctx.WithRequestID(r.Context(), id))
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func validRequestID(s string) bool {
	if s == "" || len(s) > maxInboundRequestIDLen {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c >= 'a' && c <= 'z', c >= 'A' && c <= 'Z', c >= '0' && c <= '9', c == '-', c == '_', c == '.':
		default:
			return false
		}
	}
	return true
}

// RecordRoute stores the route pattern that will serve the request (pattern
// returns "" when none matches) in the per-request reqctx.Info holder, so the
// access and panic logs can aggregate by route. Place it after
// RequestIDTrusting.
func RecordRoute(pattern func(*http.Request) string) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if info := reqctx.InfoFrom(r.Context()); info != nil {
				info.SetRoute(pattern(r))
			}
			next.ServeHTTP(w, r)
		})
	}
}
