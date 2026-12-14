package httpx_test

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5/pgconn"

	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
)

// Timeout errors map to retryable problems with Retry-After and never leak
// the Postgres message or SQL (PLAN §2c).
func TestTimeoutErrorMapping(t *testing.T) {
	const secret = "SELECT * FROM users WHERE email = 'x'"
	pg := func(code string) error {
		return fmt.Errorf("list: %w", &pgconn.PgError{Code: code, Message: secret, InternalQuery: secret})
	}
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{fmt.Errorf("q: %w", context.DeadlineExceeded), http.StatusServiceUnavailable, httpx.CodeTimeout},
		{pg("57014"), http.StatusServiceUnavailable, httpx.CodeQueryTimeout},
		{pg("25P03"), http.StatusServiceUnavailable, httpx.CodeTransactionTimeout},
		{pg("25P04"), http.StatusServiceUnavailable, httpx.CodeTransactionTimeout},
		{pg("55P03"), http.StatusConflict, httpx.CodeLockTimeout},
		{pg("40P01"), http.StatusConflict, httpx.CodeLockTimeout},
		{pg("40001"), http.StatusConflict, httpx.CodeLockTimeout},
	} {
		w := httptest.NewRecorder()
		httpx.WriteError(w, httptest.NewRequest(http.MethodGet, "/", nil), nil, tc.err)
		if w.Code != tc.status || !strings.Contains(w.Body.String(), `"code":"`+tc.code+`"`) {
			t.Errorf("%v: got %d %s, want %d %s", tc.err, w.Code, w.Body, tc.status, tc.code)
		}
		if w.Header().Get("Retry-After") == "" {
			t.Errorf("%v: Retry-After missing", tc.err)
		}
		if strings.Contains(w.Body.String(), "SELECT") || strings.Contains(w.Body.String(), "users") {
			t.Errorf("%v: body leaks SQL: %s", tc.err, w.Body)
		}
	}
}
