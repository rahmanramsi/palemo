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

const DigestLocalHour = 7

type TeamDigestArgs struct {
	TenantID uuid.UUID `json:"tenant_id"`
	Date     string    `json:"date"`
}

func (TeamDigestArgs) Kind() string { return "collab_team_digest" }

func (TeamDigestArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: notifyMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type teamDigestWorker struct {
	river.WorkerDefaults[TeamDigestArgs]
	d WorkerDeps
}

func (w *teamDigestWorker) Work(ctx context.Context, j *river.Job[TeamDigestArgs]) error {
	_, err := NotifyTeamDigest(ctx, w.d.Pool, j.Args)
	return err
}

func NotifyTeamDigest(ctx context.Context, pool *pgxpool.Pool, a TeamDigestArgs) (int64, error) {
	today, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return 0, err
	}
	var n int64
	err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
		n, err = q.New(tx).InsertTeamDigestNotifications(ctx, q.InsertTeamDigestNotificationsParams{TenantID: a.TenantID,
			Today: pgtype.Date{Time: today, Valid: true}})
		return err
	})
	return n, err
}
