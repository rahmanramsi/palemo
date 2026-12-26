package knowledge

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"sync"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
)

const (
	KindOrphanCleanup = "knowledge_document_orphan_cleanup"

	ObjectPrefix       = "tenants/"
	OrphanMinAge       = 2 * time.Hour
	orphanInterval     = time.Hour
	orphanListPage     = 1000
	orphanPagesPerRun  = 10
	orphanDeletesByRun = 1000
)

type OrphanDeps struct {
	Pool   *pgxpool.Pool
	Store  objectstore.Store
	Owner  string
	Logger *slog.Logger
}

func DeploymentOwner(ctx context.Context, b db.Beginner) (string, error) {
	var owner string
	err := db.InTx(ctx, b, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT s.system_identifier::text || '.' || d.oid::text
			FROM pg_control_system() s, pg_database d WHERE d.datname = current_database()`).Scan(&owner)
	})
	if err != nil {
		return "", fmt.Errorf("knowledge: deployment owner: %w", err)
	}
	return owner, nil
}

type OrphanArgs struct{}

func (OrphanArgs) Kind() string { return KindOrphanCleanup }

func (OrphanArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByPeriod: orphanInterval}}
}

type OrphanCleaner struct {
	d     OrphanDeps
	mu    sync.Mutex
	after string
}

func NewOrphanCleaner(d OrphanDeps) *OrphanCleaner { return &OrphanCleaner{d: d} }

type orphanWorker struct {
	river.WorkerDefaults[OrphanArgs]
	c *OrphanCleaner
}

func (w *orphanWorker) Work(ctx context.Context, _ *river.Job[OrphanArgs]) error {
	_, err := w.c.Run(ctx, time.Now())
	return err
}

func (w *orphanWorker) Timeout(*river.Job[OrphanArgs]) time.Duration { return 10 * time.Minute }

func RegisterOrphanCleanup(reg *jobs.Registry, d OrphanDeps) {
	if reg == nil || d.Pool == nil || d.Store == nil || d.Owner == "" {
		return
	}
	jobs.AddWorker(reg, &orphanWorker{c: NewOrphanCleaner(d)})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(orphanInterval),
		func() (river.JobArgs, *river.InsertOpts) { return OrphanArgs{}, nil },
		&river.PeriodicJobOpts{ID: KindOrphanCleanup, RunOnStart: true}))
}

type OrphanResult struct {
	Scanned int
	Deleted int
	Kept    int
	Foreign int
	Skipped int
	Wrapped bool
}

type objectRef struct {
	key     string
	tenant  uuid.UUID
	version uuid.UUID
}

var objectKinds = []string{"versions", "originals", "working", "media"}

func ParseObjectKey(key string) (tenant, item, version uuid.UUID, ok bool) {
	parts := strings.Split(key, "/")
	if len(parts) != 6 || parts[0] != "tenants" || parts[2] != "knowledge" || !slices.Contains(objectKinds, parts[4]) {
		return tenant, item, version, false
	}
	var err1, err2, err3 error
	tenant, err1 = uuid.Parse(parts[1])
	item, err2 = uuid.Parse(parts[3])
	version, err3 = uuid.Parse(parts[5])
	if err1 != nil || err2 != nil || err3 != nil || "tenants/"+tenant.String()+"/knowledge/"+item.String()+"/"+parts[4]+"/"+version.String() != key {
		return tenant, item, version, false
	}
	return tenant, item, version, true
}

func (c *OrphanCleaner) logger() *slog.Logger {
	if c.d.Logger != nil {
		return c.d.Logger
	}
	return slog.Default()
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
		byTenant := map[uuid.UUID][]objectRef{}
		for _, o := range page {
			t, _, v, ok := ParseObjectKey(o.Key)
			if !ok || o.LastModified.IsZero() || o.LastModified.After(cutoff) {
				res.Skipped++
				continue
			}
			byTenant[t] = append(byTenant[t], objectRef{key: o.Key, tenant: t, version: v})
		}
		for t, refs := range byTenant {
			if res.Deleted >= orphanDeletesByRun {
				break
			}
			deleted, kept, foreign, err := c.cleanTenant(ctx, t, refs, orphanDeletesByRun-res.Deleted)
			res.Deleted += deleted
			res.Kept += kept
			res.Foreign += foreign
			if err != nil {
				errs = append(errs, err)
			}
		}
		if len(page) < orphanListPage {
			c.after, res.Wrapped = "", true
			break
		}
		c.after = page[len(page)-1].Key
		if res.Deleted >= orphanDeletesByRun {
			break
		}
	}
	c.logger().InfoContext(ctx, "knowledge document orphan cleanup finished",
		slog.Int("scanned", res.Scanned), slog.Int("deleted", res.Deleted), slog.Int("kept", res.Kept), slog.Int("foreign", res.Foreign),
		slog.Int("skipped", res.Skipped), slog.Int("errors", len(errs)))
	return res, errors.Join(errs...)
}

func (c *OrphanCleaner) cleanTenant(ctx context.Context, tenant uuid.UUID, refs []objectRef, budget int) (deleted, kept, foreign int, err error) {
	ids := make([]uuid.UUID, 0, len(refs))
	for _, r := range refs {
		ids = append(ids, r.version)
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
		found, err := q.New(tx).ExistingKnowledgeDocumentVersionIDs(ctx, q.ExistingKnowledgeDocumentVersionIDsParams{TenantID: tenant, Ids: ids})
		if err != nil {
			return err
		}
		working, err := q.New(tx).ExistingKnowledgeWorkingIDs(ctx, q.ExistingKnowledgeWorkingIDsParams{TenantID: tenant, Ids: ids})
		if err != nil {
			return err
		}
		media, err := q.New(tx).ExistingKnowledgeMediaIDs(ctx, q.ExistingKnowledgeMediaIDsParams{TenantID: tenant, Ids: ids})
		for _, id := range slices.Concat(found, working, media) {
			known[id] = true
		}
		return err
	})
	if err != nil {
		return 0, 0, 0, fmt.Errorf("knowledge: orphan lookup: %w", err)
	}
	if !tenantExists {
		return 0, len(refs), 0, nil
	}
	var errs []error
	for _, r := range refs {
		if known[r.version] {
			kept++
			continue
		}
		if deleted >= budget {
			break
		}
		owner, err := c.d.Store.OwnerOf(ctx, r.key)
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
		if err := c.d.Store.Delete(ctx, r.key); err != nil {
			errs = append(errs, err)
			continue
		}
		deleted++
	}
	return deleted, kept, foreign, errors.Join(errs...)
}
