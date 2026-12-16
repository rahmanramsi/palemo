package collab

import (
	"context"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

const (
	KindDueTomorrow = "due_tomorrow"
	KindDueToday    = "due_today"
)

type DueSoonArgs struct {
	TenantID uuid.UUID `json:"tenant_id"`
	Date     string    `json:"date"`
}

func (DueSoonArgs) Kind() string { return "collab_due_soon" }

func (DueSoonArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: notifyMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type dueSoonWorker struct {
	river.WorkerDefaults[DueSoonArgs]
	d WorkerDeps
}

func (w *dueSoonWorker) Work(ctx context.Context, j *river.Job[DueSoonArgs]) error {
	_, err := NotifyDueSoon(ctx, w.d.Pool, j.Args)
	return err
}

func NotifyDueSoon(ctx context.Context, pool *pgxpool.Pool, a DueSoonArgs) (int64, error) {
	today, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return 0, err
	}
	var n int64
	err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
		n, err = q.New(tx).InsertDueSoonNotifications(ctx, q.InsertDueSoonNotificationsParams{TenantID: a.TenantID,
			Today: pgtype.Date{Time: today, Valid: true}, Tomorrow: pgtype.Date{Time: today.AddDate(0, 0, 1), Valid: true}})
		return err
	})
	return n, err
}
