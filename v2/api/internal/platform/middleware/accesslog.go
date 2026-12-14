package middleware

import (
	"log/slog"
	"net/http"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// AccessLog logs one line per request. It deliberately logs only the path
// (no query string) and no headers or bodies, so tokens, cookies and
// personal data never reach the log. request_id/tenant_id/actor_id are
// added by the logx handler from the context and the per-request
// reqctx.Info holder (filled by inner middleware); the matched route
// pattern is logged as "route" when known.
func AccessLog(logger *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			sw := wrap(w)
			next.ServeHTTP(sw, r)
			status := sw.status
			if status == 0 {
				status = http.StatusOK
			}
			level := slog.LevelInfo
			// A client that went away (499, or a cancelled context) is not a
			// server failure: INFO, not ERROR.
			if status >= 500 && !httpx.ClientGone(r) {
				level = slog.LevelError
			}
			attrs := []slog.Attr{
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", status),
				slog.Int64("bytes", sw.bytes),
				slog.Float64("duration_ms", float64(time.Since(start).Microseconds())/1000),
				slog.String("remote_addr", r.RemoteAddr),
			}
			if route := reqctx.InfoFrom(r.Context()).Route(); route != "" {
				attrs = append(attrs, slog.String("route", route))
			}
			logger.LogAttrs(r.Context(), level, "http request", attrs...)
		})
	}
}
