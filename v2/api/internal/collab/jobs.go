package collab

import (
	"context"
	"errors"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
)

const (
	notifyMaxAttempts      = 5
	ReadRetention          = 90 * 24 * time.Hour
	UnreadRetention        = 180 * 24 * time.Hour
	retentionBatch         = 5000
	retentionBatchesPerRun = 200
	tenantsPerPage         = 200
	retentionEvery         = 24 * time.Hour
)

type NotifyArgs struct {
	Event
}

func (NotifyArgs) Kind() string { return "collab_notify" }

func (NotifyArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: notifyMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type RetentionArgs struct{}

func (RetentionArgs) Kind() string { return "collab_notification_retention" }

func (RetentionArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: retentionEvery}}
}

type River struct{ Client *jobs.Client }

func (r River) Enqueue(ctx context.Context, tx pgx.Tx, ev Event) error {
	_, _, err := jobs.Enqueue(ctx, r.Client, tx, NotifyArgs{Event: ev}, nil)
	return err
}

type WorkerDeps struct {
	Pool   *pgxpool.Pool
	Logger *slog.Logger
	Now    func() time.Time
}

type notifyWorker struct {
	river.WorkerDefaults[NotifyArgs]
	d WorkerDeps
}

func (w *notifyWorker) Work(ctx context.Context, j *river.Job[NotifyArgs]) error {
	return db.InTenantTx(ctx, w.d.Pool, j.Args.TenantID, func(tx pgx.Tx) error { return FanOut(ctx, tx, j.Args.Event) })
}

type retentionWorker struct {
	river.WorkerDefaults[RetentionArgs]
	d WorkerDeps
}

func (w *retentionWorker) Work(ctx context.Context, _ *river.Job[RetentionArgs]) error {
	_, err := PurgeExpired(ctx, w.d.Pool, w.d.now())
	return err
}

func (d WorkerDeps) now() time.Time {
	if d.Now != nil {
		return d.Now()
	}
	return time.Now()
}

func Register(reg *jobs.Registry, d WorkerDeps) {
	jobs.AddWorker(reg, &notifyWorker{d: d})
	jobs.AddWorker(reg, &retentionWorker{d: d})
	jobs.AddWorker(reg, &dueSoonWorker{d: d})
	jobs.AddWorker(reg, &teamDigestWorker{d: d})
	jobs.AddWorker(reg, &managerDigestWorker{d: d})
	jobs.AddWorker(reg, &bulkWorker{d: d})
	jobs.AddWorker(reg, &pruneWorker{d: d})
	jobs.AddWorker(reg, &snoozeWakeWorker{d: d})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(retentionEvery),
		func() (river.JobArgs, *river.InsertOpts) { return RetentionArgs{}, nil },
		&river.PeriodicJobOpts{RunOnStart: true}))
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(pruneEvery),
		func() (river.JobArgs, *river.InsertOpts) { return PruneArgs{}, nil },
		&river.PeriodicJobOpts{RunOnStart: true}))
}

func PurgeExpired(ctx context.Context, pool *pgxpool.Pool, now time.Time) (int64, error) {
	var total int64
	var after *uuid.UUID
	for {
		ids, err := q.New(pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantsPerPage})
		if err != nil {
			return total, err
		}
		for _, id := range ids {
			n, err := purgeTenant(ctx, pool, id, now)
			total += n
			if err != nil {
				return total, err
			}
		}
		if len(ids) < tenantsPerPage {
			return total, nil
		}
		last := ids[len(ids)-1]
		after = &last
	}
}

var errPurgeBudget = errors.New("collab: notification purge budget exhausted")

func purgeTenant(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, now time.Time) (int64, error) {
	read, err := purgeBatches(ctx, pool, tenantID, false, tsAt(now.Add(-ReadRetention)))
	if err != nil && !errors.Is(err, errPurgeBudget) {
		return read, err
	}
	old, err := purgeBatches(ctx, pool, tenantID, true, tsAt(now.Add(-UnreadRetention)))
	if errors.Is(err, errPurgeBudget) {
		err = nil
	}
	if err != nil {
		return read + old, err
	}
	err = db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		_, err := q.New(tx).PurgeExpiredUndoTokens(ctx, q.PurgeExpiredUndoTokensParams{TenantID: tenantID,
			Before: tsAt(now.Add(-undoTokenKeep)), BatchSize: retentionBatch})
		return err
	})
	return read + old, err
}

func purgeBatches(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID, unread bool, before pgtype.Timestamptz) (int64, error) {
	var total int64
	for range retentionBatchesPerRun {
		var n int64
		err := db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
			var err error
			if unread {
				n, err = q.New(tx).PurgeOldNotifications(ctx, q.PurgeOldNotificationsParams{TenantID: tenantID, Before: before, BatchSize: retentionBatch})
			} else {
				n, err = q.New(tx).PurgeReadNotifications(ctx, q.PurgeReadNotificationsParams{TenantID: tenantID, Before: before, BatchSize: retentionBatch})
			}
			return err
		})
		total += n
		if err != nil || n < retentionBatch {
			return total, err
		}
	}
	return total, errPurgeBudget
}
