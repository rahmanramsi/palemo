package maintenance

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/jobs"
)

const (
	KindCleanup    = "maintenance_cleanup"
	KindAuditPurge = "audit_retention_purge"

	ActionAuditRetentionPurged      = "audit.retention_purged"
	ActionRegistrationSecretCleared = "ecopa.registration_secret_cleared" //nolint:gosec
)

const (
	RegistrationSecretRetention = 7 * 24 * time.Hour

	cleanupInterval = time.Hour
	purgeInterval   = 24 * time.Hour

	cleanupRowsPerDelete            = 1000
	cleanupMaxBatchesPerTablePerRun = 100
	auditRowsPerPurgeCall           = 2000
	purgeMaxCallsPerTenantPerRun    = 500
	tenantsPerListPage              = 500
	maxTenantsListedInPlatformAudit = 100
)

var FinalRegistrationActions = []string{"ecopa.registration_approved", "ecopa.registration_rejected", "ecopa.dev_configured"}

type Deps struct {
	Pool   *pgxpool.Pool
	Logger *slog.Logger
	Config *config.Store
}

func (d Deps) logger() *slog.Logger {
	if d.Logger != nil {
		return d.Logger
	}
	return slog.Default()
}

type CleanupArgs struct{}

func (CleanupArgs) Kind() string { return KindCleanup }

func (CleanupArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByPeriod: cleanupInterval}}
}

type AuditPurgeArgs struct{}

func (AuditPurgeArgs) Kind() string { return KindAuditPurge }

func (AuditPurgeArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 5, UniqueOpts: river.UniqueOpts{ByPeriod: purgeInterval}}
}

type cleanupWorker struct {
	river.WorkerDefaults[CleanupArgs]
	d Deps
}

func (w *cleanupWorker) Work(ctx context.Context, _ *river.Job[CleanupArgs]) error {
	_, err := Cleanup(ctx, w.d)
	return err
}

func (w *cleanupWorker) Timeout(*river.Job[CleanupArgs]) time.Duration { return 5 * time.Minute }

type purgeWorker struct {
	river.WorkerDefaults[AuditPurgeArgs]
	d Deps
}

func (w *purgeWorker) Work(ctx context.Context, _ *river.Job[AuditPurgeArgs]) error {
	_, err := PurgeAuditRetention(ctx, w.d)
	return err
}

func (w *purgeWorker) Timeout(*river.Job[AuditPurgeArgs]) time.Duration { return 30 * time.Minute }

func Register(reg *jobs.Registry, d Deps) {
	if reg == nil || d.Pool == nil {
		return
	}
	jobs.AddWorker(reg, &cleanupWorker{d: d})
	jobs.AddWorker(reg, &purgeWorker{d: d})
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(cleanupInterval),
		func() (river.JobArgs, *river.InsertOpts) { return CleanupArgs{}, nil },
		&river.PeriodicJobOpts{ID: KindCleanup, RunOnStart: true}))
	reg.AddPeriodic(river.NewPeriodicJob(river.PeriodicInterval(purgeInterval),
		func() (river.JobArgs, *river.InsertOpts) { return AuditPurgeArgs{}, nil },
		&river.PeriodicJobOpts{ID: KindAuditPurge, RunOnStart: true}))
}

type CleanupResult struct {
	LoginStates               int64
	PendingOnboardings        int64
	LogoutTokens              int64
	WebhookReceipts           int64
	RegistrationSecretCleared bool
}

func Cleanup(ctx context.Context, d Deps) (CleanupResult, error) {
	var res CleanupResult
	var errs []error
	steps := []struct {
		name string
		out  *int64
		fn   func(context.Context, int32) (int64, error)
	}{
		{"oidc_login_states", &res.LoginStates, func(ctx context.Context, n int32) (int64, error) {
			return q.New(d.Pool).GlobalDeleteExpiredLoginStates(ctx, n)
		}},
		{"oidc_pending_onboardings", &res.PendingOnboardings, func(ctx context.Context, n int32) (int64, error) {
			return q.New(d.Pool).GlobalDeleteExpiredPendingOnboardings(ctx, n)
		}},
		{"oidc_logout_tokens", &res.LogoutTokens, func(ctx context.Context, n int32) (int64, error) {
			return q.New(d.Pool).GlobalDeleteExpiredLogoutTokens(ctx, n)
		}},
		{"ecopa_webhook_receipts", &res.WebhookReceipts, func(ctx context.Context, n int32) (int64, error) {
			return q.New(d.Pool).GlobalDeleteOldWebhookReceipts(ctx, n)
		}},
	}
	for _, s := range steps {
		for range cleanupMaxBatchesPerTablePerRun {
			n, err := s.fn(ctx, cleanupRowsPerDelete)
			if err != nil {
				errs = append(errs, fmt.Errorf("maintenance: clean %s: %w", s.name, err))
				break
			}
			*s.out += n
			if n < cleanupRowsPerDelete {
				break
			}
		}
	}
	cleared, err := clearRegistrationSecret(ctx, d, time.Now())
	if err != nil {
		errs = append(errs, err)
	}
	res.RegistrationSecretCleared = cleared
	d.logger().InfoContext(ctx, "maintenance cleanup finished",
		slog.Int64("login_states", res.LoginStates), slog.Int64("pending_onboardings", res.PendingOnboardings),
		slog.Int64("logout_tokens", res.LogoutTokens), slog.Int64("webhook_receipts", res.WebhookReceipts),
		slog.Bool("registration_secret_cleared", cleared), slog.Int("errors", len(errs)))
	return res, errors.Join(errs...)
}

