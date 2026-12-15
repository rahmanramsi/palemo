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

const (
	PlatformActorUser   = "user"
	PlatformActorSystem = "system"
	PlatformActorCLI    = "cli"
)

type PlatformEvent struct {
	Action    string
	ActorType string
	Before    Fields
	After     Fields
}

var platformSecretKeys = []string{"client_secret", "api_token", "key_integration", "registration_verification_secret",
	"webhook_secret", "client_id", "code", "registration_code", "token", "secret", "password"}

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
	withoutSecretKeys := func(f Fields) ([]byte, error) {
		out := Fields{}
		for k, v := range f {
			if !slices.Contains(platformSecretKeys, k) {
				out[k] = v
			}
		}
		return encode(out)
	}
	var err error
	if p.Before, err = withoutSecretKeys(ev.Before); err != nil {
		return err
	}
	if p.After, err = withoutSecretKeys(ev.After); err != nil {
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
