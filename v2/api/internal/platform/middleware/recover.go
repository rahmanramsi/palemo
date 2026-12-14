package middleware

import (
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Recover converts a handler panic into a 500 problem response. The panic
// value and stack are logged server-side only; the client sees a generic
// message. http.ErrAbortHandler is re-panicked to keep its semantics.
func Recover(logger *slog.Logger) Middleware {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			sw := wrap(w)
			defer func() { //nolint:contextcheck // false positive: r (and its context) is passed to WriteProblem; triggered by r.WithContext in Deadline
				v := recover()
				if v == nil {
					return
				}
				if v == http.ErrAbortHandler { //nolint:errorlint // sentinel panic value, compared by identity as net/http does
					panic(v)
				}
				attrs := []any{
					slog.String("panic", fmt.Sprint(v)),
					slog.String("stack", string(debug.Stack())),
				}
				if route := reqctx.InfoFrom(r.Context()).Route(); route != "" {
					attrs = append(attrs, slog.String("route", route))
				}
				logger.ErrorContext(r.Context(), "panic recovered", attrs...)
				if sw.wroteHeader {
					// Response already started: nothing safe to send; abort the connection.
					panic(http.ErrAbortHandler)
				}
				httpx.WriteProblem(sw, r, httpx.NewProblem(http.StatusInternalServerError, httpx.CodeInternal, "An unexpected error occurred."))
			}()
			next.ServeHTTP(sw, r)
		})
	}
}
