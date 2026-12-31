package main

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"os"
	"regexp"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/api/internal/platform/config"
)

const tenantID = "0193f0d2-7a3c-7000-8000-00000000d000"

var journeyDatabase = regexp.MustCompile(`^palemo_journeys(_[a-z0-9]+)?$`)

//go:embed seed.sql
var seedSQL string

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "journeyseed:", err)
		os.Exit(1)
	}
}

func run() error {
	if env := config.Env(os.Getenv("APP_ENV")); env != config.EnvDevelopment && env != config.EnvTest {
		return errors.New("refusing to seed without APP_ENV=development or APP_ENV=test")
	}
	cfg, err := pgx.ParseConfig(os.Getenv("MIGRATE_DATABASE_URL"))
	if err != nil {
		return errors.New("MIGRATE_DATABASE_URL is missing or invalid")
	}
	if !journeyDatabase.MatchString(cfg.Database) {
		return fmt.Errorf("refusing to seed %q: only palemo_journeys and palemo_journeys_SUFFIX are allowed", cfg.Database)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	conn, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return errors.New("connect: cannot reach the database as the owner role")
	}
	defer conn.Close(ctx)
	if err := seed(ctx, conn); err != nil {
		return err
	}
	fmt.Println("journeyseed: journey data ready")
	return nil
}

func seed(ctx context.Context, conn *pgx.Conn) error {
	return pgx.BeginFunc(ctx, conn, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tenantID); err != nil {
			return fmt.Errorf("tenant: %w", err)
		}
		var ready bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM division_missions WHERE tenant_id = $1)`, tenantID).Scan(&ready); err != nil {
			return fmt.Errorf("development seed: %w", err)
		}
		if !ready {
			return errors.New("run internal/auth/devseed first")
		}
		if _, err := tx.Exec(ctx, seedSQL, pgx.QueryExecModeSimpleProtocol); err != nil {
			return fmt.Errorf("seed: %w", err)
		}
		return nil
	})
}
