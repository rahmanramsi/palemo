package middleware

import (
	"net/http"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

const RequestIDHeader = "X-Request-Id"

const maxInboundRequestIDLen = 64

func RequestID() Middleware { return RequestIDTrusting(nil) }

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
