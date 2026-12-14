//go:build devlogin

package server_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

// Tagged build (`make run`): the dev login works only with
// APP_ENV=development; production and test answer 404 (fail closed, no
// session created). Run with `make test-devlogin`.
func TestDevLoginTaggedOnlyInDevelopment(t *testing.T) {
	t.Parallel()
	if !auth.DevLoginCompiled {
		t.Fatal("auth.DevLoginCompiled = false with the devlogin tag")
	}
	for _, env := range []config.Env{config.EnvProduction, config.EnvTest} {
		f, code, body := devLoginStatus(t, env, "admin@example.test")
		if code != http.StatusNotFound {
			t.Errorf("dev-login (tagged, APP_ENV=%s) = %d %s, want 404", env, code, body)
		}
		// The fixture has one session (its own login); none was added.
		var n int
		if err := f.db.Owner.QueryRow(t.Context(), `SELECT count(*) FROM sessions`).Scan(&n); err != nil || n != 1 {
			t.Errorf("APP_ENV=%s: sessions = %d (err %v), want 1", env, n, err)
		}
	}
	// Control: development + known email logs in.
	if _, code, body := devLoginStatus(t, config.EnvDevelopment, "admin@example.test"); code != http.StatusOK || !strings.Contains(body, `"role":"admin"`) {
		t.Errorf("dev-login (tagged, development) = %d %s, want 200 admin", code, body)
	}
}
