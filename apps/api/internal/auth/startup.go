package auth

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/platform/config"
)

var ErrDevLoginInProduction = errors.New("refusing to start with APP_ENV=production: the database has a dev login function; use a database built only from db/migrations")

func RefuseDevLoginInProduction(ctx context.Context, pool *pgxpool.Pool, env config.Env) error {
	if env != config.EnvProduction {
		return nil
	}
	var found bool
	err := pool.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE starts_with(proname, 'auth_dev_login'))`).Scan(&found)
	if err != nil {
		return fmt.Errorf("check the database for dev login: %w", err)
	}
	if found {
		return ErrDevLoginInProduction
	}
	return nil
}
