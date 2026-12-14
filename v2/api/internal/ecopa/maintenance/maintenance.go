// Package maintenance holds the periodic cleanup jobs (ECOPA.md §11, E9)
// and the per-organization audit retention purge (EXECUTION.md: E10
// rejected; migration 000017 audit_purge_expired / maint_list_tenants):
//   - oidc_login_states and oidc_pending_onboardings past expiry (hourly);
//   - oidc_logout_tokens with expires_at < now() − 1 day;
//   - ecopa_webhook_receipts older than 90 days;
//   - registration_verification_secret cleared 7 days after a final
//     registration status;
//   - audit_events older than tenants.audit_retention_days (daily, per
//     tenant, bounded batches through audit_purge_expired).
//
// Expired sessions and idempotency keys are already cleaned by
// auth.Service.Cleanup (PLAN §2c) and are not duplicated here.
//
// Every delete is bounded (batches through the expiry indexes, a cap per
// run); only counts are logged. Job args are empty structs (no secrets).
//
// Owner: ecopa-core. Register is called by cmd/api/main.go (signature fixed
// by the foundation).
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

// Job kinds and platform audit actions.
const (
	KindCleanup    = "maintenance_cleanup"
	KindAuditPurge = "audit_retention_purge"

	ActionAuditRetentionPurged      = "audit.retention_purged"
	ActionRegistrationSecretCleared = "ecopa.registration_secret_cleared" //nolint:gosec // audit action name, not a credential
)

// Retention constants (E9; not configurable yet).
const (
	// RegistrationSecretRetention: the verification secret is kept this
	// long after the registration reached a final status (Ecopa callback
	// retries end after ~10.5 h).
	RegistrationSecretRetention = 7 * 24 * time.Hour

	cleanupInterval = time.Hour
	purgeInterval   = 24 * time.Hour

	cleanupBatch      = 1000 // rows per DELETE statement
	cleanupMaxBatches = 100  // per table per run (100 000 rows)
	purgeBatch        = 2000 // audit rows per audit_purge_expired call
	purgeMaxCalls     = 500  // per tenant per run (1 000 000 rows)
	tenantPage        = 500  // tenants per maint_list_tenants page
	perTenantInAudit  = 100  // tenants listed individually in the platform audit
)

// FinalRegistrationActions are the platform audit actions that mark the
// moment a registration became final (approved/rejected callbacks written
// by ecopa/webhook, and the development-only CLI configuration).
var FinalRegistrationActions = []string{"ecopa.registration_approved", "ecopa.registration_rejected", "ecopa.dev_configured"}

// Deps are the dependencies of the maintenance workers.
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

// CleanupArgs is the hourly cleanup job (no fields: never secrets).
type CleanupArgs struct{}

// Kind implements river.JobArgs.
func (CleanupArgs) Kind() string { return KindCleanup }

// InsertOpts makes the job unique per hour (several instances, restarts).
func (CleanupArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{MaxAttempts: 3, UniqueOpts: river.UniqueOpts{ByPeriod: cleanupInterval}}
}

// AuditPurgeArgs is the daily audit retention purge job.
type AuditPurgeArgs struct{}

// Kind implements river.JobArgs.
func (AuditPurgeArgs) Kind() string { return KindAuditPurge }

// InsertOpts makes the job unique per day.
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

// Register adds the maintenance workers and periodic jobs to reg.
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

// CleanupResult counts what one cleanup run removed.
type CleanupResult struct {
	LoginStates               int64
	PendingOnboardings        int64
	LogoutTokens              int64
	WebhookReceipts           int64
	RegistrationSecretCleared bool
}

