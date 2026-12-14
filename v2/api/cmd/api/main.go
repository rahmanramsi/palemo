// Command api is the Palemo v2 HTTP API (composition root).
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

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/ecopa/cli"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/maintenance"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/ecopa/reconcile"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/health"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
	"github.com/palemo/palemo/v2/api/internal/platform/logx"
	"github.com/palemo/palemo/v2/api/internal/platform/middleware"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/v2/api/internal/server"
)

func main() {
	// Operator subcommands (ECOPA.md §4): `palemo-api ecopa <cmd> …` runs
	// against the owner DSN and exits; no HTTP server is started.
	if len(os.Args) > 1 && os.Args[1] == "ecopa" {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		code := cli.Main(ctx, os.Args[2:], cli.IO{Stdin: os.Stdin, Stdout: os.Stdout, Stderr: os.Stderr, Getenv: os.Getenv})
		stop()
		os.Exit(code)
	}
	if err := run(); err != nil {
		// Config errors never contain secret values (see config.Load).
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
	logger := logx.New(os.Stdout, cfg.LogLevel)
	slog.SetDefault(logger)

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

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
	defer pool.Close() // last: after the HTTP server has drained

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

	// Phase 8 (Ecopa) services and River background jobs.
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
	// River gets a context that SIGTERM does not cancel: cancelling the
	// Start context is River's abrupt stop (running jobs are cancelled).
	// Shutdown order: HTTP drain → deferred graceful jobs.Stop → pool.Close.
	jobClient, err := jobs.Start(context.WithoutCancel(ctx), pool, reg, jobs.Options{Run: cfg.JobsEnabled, Logger: logger})
	if err != nil {
		return err
	}
	defer func() {
		stopCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		if err := jobs.Stop(stopCtx, jobClient, reg.Running()); err != nil {
			logger.Warn("background jobs did not stop cleanly", slog.String("error", err.Error()))
		}
	}()

	deps := &handlers.Deps{
		Pool: pool, Logger: logger, Config: cfg, Sessions: sessions,
		Idempotency: idem, Limiter: limiter, ClientIP: ips,
		EcopaProfileURL: ecopaStore.ProfileURL,
		Ecopa:           &handlers.EcopaDeps{Config: ecopaStore, RP: rp, Jobs: jobClient},
	}
	api := handlers.New(deps)
	if auth.DevLoginCompiled {
		logger.Warn("dev login compiled in (build tag devlogin); enabled only when APP_ENV=development",
			slog.Bool("enabled", cfg.Env == config.EnvDevelopment))
	}
	handler, err := server.NewHandler(server.Options{
		Logger:         logger,
		DB:             health.PoolPinger{Pool: pool}, // /readyz: busy pool is not unready
		Readiness:      readiness,
		TrustedOrigins: cfg.TrustedOrigins,
		MaxBodyBytes:   cfg.MaxBodyBytes,
		HandlerTimeout: cfg.HandlerTimeout,
		// Expensive routes (20 s deadline; also rate-limit class "expensive").
		RouteTimeouts: middleware.ExpensiveRoutes(server.APIBasePath,
			"GET /dashboard/overview", "GET /dashboard/divisions/{division_id}",
			"GET /dashboard/workload", "GET /dashboard/durations"),
		API:         api,
		EcopaRoot:   handlers.NewEcopaRoot(deps),
		Sessions:    sessions,
		Idempotency: idem,
		ClientIP:    ips,
		Limiter:     limiter,
	})
	if err != nil {
		return err
	}

	// Expired sessions and idempotency keys: small batches every 10 minutes
	// until shutdown (PLAN §2c).
	cleanupCtx, stopCleanup := context.WithCancel(context.WithoutCancel(ctx))
	defer stopCleanup()
	go sessions.Cleanup(cleanupCtx, 10*time.Minute)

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

	// Shutdown (PLAN §2c): 1) /readyz → 503 so the load balancer stops
	// sending new requests; 2) keep serving during the drain delay;
	// 3) Server.Shutdown waits for in-flight requests up to the deadline;
	// 4) the deferred jobs.Stop lets running River jobs finish (10 s);
	// 5) the deferred pool.Close runs last.
	stop() // restore default signal handling: a second SIGINT/SIGTERM kills the process
	readiness.SetShuttingDown()
	logger.Info("shutdown signal received; readyz now 503",
		slog.Duration("drain_delay", cfg.ShutdownDrainDelay), slog.Duration("timeout", cfg.ShutdownTimeout))
	if cfg.ShutdownDrainDelay > 0 {
		select {
		case <-time.After(cfg.ShutdownDrainDelay):
		case err := <-serveErr: // server died during the delay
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
	return nil // deferred jobs.Stop, then pool.Close, run after the server has drained
}
