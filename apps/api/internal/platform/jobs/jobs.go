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

type Registry struct {
	workers  *river.Workers
	periodic []*river.PeriodicJob
	nWorkers int
	started  bool
	running  bool
}

func NewRegistry() *Registry { return &Registry{workers: river.NewWorkers()} }

func AddWorker[T river.JobArgs](r *Registry, w river.Worker[T]) {
	if r.started {
		panic("jobs: AddWorker after Start")
	}
	river.AddWorker(r.workers, w)
	r.nWorkers++
}

func (r *Registry) AddPeriodic(j *river.PeriodicJob) {
	if r.started {
		panic("jobs: AddPeriodic after Start")
	}
	r.periodic = append(r.periodic, j)
}

type Client = river.Client[pgx.Tx]

type Options struct {
	Run        bool
	MaxWorkers int
	Logger     *slog.Logger
}

const JobRetention = 30 * 24 * time.Hour

const (
	defaultMaxWorkers         = 4
	stopAndCancelReturnBudget = 5 * time.Second
)

func Start(ctx context.Context, pool *pgxpool.Pool, reg *Registry, o Options) (*Client, error) {
	if pool == nil || reg == nil {
		return nil, errors.New("jobs: pool and registry are required")
	}
	reg.started = true
	if o.MaxWorkers <= 0 {
		o.MaxWorkers = defaultMaxWorkers
	}
	run := o.Run && reg.nWorkers > 0
	if o.Run && !run && o.Logger != nil {
		o.Logger.InfoContext(ctx, "jobs: no workers registered; River client is insert-only")
	}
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

func (r *Registry) Running() bool { return r.running }

func Stop(ctx context.Context, c *Client, running bool) error {
	if c == nil || !running {
		return nil
	}
	err := c.Stop(ctx)
	if err == nil || ctx.Err() == nil {
		return err
	}
	cctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), stopAndCancelReturnBudget)
	defer cancel()
	if cerr := c.StopAndCancel(cctx); cerr != nil {
		return errors.Join(err, cerr)
	}
	return err
}

var ErrUnavailable = errors.New("jobs: background job client is not available")

func Enqueue(ctx context.Context, c *Client, businessTxOrNil pgx.Tx, argsWithoutSecrets river.JobArgs, opts *river.InsertOpts) (jobID int64, inserted bool, err error) {
	if c == nil {
		return 0, false, ErrUnavailable
	}
	if businessTxOrNil != nil {
		res, err := c.InsertTx(ctx, businessTxOrNil, argsWithoutSecrets, opts)
		if err != nil {
			return 0, false, err
		}
		return res.Job.ID, !res.UniqueSkippedAsDuplicate, nil
	}
	res, err := c.Insert(ctx, argsWithoutSecrets, opts)
	if err != nil {
		return 0, false, err
	}
	return res.Job.ID, !res.UniqueSkippedAsDuplicate, nil
}