// Cleanup runs one cleanup pass. Each table is cleaned independently; the
// first error is returned after the other tables were attempted.
func Cleanup(ctx context.Context, d Deps) (CleanupResult, error) {
	var res CleanupResult
	var errs []error
	// Each closure builds its own q.New (no *q.Queries escapes to the heap):
	// a heap-allocated or method-value *q.Queries makes the linker keep the
	// type's method table (every query name, including the devlogin-only
	// ones) in the production binary (TestProductionBinaryHasNoDevLogin).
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
		for range cleanupMaxBatches {
			n, err := s.fn(ctx, cleanupBatch)
			if err != nil {
				errs = append(errs, fmt.Errorf("maintenance: clean %s: %w", s.name, err))
				break
			}
			*s.out += n
			if n < cleanupBatch {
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

// clearRegistrationSecret clears registration_verification_secret when the
// registration has been final (active/rejected) for longer than
// RegistrationSecretRetention, measured from the newest final platform
// audit event. Without such an event nothing is cleared (conservative).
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
		// Re-check inside the transaction (a new registration may have started).
		cur, err := d.Config.Load(ctx, tx)
		if err != nil {
			return err
		}
		if !cur.Final() || !cur.Has[config.KeyRegistrationVerification] {
			return nil
		}
		if err := d.Config.ClearSecret(ctx, tx, config.KeyRegistrationVerification); err != nil {
			return err
		}
		cleared = true
		return audit.RecordPlatform(ctx, tx, audit.PlatformEvent{
			Action: ActionRegistrationSecretCleared, ActorType: audit.PlatformActorSystem,
			Before: audit.Fields{"has_registration_verification_secret": true, "registration_status": cur.RegistrationStatus},
			After:  audit.Fields{"has_registration_verification_secret": false, "final_at": at.Time.UTC().Format(time.RFC3339)},
		})
	})
	if err != nil {
		return false, fmt.Errorf("maintenance: clear registration verification secret: %w", err)
	}
	return cleared, nil
}

// PurgeResult counts one audit retention run.
type PurgeResult struct {
	TenantsScanned int
	TenantsPurged  int
	Deleted        int64
	PerTenant      map[uuid.UUID]int64 // only tenants with deletions
}

// PurgeAuditRetention deletes, for every tenant, the audit_events older
// than the tenant's audit_retention_days through audit_purge_expired (the
// only DELETE path on audit_events; platform_audit_events is never
// touched), in bounded batches each in its own short transaction, and
// records one platform audit event "audit.retention_purged" with the
// counts. A failing tenant does not stop the others; the joined error makes
// River retry the run (the purge is idempotent).
func PurgeAuditRetention(ctx context.Context, d Deps) (PurgeResult, error) {
	res := PurgeResult{PerTenant: map[uuid.UUID]int64{}}
	var errs []error
	var after *uuid.UUID
	for {
		if err := ctx.Err(); err != nil {
			errs = append(errs, err)
			break
		}
		ids, err := q.New(d.Pool).GlobalMaintListTenants(ctx, q.GlobalMaintListTenantsParams{AfterID: after, PageSize: tenantPage})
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
		if len(ids) < tenantPage {
			break
		}
		last := ids[len(ids)-1]
		after = &last
	}

	per := make(map[string]int64, min(len(res.PerTenant), perTenantInAudit))
	for id, n := range res.PerTenant {
		if len(per) >= perTenantInAudit {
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

// purgeTenant calls audit_purge_expired until it deletes fewer rows than
// the batch (or the per-run cap is reached).
func purgeTenant(ctx context.Context, pool *pgxpool.Pool, tenant uuid.UUID) (int64, error) {
	var total int64
	for range purgeMaxCalls {
		var n int32
		err := db.InTx(ctx, pool, func(tx pgx.Tx) error {
			var err error
			n, err = q.New(tx).GlobalAuditPurgeExpired(ctx, q.GlobalAuditPurgeExpiredParams{TenantID: tenant, BatchSize: purgeBatch})
			return err
		})
		if err != nil {
			return total, err
		}
		total += int64(n)
		if n < purgeBatch {
			break
		}
	}
	return total, nil
}
