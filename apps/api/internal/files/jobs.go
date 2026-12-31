package files

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/db/q"
	"github.com/palemo/palemo/api/internal/platform/jobs"
)

const (
	KindScan          = "stored_file_scan"
	KindPurge         = "stored_file_purge"
	KindOrphanCleanup = "stored_file_orphan_cleanup"

	PurgeGrace           = time.Hour
	DeletedTaskGrace     = 24 * time.Hour
	UnclaimedUploadGrace = 24 * time.Hour
	OrphanMinAge         = 2 * time.Hour
	purgeEvery           = time.Hour
	orphanEvery          = time.Hour
	purgeBatch           = 200
	purgeBatchesPerRun   = 25
	tenantsPerPage       = 200
	orphanListPage       = 1000
	orphanPagesPerRun    = 10
	orphanDeletesPerRun  = 1000
	scanMaxAttempts      = 10
)

type ScanArgs struct {
	TenantID uuid.UUID `json:"tenant_id"`
	FileID   uuid.UUID `json:"file_id"`
}

func (ScanArgs) Kind() string { return KindScan }

func (ScanArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: scanMaxAttempts, UniqueOpts: river.UniqueOpts{ByArgs: true}}
}

type PurgeArgs struct{}

func (PurgeArgs) Kind() string { return KindPurge }

func (PurgeArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByPeriod: purgeEvery}}
}

type OrphanArgs struct{}

func (OrphanArgs) Kind() string { return KindOrphanCleanup }

func (OrphanArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByPeriod: orphanEvery}}
}

type Blocker func(ctx context.Context, tx pgx.Tx, tenantID, fileID uuid.UUID, purpose string) error

type WorkerDeps struct {
	Pool          *pgxpool.Pool
	Store         objectstore.Store
	Owner         string
	ClamdAddr     string
	OrphanCleanup bool
	Logger        *slog.Logger
	OnBlocked     Blocker
}

func (d WorkerDeps) logger() *slog.Logger {
	if d.Logger != nil {
		return d.Logger
	}
	return slog.Default()
}

func Register(reg *jobs.Registry, d WorkerDeps) {
	if reg == nil || d.Pool == nil || d.Store == nil {
		return
	}
	jobs.AddWorker(reg, &scanWorker{d: d})
	jobs.AddWorker(reg, &purgeWorker{d: d})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(purgeEvery),
		func() (river.JobArgs, *river.InsertOpts) { return PurgeArgs{}, nil },
		&river.PeriodicJobOpts{ID: KindPurge, RunOnStart: true}))
	if d.OrphanCleanup && d.Owner != "" {
		jobs.AddWorker(reg, &orphanWorker{c: &OrphanCleaner{d: d}})
		reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(orphanEvery),
			func() (river.JobArgs, *river.InsertOpts) { return OrphanArgs{}, nil },
			&river.PeriodicJobOpts{ID: KindOrphanCleanup, RunOnStart: true}))
	}
}

type scanWorker struct {
	river.WorkerDefaults[ScanArgs]
	d WorkerDeps
}

func (w *scanWorker) Timeout(*river.Job[ScanArgs]) time.Duration { return 5 * time.Minute }

func (w *scanWorker) Work(ctx context.Context, j *river.Job[ScanArgs]) error {
	return Scan(ctx, w.d, j.Args.TenantID, j.Args.FileID)
}

