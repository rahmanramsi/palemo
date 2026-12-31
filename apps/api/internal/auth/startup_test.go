package auth_test

import (
	"errors"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/auth/devlogindb"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/testdb"
)

func TestProductionRefusesToStartWithDevLoginInAnySchema(t *testing.T) {
	t.Parallel()
	d := testdb.New(t)
	ctx := t.Context()

	if err := auth.RefuseDevLoginInProduction(ctx, d.App, config.EnvProduction); err != nil {
		t.Fatalf("database built only from migrations: %v", err)
	}

	install := func(env config.Env) error {
		return pgx.BeginFunc(ctx, d.Owner, func(tx pgx.Tx) error { return devlogindb.Install(ctx, tx, env) })
	}
	for _, env := range []config.Env{config.EnvProduction, ""} {
		if err := install(env); !errors.Is(err, devlogindb.ErrNotDevelopment) {
			t.Errorf("install with APP_ENV=%q: %v, want ErrNotDevelopment", env, err)
		}
	}
	for range 2 {
		if err := install(config.EnvDevelopment); err != nil {
			t.Fatalf("install in development: %v", err)
		}
	}
	for env, want := range map[config.Env]error{
		config.EnvProduction:  auth.ErrDevLoginInProduction,
		config.EnvDevelopment: nil,
		config.EnvTest:        nil,
	} {
		if err := auth.RefuseDevLoginInProduction(ctx, d.App, env); !errors.Is(err, want) {
			t.Errorf("APP_ENV=%s with dev login installed: %v, want %v", env, err, want)
		}
	}

	if _, err := d.Owner.Exec(ctx, `CREATE SCHEMA elsewhere; ALTER FUNCTION auth_dev_login_lookup(text) SET SCHEMA elsewhere`, pgx.QueryExecModeSimpleProtocol); err != nil {
		t.Fatal(err)
	}
	if err := auth.RefuseDevLoginInProduction(ctx, d.App, config.EnvProduction); !errors.Is(err, auth.ErrDevLoginInProduction) {
		t.Errorf("dev login in another schema: %v, want ErrDevLoginInProduction", err)
	}

	d.App.Close()
	if err := auth.RefuseDevLoginInProduction(ctx, d.App, config.EnvProduction); err == nil {
		t.Error("an unreadable catalogue lets production start")
	}
}
