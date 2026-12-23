package collab

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
)

const (
	BulkRead          = "read"
	BulkArchiveAll    = "archive_all"
	BulkBatchSize     = 500
	bulkMaxBatches    = 2000
	bulkMaxAttempts   = 5
	MaxActivePerInbox = 2000
	pruneBatch        = 5000
	pruneInboxesPage  = 500
	pruneEvery        = 6 * time.Hour
)

var errBulkBudget = errors.New("collab: inbox bulk batch budget exhausted")

func BulkAction(a string) bool {
	switch a {
	case BulkRead, BulkArchiveAll:
		return true
	}
	return false
}

type BulkArgs struct {
	TenantID   uuid.UUID `json:"tenant_id"`
	UserID     uuid.UUID `json:"user_id"`
	DivisionID uuid.UUID `json:"division_id"`
	Action     string    `json:"action"`
	Cutoff     time.Time `json:"cutoff"`
	Batch      int32     `json:"batch"`
}

func (BulkArgs) Kind() string { return "collab_inbox_bulk" }

func (BulkArgs) InsertOpts() river.InsertOpts { return river.InsertOpts{MaxAttempts: bulkMaxAttempts} }

type BulkEnqueuer interface {
	EnqueueBulk(ctx context.Context, tx pgx.Tx, args BulkArgs) (string, error)
}

func (r River) EnqueueBulk(ctx context.Context, tx pgx.Tx, args BulkArgs) (string, error) {
	id, _, err := jobs.Enqueue(ctx, r.Client, tx, args, nil)
	if err != nil {
		return "", err
	}
	return strconv.FormatInt(id, 10), nil
}

func (Inline) EnqueueBulk(ctx context.Context, tx pgx.Tx, args BulkArgs) (string, error) {
	return "", bulkUntilDone(ctx, q.New(tx), args)
}

type BulkResult struct {
	Queued    bool
	JobID     string
	UndoToken *string
}

func (s *Service) MarkUnread(ctx context.Context, divisionID uuid.UUID, subjectIDs []uuid.UUID) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		return qq.MarkLatestNotificationsUnread(ctx, q.MarkLatestNotificationsUnreadParams{TenantID: p.TenantID,
			RecipientID: p.UserID, SubjectIds: subjectIDs, DivisionID: divisionID})
	})
}

func (s *Service) Archive(ctx context.Context, divisionID uuid.UUID, subjectIDs []uuid.UUID) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, subjectIDs); err != nil {
			return err
		}
		if err := qq.ArchiveNotificationSubjects(ctx, q.ArchiveNotificationSubjectsParams{TenantID: p.TenantID,
			RecipientID: p.UserID, SubjectIds: subjectIDs, DivisionID: divisionID}); err != nil {
			return err
		}
		_, err := endSnoozes(ctx, qq, p, divisionID, subjectIDs)
		return err
	})
}

func (s *Service) Unarchive(ctx context.Context, divisionID uuid.UUID, subjectIDs []uuid.UUID) error {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return err
	}
	return s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		if err := lockSnoozes(ctx, qq, p.TenantID, []uuid.UUID{p.UserID}, subjectIDs); err != nil {
			return err
		}
		return qq.UnarchiveNotificationSubjects(ctx, q.UnarchiveNotificationSubjectsParams{TenantID: p.TenantID,
			RecipientID: p.UserID, SubjectIds: subjectIDs, DivisionID: divisionID})
	})
}

func (s *Service) Bulk(ctx context.Context, divisionID uuid.UUID, action string, now time.Time) (BulkResult, error) {
	p, divisionID, err := inboxScope(ctx, divisionID, authz.ActionMeUpdate)
	if err != nil {
		return BulkResult{}, err
	}
	at := actionTime(now)
	var out BulkResult
	err = s.InTx(ctx, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if err := requireLiveDivision(ctx, qq, p.TenantID, divisionID); err != nil {
			return err
		}
		args := BulkArgs{TenantID: p.TenantID, UserID: p.UserID, DivisionID: divisionID, Action: action, Cutoff: at,
			Batch: BulkBatchSize}
		n, err := countBulk(ctx, qq, args)
		if err != nil {
			return err
		}
		if n <= args.Batch {
			if err := bulkUntilDone(ctx, qq, args); err != nil {
				return err
			}
		} else {
			be, ok := s.events().(BulkEnqueuer)
			if !ok {
				return jobs.ErrUnavailable
			}
			id, err := be.EnqueueBulk(ctx, tx, args)
			if err != nil {
				return err
			}
			out = BulkResult{Queued: id != "", JobID: id}
		}
		if action != BulkRead {
			out.UndoToken, err = bulkUndoToken(ctx, qq, p, divisionID, args.Cutoff, out.JobID)
		}
		return err
	})
	return out, err
}

func countBulk(ctx context.Context, qq *q.Queries, a BulkArgs) (int32, error) {
	if a.Action == BulkRead {
		return qq.CountBulkUnreadNotificationSubjects(ctx, q.CountBulkUnreadNotificationSubjectsParams{TenantID: a.TenantID,
			RecipientID: a.UserID, DivisionID: a.DivisionID, Cutoff: tsAt(a.Cutoff), RowLimit: a.Batch + 1})
	}
	return qq.CountBulkNotificationSubjects(ctx, q.CountBulkNotificationSubjectsParams{TenantID: a.TenantID,
		RecipientID: a.UserID, DivisionID: a.DivisionID, Cutoff: tsAt(a.Cutoff), RowLimit: a.Batch + 1})
}

