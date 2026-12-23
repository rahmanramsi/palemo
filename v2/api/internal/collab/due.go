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

const (
	KindDueTomorrow   = "due_tomorrow"
	KindDueToday      = "due_today"
	dueSoonBatch      = 200
	dueSoonMaxBatches = 5000
)

var errDueSoonBudget = errors.New("collab: due-soon batch budget exhausted")

type DueSoonArgs struct {
	TenantID   uuid.UUID `json:"tenant_id"`
	DivisionID uuid.UUID `json:"division_id"`
	Date       string    `json:"date"`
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
	if a.DivisionID == uuid.Nil() {
		return 0, river.JobCancel(errNoDivision)
	}
	today, err := time.Parse(time.DateOnly, a.Date)
	if err != nil {
		return 0, err
	}
	day := pgtype.Date{Time: today, Valid: true}
	next := pgtype.Date{Time: today.AddDate(0, 0, 1), Valid: true}
	var total int64
	afterUser, afterTask := uuid.Nil(), uuid.Nil()
	for range dueSoonMaxBatches {
		found := 0
		err = db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
			qq := q.New(tx)
			pairs, err := qq.ListDueSoonPairs(ctx, q.ListDueSoonPairsParams{TenantID: a.TenantID, DivisionID: a.DivisionID, Today: day,
				Tomorrow: next, AfterUserID: afterUser, AfterTaskID: afterTask, RowLimit: dueSoonBatch})
			if err != nil || len(pairs) == 0 {
				return err
			}
			found = len(pairs)
			users, tasks := make([]uuid.UUID, len(pairs)), make([]uuid.UUID, len(pairs))
			for i, pr := range pairs {
				users[i], tasks[i] = pr.UserID, pr.TaskID
			}
			if err := qq.LockTaskSnoozePairs(ctx, q.LockTaskSnoozePairsParams{TenantID: a.TenantID, UserIds: users, TaskIds: tasks}); err != nil {
				return err
			}
			n, err := qq.InsertDueSoonNotifications(ctx, q.InsertDueSoonNotificationsParams{TenantID: a.TenantID, DivisionID: a.DivisionID,
				Today: day, Tomorrow: next, UserIds: users, TaskIds: tasks})
			total += n
			afterUser, afterTask = users[found-1], tasks[found-1]
			return err
		})
		if err != nil || found < dueSoonBatch {
			return total, err
		}
	}
	return total, errDueSoonBudget
}
