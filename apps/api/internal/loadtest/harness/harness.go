package harness

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/collab"
	ecopaconfig "github.com/palemo/palemo/api/internal/ecopa/config"
	"github.com/palemo/palemo/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/api/internal/files"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/config"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/jobs"
	"github.com/palemo/palemo/api/internal/server"
)

const maxBodyBytes = 1 << 20

func Pool(ctx context.Context, url string, tracer pgx.QueryTracer, notice func(*pgconn.PgConn, *pgconn.Notice)) (*pgxpool.Pool, error) {
	c, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, fmt.Errorf("harness: invalid connection string")
	}
	c.MaxConns = 4
	db.PlanPerParameters(c.ConnConfig)
	c.ConnConfig.Tracer = tracer
	c.ConnConfig.OnNotice = notice
	return pgxpool.NewWithConfig(ctx, c)
}

func Handler(ctx context.Context, pool *pgxpool.Pool, store objectstore.Store) (http.Handler, error) {
	logger := slog.New(slog.DiscardHandler)
	registry := jobs.NewRegistry()
	collab.Register(registry, collab.WorkerDeps{Pool: pool, Logger: logger})
	reconcile.Register(registry, reconcile.Deps{Pool: pool, Logger: logger})
	client, err := jobs.Start(ctx, pool, registry, jobs.Options{Logger: logger})
	if err != nil {
		return nil, err
	}
	sessions := auth.NewService(pool, auth.DefaultConfig, logger)
	idem := &idempotency.Service{Pool: pool, Logger: logger}
	ecopa := ecopaconfig.NewStore(pool, nil)
	deps := &handlers.Deps{
		Pool: pool, Logger: logger, Config: &config.Config{Env: config.EnvTest}, Sessions: sessions, Idempotency: idem, ObjectStore: store,
		Files: &files.Service{Store: store, Jobs: client, Logger: logger}, Events: collab.River{Client: client},
		EcopaProfileURL: ecopa.ProfileURL, Ecopa: &handlers.EcopaDeps{Config: ecopa, Jobs: client},
	}
	return server.NewHandler(server.Options{Logger: logger, DB: pool, MaxBodyBytes: maxBodyBytes, API: handlers.New(deps), Sessions: sessions, Idempotency: idem})
}
