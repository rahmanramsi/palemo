package devlogindb

import (
	"context"
	_ "embed"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/config"
)

//go:embed dev_login.sql
var SQL string

var ErrNotDevelopment = errors.New("dev login is installed only with APP_ENV=development or APP_ENV=test")

func Install(ctx context.Context, tx pgx.Tx, env config.Env) error {
	if env != config.EnvDevelopment && env != config.EnvTest {
		return ErrNotDevelopment
	}
	if _, err := tx.Exec(ctx, SQL, pgx.QueryExecModeSimpleProtocol); err != nil {
		return fmt.Errorf("install dev login lookup: %w", err)
	}
	return nil
}
