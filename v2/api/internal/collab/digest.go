package collab

import (
	"context"
	"errors"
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
	TenantID   uuid.UUID `json:"tenant_id"`
	DivisionID uuid.UUID `json:"division_id"`
	Date       string    `json:"date"`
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

var errNoDivision = errors.New("collab: job without division_id")

func NotifyTeamDigest(ctx context.Context, pool *pgxpool.Pool, a TeamDigestArgs) (int64, error) {
	if a.DivisionID == uuid.Nil() {
		return 0, river.JobCancel(errNoDivision)
	}
	today, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return 0, err
	}
	var n int64
	err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
		n, err = q.New(tx).InsertTeamDigestNotifications(ctx, q.InsertTeamDigestNotificationsParams{TenantID: a.TenantID,
			DivisionID: a.DivisionID, Today: pgtype.Date{Time: today, Valid: true}})
		return err
	})
	return n, err
}

type ManagerDigestArgs struct {
	TenantID uuid.UUID `json:"tenant_id"`
	Date     string    `json:"date"`
}

func (ManagerDigestArgs) Kind() string { return "collab_manager_digest" }

func (ManagerDigestArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: notifyMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type managerDigestWorker struct {
	river.WorkerDefaults[ManagerDigestArgs]
	d WorkerDeps
}

func (w *managerDigestWorker) Work(ctx context.Context, j *river.Job[ManagerDigestArgs]) error {
	_, err := NotifyManagerDigest(ctx, w.d.Pool, j.Args)
	return err
}

func NotifyManagerDigest(ctx context.Context, pool *pgxpool.Pool, a ManagerDigestArgs) (int64, error) {
	today, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return 0, err
	}
	var n int64
	err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
		n, err = q.New(tx).InsertManagerDigestNotifications(ctx, q.InsertManagerDigestNotificationsParams{TenantID: a.TenantID,
			Today: pgtype.Date{Time: today, Valid: true}})
		return err
	})
	return n, err
}

func DailyJobs(ctx context.Context, qq *q.Queries, tenantID uuid.UUID, today time.Time, dueSoon, digest bool) ([]river.JobArgs, error) {
	date := today.Format(time.DateOnly)
	out := []river.JobArgs{}
	if dueSoon {
		ids, err := qq.ListLiveDivisionIDs(ctx, tenantID)
		if err != nil {
			return nil, err
		}
		for _, id := range ids {
			out = append(out, DueSoonArgs{TenantID: tenantID, DivisionID: id, Date: date})
		}
	}
	if digest {
		ids, err := qq.ListDigestDivisions(ctx, tenantID)
		if err != nil {
			return nil, err
		}
		for _, id := range ids {
			out = append(out, TeamDigestArgs{TenantID: tenantID, DivisionID: id, Date: date})
		}
		out = append(out, ManagerDigestArgs{TenantID: tenantID, Date: date})
	}
	wake, err := snoozeWakeJobs(ctx, qq, tenantID)
	if err != nil {
		return nil, err
	}
	return append(out, wake...), nil
}
