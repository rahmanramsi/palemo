package maintenance

import (
	"bytes"
	"context"
	"encoding/base64"
	"log/slog"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

func exec(t *testing.T, d *testdb.DB, sql string, args ...any) {
	t.Helper()
	if _, err := d.Owner.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func TestCleanup(t *testing.T) {
	d := testdb.New(t)
	ctx := context.Background()
	kr, _ := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{7}, 32)))
	store := config.NewStore(d.App, kr)

	exec(t, d, `INSERT INTO oidc_login_states (state_hash, binding_hash, return_to, created_at, expires_at)
		VALUES (sha256('a'), sha256('b'), '/', now() - interval '1 hour', now() - interval '50 minutes'),
		       (sha256('c'), sha256('d'), '/', now(), now() + interval '10 minutes')`)
	exec(t, d, `INSERT INTO oidc_logout_tokens (issuer, jti, expires_at) VALUES ('ecopa','old', now() - interval '2 days'), ('ecopa','new', now())`)
	exec(t, d, `INSERT INTO ecopa_webhook_receipts (event_id, event, delivery_id, occurred_at, status, received_at)
		VALUES ('e1','user.updated','d1', now(), 'applied', now() - interval '91 days'), ('e2','user.updated','d2', now(), 'applied', now())`)
	// Registration final 8 days ago: the verification secret is cleared.
	if err := store.SetSecret(ctx, d.Owner, config.KeyRegistrationVerification, []byte("8F4A2C1D7E9B0A1B2C3D4E5F60718293")); err != nil {
		t.Fatal(err)
	}
	if err := store.Set(ctx, d.Owner, config.KeyRegistrationStatus, config.RegistrationActive); err != nil {
		t.Fatal(err)
	}
	exec(t, d, `INSERT INTO platform_audit_events (actor_type, action, created_at) VALUES ('system','ecopa.registration_approved', now() - interval '8 days')`)

	var logs bytes.Buffer
	res, err := Cleanup(ctx, Deps{Pool: d.App, Config: store, Logger: slog.New(slog.NewJSONHandler(&logs, nil))})
	if err != nil {
		t.Fatal(err)
	}
	if res.LoginStates != 1 || res.LogoutTokens != 1 || res.WebhookReceipts != 1 || !res.RegistrationSecretCleared {
		t.Fatalf("result %+v", res)
	}
	v, _ := store.Load(ctx, nil)
	if v.Has[config.KeyRegistrationVerification] {
		t.Fatal("verification secret not cleared")
	}
	if strings.Contains(logs.String(), "8F4A2C1D") {
		t.Fatal("log leaks the secret")
	}

	// A recent final status keeps the secret.
	_ = store.SetSecret(ctx, d.Owner, config.KeyRegistrationVerification, []byte("8F4A2C1D7E9B0A1B2C3D4E5F60718293"))
	exec(t, d, `INSERT INTO platform_audit_events (actor_type, action) VALUES ('system','ecopa.registration_rejected')`)
	if res, err := Cleanup(ctx, Deps{Pool: d.App, Config: store}); err != nil || res.RegistrationSecretCleared {
		t.Fatalf("recent final status cleared the secret: %+v %v", res, err)
	}
}

func TestAuditRetentionPurge(t *testing.T) {
	d := testdb.New(t)
	ctx := context.Background()
	a, b := d.SeedTenant(t, "A"), d.SeedTenant(t, "B")
	seed := func(tenant uuid.UUID, retention int, ages ...int) {
		d.Seed(t, tenant, func(tx pgx.Tx) error { //nolint:contextcheck // test fixture
			if _, err := tx.Exec(ctx, `UPDATE tenants SET audit_retention_days = $2 WHERE id = $1`, tenant, retention); err != nil {
				return err
			}
			for _, age := range ages {
				if _, err := tx.Exec(ctx, `INSERT INTO audit_events (tenant_id, actor_type, action, entity_type, created_at)
					VALUES ($1, 'system', 'x.y', 'tenant', now() - make_interval(days => $2))`, tenant, age); err != nil {
					return err
				}
			}
			return nil
		})
	}
	seed(a, 30, 40, 31, 10)
	seed(b, 365, 40, 400)

	// The runtime role still cannot delete audit events directly.
	if _, err := d.App.Exec(ctx, `DELETE FROM audit_events`); err == nil {
		t.Fatal("palemo_app deleted audit events")
	}

	res, err := PurgeAuditRetention(ctx, Deps{Pool: d.App})
	if err != nil {
		t.Fatal(err)
	}
	if res.TenantsScanned != 2 || res.TenantsPurged != 2 || res.Deleted != 3 || res.PerTenant[a] != 2 || res.PerTenant[b] != 1 {
		t.Fatalf("result %+v", res)
	}
	count := func(tenant uuid.UUID) (n int) {
		d.Seed(t, tenant, func(tx pgx.Tx) error { //nolint:contextcheck // test fixture
			return tx.QueryRow(ctx, `SELECT count(*) FROM audit_events WHERE tenant_id = $1`, tenant).Scan(&n)
		})
		return n
	}
	if count(a) != 1 || count(b) != 1 {
		t.Fatalf("remaining a=%d b=%d", count(a), count(b))
	}
	var after string
	if err := d.Owner.QueryRow(ctx, `SELECT after::text FROM platform_audit_events WHERE action = 'audit.retention_purged'`).Scan(&after); err != nil ||
		!strings.Contains(after, `"deleted": 3`) {
		t.Fatalf("platform audit: %q %v", after, err)
	}
	// Second run: nothing more to delete.
	if res, err := PurgeAuditRetention(ctx, Deps{Pool: d.App}); err != nil || res.Deleted != 0 {
		t.Fatalf("second run %+v %v", res, err)
	}
}
