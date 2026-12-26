package main

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/collab"
	"github.com/palemo/palemo/v2/api/internal/ecopa/cli"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/maintenance"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/files"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/knowledge"
	"github.com/palemo/palemo/v2/api/internal/objectives"
	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/health"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/logx"
	"github.com/palemo/palemo/v2/api/internal/platform/middleware"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/v2/api/internal/realtime"
	"github.com/palemo/palemo/v2/api/internal/server"
	"github.com/palemo/palemo/v2/api/internal/tasks"
	"github.com/palemo/palemo/v2/api/internal/web"
)

const (
	runningJobsGracefulStopTimeout                   = 10 * time.Second
	expiredSessionsAndIdempotencyKeysCleanupInterval = 10 * time.Minute
)

func main() {
	if len(os.Args) > 1 && os.Args[1] == "ecopa" {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		code := cli.Main(ctx, os.Args[2:], cli.IO{Stdin: os.Stdin, Stdout: os.Stdout, Stderr: os.Stderr, Getenv: os.Getenv})
		stop()
		os.Exit(code)
	}
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "palemo-api:", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	sessCfg, err := auth.LoadConfig(os.Getenv)
	if err != nil {
		return err
	}
	if cfg.ObjectStore, err = config.LoadObjectStore(os.Getenv, cfg.Env); err != nil {
		return err
	}
	if cfg.Upload, err = config.LoadUpload(os.Getenv); err != nil {
		return err
	}
	logger := logx.New(os.Stdout, cfg.LogLevel)
	slog.SetDefault(logger)
	if err := web.CheckDocumentEditor(cfg.CanvasEditorDir); err != nil {
		if cfg.Env != config.EnvDevelopment {
			return fmt.Errorf("the document editor must be installed in PALEMO_CANVAS_EDITOR_DIR: %w", err)
		}
		logger.Warn("document editor not installed; "+web.DocumentEditorPrefix+"/ answers 404 (run web/scripts/canvas-editor/install.sh)",
			slog.String("error", err.Error()))
	}

	ctx, restoreDefaultSignalHandling := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer restoreDefaultSignalHandling()

	pool, err := db.NewPool(ctx, db.PoolConfig{
		URL:                cfg.DatabaseURL,
		MaxConns:           cfg.DBMaxConns,
		StatementTimeout:   cfg.DBStatementTO,
		LockTimeout:        cfg.DBLockTO,
		TransactionTimeout: cfg.DBTransactionTO,
		IdleInTxTimeout:    cfg.DBIdleInTxTO,
		ConnectTimeout:     cfg.DBConnectTO,
	})
	if err != nil {
		return err
	}
	defer pool.Close()

	store, err := objectstore.New(cfg.ObjectStore)
	if err != nil {
		return err
	}
	owner, err := knowledge.DeploymentOwner(ctx, pool)
	if err != nil {
		return err
	}
	store.SetOwner(owner)
	if err := ensureBucket(ctx, store, cfg.ObjectStore.CreateBucket); err != nil {
		if !errors.Is(err, objectstore.ErrUnavailable) && !errors.Is(err, context.DeadlineExceeded) {
			return fmt.Errorf("object store: %w", err)
		}
		logger.Warn("object store unreachable at start; knowledge document requests fail until it answers",
			slog.String("error", err.Error()))
		go retryEnsureBucket(ctx, store, cfg.ObjectStore.CreateBucket, logger)
	}

	readiness := &health.Readiness{}
	ips := clientip.New(cfg.TrustedProxyCIDRs)
	limiter := ratelimit.New(ratelimit.Options{})
	sessCfg.Cookies = cookies.New(cfg.LocalInsecureCookies)
	if cfg.LocalInsecureCookies {
		logger.Warn("local insecure cookie mode: APP_ENV=development with an http PALEMO_PUBLIC_ORIGIN; "+
			"session, OIDC binding and onboarding cookies have no __Host- prefix and no Secure attribute "+
			"(Safari/WebKit does not store Secure cookies on http://localhost). Never use this outside local development.",
			slog.String("session_cookie", sessCfg.Cookies.Name(cookies.Session)))
	}
	sessions := auth.NewService(pool, sessCfg, logger)
	idem := &idempotency.Service{Pool: pool, Logger: logger}

	ecopaStore := ecopaconfig.NewStore(pool, cfg.SecretKeys)
	if err := ecopaStore.CheckKeys(ctx); err != nil {
		return err
	}
	rp := oidcrp.New(oidcrp.Options{
		Config: ecopaStore, PublicOrigin: cfg.PublicOrigin, AllowInsecureHTTP: cfg.EcopaAllowInsecureHTTP,
		PKCE: cfg.OIDCPKCE, Logger: logger,
	})
	reg := jobs.NewRegistry()
	maintenance.Register(reg, maintenance.Deps{Pool: pool, Logger: logger, Config: ecopaStore})
	reconcile.Register(reg, reconcile.Deps{Pool: pool, Logger: logger, Config: ecopaStore})
	collab.Register(reg, collab.WorkerDeps{Pool: pool, Logger: logger})
	tasks.RegisterRecurring(reg, tasks.RecurringDeps{Pool: pool, Logger: logger})
	if cfg.ObjectStore.OrphanCleanup {
		knowledge.RegisterOrphanCleanup(reg, knowledge.OrphanDeps{Pool: pool, Store: store, Owner: owner, Logger: logger})
	}
	files.Register(reg, files.WorkerDeps{Pool: pool, Store: store, Owner: owner, ClamdAddr: cfg.Upload.ClamdAddr,
		OrphanCleanup: cfg.ObjectStore.OrphanCleanup, Logger: logger, OnBlocked: blockStoredFile})
	riverStartContextSIGTERMCannotAbort := context.WithoutCancel(ctx)
	jobClient, err := jobs.Start(riverStartContextSIGTERMCannotAbort, pool, reg, jobs.Options{Run: cfg.JobsEnabled, Logger: logger})
	if err != nil {
		return err
	}
	defer func() {
		stopCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), runningJobsGracefulStopTimeout)
		defer cancel()
		if err := jobs.Stop(stopCtx, jobClient, reg.Running()); err != nil {
			logger.Warn("background jobs did not stop cleanly", slog.String("error", err.Error()))
		}
	}()

	deps := &handlers.Deps{
		Pool: pool, Logger: logger, Config: cfg, Sessions: sessions,
		Idempotency: idem, Limiter: limiter, ClientIP: ips, ObjectStore: store, Events: collab.River{Client: jobClient},
		Files:           &files.Service{Store: store, Limits: cfg.Upload, Jobs: jobClient, Logger: logger},
		EcopaProfileURL: ecopaStore.ProfileURL,
		Ecopa:           &handlers.EcopaDeps{Config: ecopaStore, RP: rp, Jobs: jobClient},
	}
	api := handlers.New(deps)
	if auth.DevLoginCompiled {
		logger.Warn("dev login compiled in (build tag devlogin); enabled only when APP_ENV=development",
			slog.Bool("enabled", cfg.Env == config.EnvDevelopment))
	}
	hub := realtime.NewHub()
	handler, err := server.NewHandler(server.Options{
		Logger:         logger,
		DB:             health.PoolPinger{Pool: pool},
		Readiness:      readiness,
		TrustedOrigins: cfg.TrustedOrigins,
		MaxBodyBytes:   cfg.MaxBodyBytes,
		UploadMaxBytes: cfg.Upload.MaxBytes,
		HandlerTimeout: cfg.HandlerTimeout,
		RouteTimeouts: middleware.ExpensiveRoutes(server.APIBasePath,
			"GET /dashboard/overview", "GET /dashboard/divisions/{division_id}",
			"GET /dashboard/workload"),
		API:         api,
		EcopaRoot:   handlers.NewEcopaRoot(deps),
		Sessions:    sessions,
		Idempotency: idem,
		ClientIP:    ips,
		Limiter:     limiter,
		Stream:      realtime.NewStream(hub, sessions, logger),

		CanvasEditorDir: cfg.CanvasEditorDir,
	})
	if err != nil {
		return err
	}

	cleanupCtx, stopCleanup := context.WithCancel(context.WithoutCancel(ctx))
	defer stopCleanup()
	go sessions.Cleanup(cleanupCtx, expiredSessionsAndIdempotencyKeysCleanupInterval)
	go (&realtime.Listener{Pool: pool, Hub: hub, Logger: logger}).Run(cleanupCtx)

	srv := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           handler,
		ReadHeaderTimeout: cfg.ReadHeaderTO,
		ReadTimeout:       cfg.ReadTO,
		WriteTimeout:      cfg.WriteTO,
		IdleTimeout:       cfg.IdleTO,
		MaxHeaderBytes:    64 << 10,
		ErrorLog:          slog.NewLogLogger(logger.Handler(), slog.LevelWarn),
	}
	srv.RegisterOnShutdown(hub.CloseAll)

	serveErr := make(chan error, 1)
	go func() {
		logger.Info("http server starting", slog.Any("config", cfg))
		serveErr <- srv.ListenAndServe()
	}()

	select {
	case err := <-serveErr:
		if !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("http server: %w", err)
		}
		return nil
	case <-ctx.Done():
	}

	restoreDefaultSignalHandling()
	readiness.SetShuttingDown()
	logger.Info("shutdown signal received; readyz now 503",
		slog.Duration("drain_delay", cfg.ShutdownDrainDelay), slog.Duration("timeout", cfg.ShutdownTimeout))
	if cfg.ShutdownDrainDelay > 0 {
		select {
		case <-time.After(cfg.ShutdownDrainDelay):
		case err := <-serveErr:
			if !errors.Is(err, http.ErrServerClosed) {
				return fmt.Errorf("http server: %w", err)
			}
			return nil
		}
	}
	logger.Info("draining connections")
	shutdownCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), cfg.ShutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("graceful shutdown: %w", err)
	}
	logger.Info("http server stopped; stopping background jobs, then closing database pool")
	return nil
}

