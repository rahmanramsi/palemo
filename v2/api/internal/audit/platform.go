package audit

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"uuid"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Platform actor types (platform_audit_events.actor_type).
const (
	PlatformActorUser   = "user"   // a platform_admin via /api/v1/platform/*
	PlatformActorSystem = "system" // webhook, job
	PlatformActorCLI    = "cli"    // `palemo-api ecopa …` on the server
)

// PlatformEvent is one instance-level mutation (ECOPA.md P7): registration,
// api_token, integration status, tenant linking, reconciliation summary.
// Before/After must never contain secret values; keys that look secret are
// dropped (secretKeys) as a last line of defence.
type PlatformEvent struct {
	Action string // e.g. "ecopa.registration_prepared", "ecopa.api_token_set"
	// ActorType is PlatformActor*. For PlatformActorUser the actor (tenant +
	// user) is taken from ctx (session), never from the caller.
	ActorType string
	Before    Fields
	After     Fields
}

// platformSecretKeys are removed from platform before/after.
var platformSecretKeys = []string{"client_secret", "api_token", "key_integration", "registration_verification_secret",
	"webhook_secret", "client_id", "code", "registration_code", "token", "secret", "password"}

// RecordPlatform writes ev to platform_audit_events through db (a pgx.Tx or
// pool for CLI commands without a transaction). It is append-only.
func RecordPlatform(ctx context.Context, db q.DBTX, ev PlatformEvent) error {
	if ev.Action == "" {
		return errors.New("audit: platform action is required")
	}
	p := q.GlobalInsertPlatformAuditEventParams{ActorType: ev.ActorType, Action: ev.Action}
	switch ev.ActorType {
	case PlatformActorUser:
		tenant, ok1 := reqctx.TenantID(ctx)
		actor, ok2 := reqctx.ActorID(ctx)
		if !ok1 || !ok2 || tenant == uuid.Nil() || actor == uuid.Nil() {
			return errors.New("audit: platform user event without a session actor")
		}
		p.ActorTenantID, p.ActorID = &tenant, &actor
	case PlatformActorSystem, PlatformActorCLI:
	default:
		return fmt.Errorf("audit: unknown platform actor type %q", ev.ActorType)
	}
	clean := func(f Fields) ([]byte, error) {
		out := Fields{}
		for k, v := range f {
			if !slices.Contains(platformSecretKeys, k) {
				out[k] = v
			}
		}
		return encode(out)
	}
	var err error
	if p.Before, err = clean(ev.Before); err != nil {
		return err
	}
	if p.After, err = clean(ev.After); err != nil {
		return err
	}
	if rid := reqctx.RequestID(ctx); rid != "" {
		p.RequestID = pgtype.Text{String: rid, Valid: true}
	}
	if err := q.New(db).GlobalInsertPlatformAuditEvent(ctx, p); err != nil {
		return fmt.Errorf("audit: insert platform event: %w", err)
	}
	return nil
}
