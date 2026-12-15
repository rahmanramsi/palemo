package server_test

import (
	"net/http"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func devLoginStatus(t *testing.T, env config.Env, email string) (*fixture, int, string) {
	t.Helper()
	f := newFixture(t)
	if _, err := f.db.Owner.Exec(t.Context(), auth.DevLoginGrantSQL); err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Config = &config.Config{Env: env}
	h := f.handler(t, handlers.New(d), server.Options{})
	w := do(h, req(http.MethodPost, "/api/v1/auth/dev-login", "", `{"email":"`+email+`"}`))
	return f, w.Code, w.Body.String()
}