func Scan(ctx context.Context, d WorkerDeps, tenantID, fileID uuid.UUID) error {
	var f q.GetStoredFileForScanRow
	err := db.InTenantTx(ctx, d.Pool, tenantID, func(tx pgx.Tx) error {
		var err error
		f, err = q.New(tx).GetStoredFileForScan(ctx, q.GetStoredFileForScanParams{TenantID: tenantID, ID: fileID})
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if f.Status != StatusPending {
		return nil
	}
	infected := false
	if d.ClamdAddr != "" {
		body, err := d.Store.Open(ctx, f.ObjectKey, f.SizeBytes)
		if err != nil {
			return err
		}
		infected, err = clamdScan(ctx, d.ClamdAddr, body)
		_ = body.Close()
		if err != nil {
			return err
		}
	}
	return db.InTenantTx(ctx, d.Pool, tenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if !infected {
			return qq.MarkStoredFileClean(ctx, q.MarkStoredFileCleanParams{TenantID: tenantID, ID: fileID})
		}
		d.logger().WarnContext(ctx, "uploaded file blocked by the malware scan",
			slog.String("tenant_id", tenantID.String()), slog.String("file_id", fileID.String()))
		if err := qq.MarkStoredFileBlocked(ctx, q.MarkStoredFileBlockedParams{TenantID: tenantID, ID: fileID}); err != nil {
			return err
		}
		if d.OnBlocked != nil {
			return d.OnBlocked(ctx, tx, tenantID, fileID, f.Purpose)
		}
		return nil
	})
}

type purgeWorker struct {
	river.WorkerDefaults[PurgeArgs]
	d WorkerDeps
}

func (w *purgeWorker) Timeout(*river.Job[PurgeArgs]) time.Duration { return 10 * time.Minute }

func (w *purgeWorker) Work(ctx context.Context, _ *river.Job[PurgeArgs]) error {
	_, err := Purge(ctx, w.d, time.Now())
	return err
}

func Purge(ctx context.Context, d WorkerDeps, now time.Time) (int, error) {
	total := 0
	var after *uuid.UUID
	for {
		ids, err := q.New(d.Pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantsPerPage})
		if err != nil {
			return total, err
		}
		for _, id := range ids {
			n, err := purgeTenant(ctx, d, id, now)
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

func purgeTenant(ctx context.Context, d WorkerDeps, tenantID uuid.UUID, now time.Time) (int, error) {
	if err := db.InTenantTx(ctx, d.Pool, tenantID, func(tx pgx.Tx) error {
		qq := q.New(tx)
		if _, err := qq.ReleaseFilesOfDeletedTasks(ctx, q.ReleaseFilesOfDeletedTasksParams{TenantID: tenantID,
			Before: pgtype.Timestamptz{Time: now.Add(-DeletedTaskGrace), Valid: true}, RowLimit: purgeBatch * purgeBatchesPerRun}); err != nil {
			return err
		}
		unclaimed, err := qq.LockUnclaimedKpiEvidenceFiles(ctx, q.LockUnclaimedKpiEvidenceFilesParams{TenantID: tenantID,
			Before: pgtype.Timestamptz{Time: now.Add(-UnclaimedUploadGrace), Valid: true}, RowLimit: purgeBatch * purgeBatchesPerRun})
		if err != nil || len(unclaimed) == 0 {
			return err
		}
		_, err = qq.ReleaseUnclaimedKpiEvidenceFiles(ctx, q.ReleaseUnclaimedKpiEvidenceFilesParams{TenantID: tenantID, Ids: unclaimed})
		return err
	}); err != nil {
		return 0, err
	}
	total := 0
	for range purgeBatchesPerRun {
		var rows []q.ListStoredFilesToPurgeRow
		if err := db.InTenantTx(ctx, d.Pool, tenantID, func(tx pgx.Tx) error {
			var err error
			rows, err = q.New(tx).ListStoredFilesToPurge(ctx, q.ListStoredFilesToPurgeParams{TenantID: tenantID,
				Before: pgtype.Timestamptz{Time: now.Add(-PurgeGrace), Valid: true}, RowLimit: purgeBatch})
			return err
		}); err != nil {
			return total, err
		}
		if len(rows) == 0 {
			return total, nil
		}
		done := make([]uuid.UUID, 0, len(rows))
		var errs []error
		for _, r := range rows {
			if err := d.Store.Delete(ctx, r.ObjectKey); err != nil {
				errs = append(errs, err)
				continue
			}
			done = append(done, r.ID)
		}
		if len(done) > 0 {
			if err := db.InTenantTx(ctx, d.Pool, tenantID, func(tx pgx.Tx) error {
				return q.New(tx).MarkStoredFilesPurged(ctx, q.MarkStoredFilesPurgedParams{TenantID: tenantID, Ids: done})
			}); err != nil {
				return total, err
			}
		}
		total += len(done)
		if len(errs) > 0 {
			return total, errors.Join(errs...)
		}
		if len(rows) < purgeBatch {
			return total, nil
		}
	}
	return total, nil
}

type orphanWorker struct {
	river.WorkerDefaults[OrphanArgs]
	c *OrphanCleaner
}

func (w *orphanWorker) Timeout(*river.Job[OrphanArgs]) time.Duration { return 10 * time.Minute }

func (w *orphanWorker) Work(ctx context.Context, _ *river.Job[OrphanArgs]) error {
	_, err := w.c.Run(ctx, time.Now())
	return err
}

type OrphanCleaner struct {
	d     WorkerDeps
	mu    sync.Mutex
	after string
}

func NewOrphanCleaner(d WorkerDeps) *OrphanCleaner { return &OrphanCleaner{d: d} }

type OrphanResult struct {
	Scanned int
	Deleted int
	Kept    int
	Foreign int
	Skipped int
}

func ParseObjectKey(key string) (tenant, id uuid.UUID, ok bool) {
	rest, found := strings.CutPrefix(key, ObjectPrefix)
	if !found {
		return tenant, id, false
	}
	t, i, found := strings.Cut(rest, "/")
	if !found {
		return tenant, id, false
	}
	var err1, err2 error
	tenant, err1 = uuid.Parse(t)
	id, err2 = uuid.Parse(i)
	if err1 != nil || err2 != nil || ObjectKey(tenant, id) != key {
		return tenant, id, false
	}
	return tenant, id, true
}

func (c *OrphanCleaner) Run(ctx context.Context, now time.Time) (OrphanResult, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	var res OrphanResult
	var errs []error
	cutoff := now.Add(-OrphanMinAge)
	for range orphanPagesPerRun {
		page, err := c.d.Store.List(ctx, ObjectPrefix, c.after, orphanListPage)
		if err != nil {
			errs = append(errs, err)
			break
		}
		res.Scanned += len(page)
		byTenant := map[uuid.UUID]map[uuid.UUID]string{}
		for _, o := range page {
			t, id, ok := ParseObjectKey(o.Key)
			if !ok || o.LastModified.IsZero() || o.LastModified.After(cutoff) {
				res.Skipped++
				continue
			}
			if byTenant[t] == nil {
				byTenant[t] = map[uuid.UUID]string{}
			}
			byTenant[t][id] = o.Key
		}
		for t, refs := range byTenant {
			if res.Deleted >= orphanDeletesPerRun {
				break
			}
			deleted, kept, foreign, err := c.cleanTenant(ctx, t, refs, orphanDeletesPerRun-res.Deleted)
			res.Deleted += deleted
			res.Kept += kept
			res.Foreign += foreign
			if err != nil {
				errs = append(errs, err)
			}
		}
		if len(page) < orphanListPage {
			c.after = ""
			break
		}
		c.after = page[len(page)-1].Key
		if res.Deleted >= orphanDeletesPerRun {
			break
		}
	}
	c.d.logger().InfoContext(ctx, "stored file orphan cleanup finished",
		slog.Int("scanned", res.Scanned), slog.Int("deleted", res.Deleted), slog.Int("kept", res.Kept),
		slog.Int("foreign", res.Foreign), slog.Int("skipped", res.Skipped), slog.Int("errors", len(errs)))
	return res, errors.Join(errs...)
}

func (c *OrphanCleaner) cleanTenant(ctx context.Context, tenant uuid.UUID, refs map[uuid.UUID]string, budget int) (deleted, kept, foreign int, err error) {
	ids := make([]uuid.UUID, 0, len(refs))
	for id := range refs {
		ids = append(ids, id)
	}
	known := map[uuid.UUID]bool{}
	tenantExists := false
	err = db.InTenantTx(ctx, c.d.Pool, tenant, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tenants WHERE id = $1)`, tenant).Scan(&tenantExists); err != nil {
			return err
		}
		if !tenantExists {
			return nil
		}
		found, err := q.New(tx).ExistingStoredFileIDs(ctx, q.ExistingStoredFileIDsParams{TenantID: tenant, Ids: ids})
		for _, id := range found {
			known[id] = true
		}
		return err
	})
	if err != nil {
		return 0, 0, 0, fmt.Errorf("files: orphan lookup: %w", err)
	}
	if !tenantExists {
		return 0, len(refs), 0, nil
	}
	var errs []error
	for id, key := range refs {
		if known[id] {
			kept++
			continue
		}
		if deleted >= budget {
			break
		}
		owner, err := c.d.Store.OwnerOf(ctx, key)
		if errors.Is(err, objectstore.ErrNotFound) {
			continue
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		if c.d.Owner == "" || owner != c.d.Owner {
			foreign++
			continue
		}
		if err := c.d.Store.Delete(ctx, key); err != nil {
			errs = append(errs, err)
			continue
		}
		deleted++
	}
	return deleted, kept, foreign, errors.Join(errs...)
}
