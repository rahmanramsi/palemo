// Package jobs runs background work on River (K7, ECOPA.md §11) in the
// same Postgres (tables from migration 000016, runtime role palemo_app).
//
// Usage (wired once in cmd/api/main.go; packages never touch main):
//
//	reg := jobs.NewRegistry()
//	maintenance.Register(reg, …)   // cleanup + audit retention purge (ecopa-core)
//	reconcile.Register(reg, …)     // Ecopa reconciliation (ecopa-platform)
//	client, err := jobs.Start(ctx, pool, reg, jobs.Options{Run: cfg.JobsEnabled, Logger: logger})
//	defer jobs.Stop(stopCtx, client, reg.Running())
//
// A package registers its workers with jobs.AddWorker(reg, w) and its
// periodic jobs with reg.AddPeriodic(...). Job args must never contain
// secrets (read them from ecopa/config inside Work). Insert jobs with
// client.Insert / InsertTx (in the same transaction as the business change
// when they belong together).
//
// Owner after the wave-5 foundation: ecopa-core (registry and Start are
// final; ecopa-core adds queue tuning, logging and tests).
package jobs

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
)

// Registry collects workers and periodic jobs before the client starts.
type Registry struct {
	workers  *river.Workers
	periodic []*river.PeriodicJob
	nWorkers int
	started  bool
	running  bool
}

// NewRegistry returns an empty registry.
func NewRegistry() *Registry { return &Registry{workers: river.NewWorkers()} }

// AddWorker registers w for its job kind (panics on a duplicate kind, like
// river.AddWorker). Must be called before Start.
func AddWorker[T river.JobArgs](r *Registry, w river.Worker[T]) {
	if r.started {
		panic("jobs: AddWorker after Start")
	}
	river.AddWorker(r.workers, w)
	r.nWorkers++
}

// AddPeriodic registers a periodic job (e.g. river.NewPeriodicJob(
// river.PeriodicInterval(6*time.Hour), constructor, &river.PeriodicJobOpts{ID: "...", RunOnStart: false})).
func (r *Registry) AddPeriodic(j *river.PeriodicJob) {
	if r.started {
		panic("jobs: AddPeriodic after Start")
	}
	r.periodic = append(r.periodic, j)
}

// Client is the River client used to insert jobs.
type Client = river.Client[pgx.Tx]

// Options configures Start.
type Options struct {
	// Run starts workers and periodic jobs in this process (PALEMO_JOBS).
	// When false the client is insert-only: handlers can still enqueue
	// (e.g. a manual reconcile) and another process works them.
	Run        bool
	MaxWorkers int // default 4
	Logger     *slog.Logger
}

// JobRetention is how long completed, cancelled and discarded jobs are kept.
const JobRetention = 30 * 24 * time.Hour

// Start builds the River client and, when o.Run and at least one worker is
// registered, starts it (River refuses to run queues without workers; with
// none the client stays insert-only and logs that). The returned client is
// never nil on success; call Stop(ctx, client, reg.Running()) on shutdown.
func Start(ctx context.Context, pool *pgxpool.Pool, reg *Registry, o Options) (*Client, error) {
	if pool == nil || reg == nil {
		return nil, errors.New("jobs: pool and registry are required")
	}
	reg.started = true
	if o.MaxWorkers <= 0 {
		o.MaxWorkers = 4
	}
	run := o.Run && reg.nWorkers > 0
	if o.Run && !run && o.Logger != nil {
		o.Logger.InfoContext(ctx, "jobs: no workers registered; River client is insert-only")
	}
	// Finished jobs are the reconcile run history (listEcopaReconcileRuns):
	// keep 30 days instead of River's 24 h default. Bounded: periodic jobs
	// are unique per period (≈ 4 reconcile + 24 cleanup + 1 purge per day).
	cfg := &river.Config{Logger: o.Logger, Workers: reg.workers,
		CompletedJobRetentionPeriod: JobRetention, CancelledJobRetentionPeriod: JobRetention,
		DiscardedJobRetentionPeriod: JobRetention}
	if run {
		cfg.Queues = map[string]river.QueueConfig{river.QueueDefault: {MaxWorkers: o.MaxWorkers}}
		cfg.PeriodicJobs = reg.periodic
	}
	client, err := river.NewClient(riverpgxv5.New(pool), cfg)
	if err != nil {
		return nil, fmt.Errorf("jobs: new client: %w", err)
	}
	if run {
		if err := client.Start(ctx); err != nil {
			return nil, fmt.Errorf("jobs: start: %w", err)
		}
		reg.running = true
	}
	return client, nil
}

// Running reports whether Start started workers in this process.
func (r *Registry) Running() bool { return r.running }

// Stop stops a started client gracefully: it stops fetching new jobs and
// waits for running jobs until ctx ends; if ctx ends first, running jobs
// are cancelled (their contexts are cancelled, River records them for
// retry) and Stop waits up to 5 s more for them to return.
func Stop(ctx context.Context, c *Client, running bool) error {
	if c == nil || !running {
		return nil
	}
	err := c.Stop(ctx)
	if err == nil || ctx.Err() == nil {
		return err
	}
	cctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if cerr := c.StopAndCancel(cctx); cerr != nil {
		return errors.Join(err, cerr)
	}
	return err
}

// ErrUnavailable means there is no River client (jobs not configured in this process).
var ErrUnavailable = errors.New("jobs: background job client is not available")

// Enqueue is the hook other packages use to enqueue a job (e.g. the manual
// Ecopa reconcile from POST /api/v1/platform/ecopa/reconcile). Pass the
// business transaction as tx so the job is inserted atomically with it (nil
// = insert outside a transaction). args must never contain secrets.
// inserted=false means a unique job already existed (UniqueOpts) and
// nothing was inserted; jobID is the new or existing job's id.
func Enqueue(ctx context.Context, c *Client, tx pgx.Tx, args river.JobArgs, opts *river.InsertOpts) (jobID int64, inserted bool, err error) {
	if c == nil {
		return 0, false, ErrUnavailable
	}
	if tx != nil {
		res, err := c.InsertTx(ctx, tx, args, opts)
		if err != nil {
			return 0, false, err
		}
		return res.Job.ID, !res.UniqueSkippedAsDuplicate, nil
	}
	res, err := c.Insert(ctx, args, opts)
	if err != nil {
		return 0, false, err
	}
	return res.Job.ID, !res.UniqueSkippedAsDuplicate, nil
}