func bulkOnce(ctx context.Context, qq *q.Queries, a BulkArgs) (int64, error) {
	if a.Action == BulkRead {
		return qq.BulkReadNotifications(ctx, q.BulkReadNotificationsParams{TenantID: a.TenantID, RecipientID: a.UserID,
			DivisionID: a.DivisionID, Cutoff: tsAt(a.Cutoff), BatchSize: a.Batch})
	}
	return qq.BulkArchiveNotifications(ctx, q.BulkArchiveNotificationsParams{TenantID: a.TenantID, RecipientID: a.UserID,
		DivisionID: a.DivisionID, Cutoff: tsAt(a.Cutoff), BatchSize: a.Batch})
}

func bulkUntilDone(ctx context.Context, qq *q.Queries, a BulkArgs) error {
	if a.Batch <= 0 {
		a.Batch = BulkBatchSize
	}
	for range bulkMaxBatches {
		n, err := bulkOnce(ctx, qq, a)
		if err != nil || n == 0 {
			return err
		}
	}
	return errBulkBudget
}

func RunBulk(ctx context.Context, pool *pgxpool.Pool, a BulkArgs) error {
	return RunBulkJob(ctx, pool, nil, 0, a)
}

func bulkUndone(j *rivertype.JobRow) bool {
	if j.State == rivertype.JobStateCancelled {
		return true
	}
	var meta map[string]json.RawMessage
	if json.Unmarshal(j.Metadata, &meta) != nil {
		return false
	}
	_, attempted := meta["cancel_attempted_at"]
	return attempted
}

func RunBulkJob(ctx context.Context, pool *pgxpool.Pool, client *jobs.Client, jobID int64, a BulkArgs) error {
	if !BulkAction(a.Action) {
		return river.JobCancel(errors.New("collab: unknown inbox bulk action"))
	}
	if a.Batch <= 0 {
		a.Batch = BulkBatchSize
	}
	for range bulkMaxBatches {
		var n int64
		undone := false
		err := db.InTenantTx(ctx, pool, a.TenantID, func(tx pgx.Tx) error {
			qq := q.New(tx)
			if err := qq.LockInboxBulk(ctx, q.LockInboxBulkParams{TenantID: a.TenantID, UserID: a.UserID, DivisionID: a.DivisionID}); err != nil {
				return err
			}
			if client != nil && a.Action != BulkRead {
				j, err := client.JobGetTx(ctx, tx, jobID)
				if err != nil {
					return err
				}
				if undone = bulkUndone(j); undone {
					return nil
				}
			}
			var err error
			n, err = bulkOnce(ctx, qq, a)
			return err
		})
		if err != nil || n == 0 || undone {
			return err
		}
	}
	return errBulkBudget
}

type bulkWorker struct {
	river.WorkerDefaults[BulkArgs]
	d WorkerDeps
}

func (w *bulkWorker) Work(ctx context.Context, j *river.Job[BulkArgs]) error {
	client, err := river.ClientFromContextSafely[pgx.Tx](ctx)
	if err != nil {
		return RunBulk(ctx, w.d.Pool, j.Args)
	}
	return RunBulkJob(ctx, w.d.Pool, client, j.ID, j.Args)
}

type PruneArgs struct{}

func (PruneArgs) Kind() string { return "collab_inbox_prune" }

func (PruneArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{UniqueOpts: river.UniqueOpts{ByPeriod: pruneEvery}}
}

type pruneWorker struct {
	river.WorkerDefaults[PruneArgs]
	d WorkerDeps
}

func (w *pruneWorker) Work(ctx context.Context, _ *river.Job[PruneArgs]) error {
	_, err := PruneInboxes(ctx, w.d.Pool)
	return err
}

func PruneInboxes(ctx context.Context, pool *pgxpool.Pool) (int64, error) {
	var total int64
	var after *uuid.UUID
	for {
		ids, err := q.New(pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantsPerPage})
		if err != nil {
			return total, err
		}
		for _, id := range ids {
			n, err := pruneTenant(ctx, pool, id)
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

func pruneTenant(ctx context.Context, pool *pgxpool.Pool, tenantID uuid.UUID) (int64, error) {
	var inboxes []q.ListOverfullInboxesRow
	err := db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
		var err error
		inboxes, err = q.New(tx).ListOverfullInboxes(ctx, q.ListOverfullInboxesParams{TenantID: tenantID,
			MaxActive: MaxActivePerInbox, RowLimit: pruneInboxesPage})
		return err
	})
	if err != nil {
		return 0, err
	}
	var total int64
	for _, in := range inboxes {
		for range retentionBatchesPerRun {
			var n int64
			err := db.InTenantTx(ctx, pool, tenantID, func(tx pgx.Tx) error {
				var err error
				n, err = q.New(tx).ArchiveInboxOverflow(ctx, q.ArchiveInboxOverflowParams{TenantID: tenantID,
					RecipientID: in.RecipientID, DivisionID: in.DivisionID, MaxActive: MaxActivePerInbox, BatchSize: pruneBatch})
				return err
			})
			total += n
			if err != nil {
				return total, err
			}
			if n < pruneBatch {
				break
			}
		}
	}
	return total, nil
}
