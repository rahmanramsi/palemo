package server_test

import (
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/auth/devlogindb"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/server"
)

func devLoginStatus(t *testing.T, env config.Env, email string) (*fixture, int, string) {
	t.Helper()
	f := newFixture(t)
	if err := pgx.BeginFunc(t.Context(), f.db.Owner, func(tx pgx.Tx) error {
		return devlogindb.Install(t.Context(), tx, config.EnvTest)
	}); err != nil {
		t.Fatal(err)
	}
	d := f.deps()
	d.Config = &config.Config{Env: env}
	h := f.handler(t, handlers.New(d), server.Options{})
	w := do(h, req(http.MethodPost, "/api/v1/auth/dev-login", "", `{"email":"`+email+`"}`))
	return f, w.Code, w.Body.String()
}
