//go:build !devlogin

package server_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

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