const (
	bucketCheckTimeout = 10 * time.Second
	bucketRetryEvery   = 30 * time.Second
)

func ensureBucket(ctx context.Context, store *objectstore.S3, create bool) error {
	cctx, cancel := context.WithTimeout(ctx, bucketCheckTimeout)
	defer cancel()
	return store.EnsureBucket(cctx, create)
}

func retryEnsureBucket(ctx context.Context, store *objectstore.S3, create bool, logger *slog.Logger) {
	t := time.NewTicker(bucketRetryEvery)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
		err := ensureBucket(ctx, store, create)
		if err == nil {
			logger.Info("object store reachable; bucket checked")
			return
		}
		if !errors.Is(err, objectstore.ErrUnavailable) && !errors.Is(err, context.DeadlineExceeded) {
			logger.Error("object store bucket check failed; knowledge documents are unavailable", slog.String("error", err.Error()))
			return
		}
	}
}

func blockStoredFile(ctx context.Context, tx pgx.Tx, tenantID, fileID uuid.UUID, purpose string) error {
	switch purpose {
	case files.PurposeTaskAttachment:
		return collab.BlockAttachment(ctx, tx, tenantID, fileID)
	case files.PurposeKpiEvidence:
		return objectives.BlockEvidence(ctx, tx, tenantID, fileID)
	}
	return nil
}