func clearRegistrationSecret(ctx context.Context, d Deps, now time.Time) (bool, error) {
	if d.Config == nil {
		return false, nil
	}
	v, err := d.Config.Load(ctx, nil)
	if err != nil {
		return false, fmt.Errorf("maintenance: load ecopa config: %w", err)
	}
	if !v.Final() || !v.Has[config.KeyRegistrationVerification] {
		return false, nil
	}
	cleared := false
	err = db.InTx(ctx, d.Pool, func(tx pgx.Tx) error {
		at, err := q.New(tx).GlobalLatestPlatformAuditAt(ctx, FinalRegistrationActions)
		if errors.Is(err, pgx.ErrNoRows) || (err == nil && !at.Valid) {
			d.logger().InfoContext(ctx, "maintenance: registration is final but no final event is recorded; verification secret kept")
			return nil
		}
		if err != nil {
			return err
		}
		if now.Sub(at.Time) < RegistrationSecretRetention {
			return nil
		}
		recheckedInTx, err := d.Config.Load(ctx, tx)
		if err != nil {
			return err
		}
		if !recheckedInTx.Final() || !recheckedInTx.Has[config.KeyRegistrationVerification] {
			return nil
		}
		if err := d.Config.ClearSecret(ctx, tx, config.KeyRegistrationVerification); err != nil {
			return err
		}
		cleared = true
		return audit.RecordPlatform(ctx, tx, audit.PlatformEvent{
			Action: ActionRegistrationSecretCleared, ActorType: audit.PlatformActorSystem,
			Before: audit.Fields{"has_registration_verification_secret": true, "registration_status": recheckedInTx.RegistrationStatus},
			After:  audit.Fields{"has_registration_verification_secret": false, "final_at": at.Time.UTC().Format(time.RFC3339)},
		})
	})
	if err != nil {
		return false, fmt.Errorf("maintenance: clear registration verification secret: %w", err)
	}
	return cleared, nil
}

type PurgeResult struct {
	TenantsScanned int
	TenantsPurged  int
	Deleted        int64
	PerTenant      map[uuid.UUID]int64
}

func PurgeAuditRetention(ctx context.Context, d Deps) (PurgeResult, error) {
	res := PurgeResult{PerTenant: map[uuid.UUID]int64{}}
	var errs []error
	var after *uuid.UUID
	for {
		if err := ctx.Err(); err != nil {
			errs = append(errs, err)
			break
		}
		ids, err := q.New(d.Pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantsPerListPage})
		if err != nil {
			errs = append(errs, fmt.Errorf("maintenance: list tenants: %w", err))
			break
		}
		for _, id := range ids {
			res.TenantsScanned++
			n, err := purgeTenant(ctx, d.Pool, id)
			if n > 0 {
				res.TenantsPurged++
				res.Deleted += n
				res.PerTenant[id] = n
			}
			if err != nil {
				errs = append(errs, fmt.Errorf("maintenance: purge tenant %s: %w", id, err))
			}
		}
		if len(ids) < tenantsPerListPage {
			break
		}
		last := ids[len(ids)-1]
		after = &last
	}

	per := make(map[string]int64, min(len(res.PerTenant), maxTenantsListedInPlatformAudit))
	for id, n := range res.PerTenant {
		if len(per) >= maxTenantsListedInPlatformAudit {
			break
		}
		per[id.String()] = n
	}
	recErr := audit.RecordPlatform(context.WithoutCancel(ctx), d.Pool, audit.PlatformEvent{
		Action: ActionAuditRetentionPurged, ActorType: audit.PlatformActorSystem,
		After: audit.Fields{"tenants_scanned": res.TenantsScanned, "tenants_purged": res.TenantsPurged,
			"deleted": res.Deleted, "per_tenant": per, "per_tenant_truncated": len(res.PerTenant) > len(per),
			"errors": len(errs)},
	})
	if recErr != nil {
		errs = append(errs, recErr)
	}
	d.logger().InfoContext(ctx, "audit retention purge finished",
		slog.Int("tenants_scanned", res.TenantsScanned), slog.Int("tenants_purged", res.TenantsPurged),
		slog.Int64("deleted", res.Deleted), slog.Int("errors", len(errs)))
	return res, errors.Join(errs...)
}

func purgeTenant(ctx context.Context, pool *pgxpool.Pool, tenant uuid.UUID) (int64, error) {
	var total int64
	for range purgeMaxCallsPerTenantPerRun {
		var n int32
		err := db.InTx(ctx, pool, func(tx pgx.Tx) error {
			var err error
			n, err = q.New(tx).GlobalAuditPurgeExpired(ctx, q.GlobalAuditPurgeExpiredParams{TenantID: tenant, BatchSize: auditRowsPerPurgeCall})
			return err
		})
		if err != nil {
			return total, err
		}
		total += int64(n)
		if n < auditRowsPerPurgeCall {
			break
		}
	}
	return total, nil
}
