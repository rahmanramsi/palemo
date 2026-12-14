//go:build !devlogin

package server_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

// Production build (no devlogin tag): the dev login is not compiled in and
// answers 404 even with APP_ENV=development and a valid email. The binary
// symbol check is TestProductionBinaryHasNoDevLogin (internal/securitytest);
// `make test-devlogin` runs the tagged counterpart.
func TestDevLoginAbsentFromUntaggedBuild(t *testing.T) {
	t.Parallel()
	if auth.DevLoginCompiled {
		t.Fatal("auth.DevLoginCompiled = true in a build without the devlogin tag")
	}
	_, code, body := devLoginStatus(t, config.EnvDevelopment, "admin@example.test")
	if code != http.StatusNotFound {
		t.Fatalf("dev-login (untagged, APP_ENV=development) = %d %s, want 404", code, body)
	}
}
