package logout_test

import (
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/ecopa/logout"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

// fakeVerifier maps raw tokens to claims (signature/claim checks are the
// verifier's job, tested in oidcrp); "bad" → invalid, "jwks-down" → unavailable.
type fakeVerifier map[string]oidcrp.LogoutClaims

func (f fakeVerifier) VerifyLogout(_ context.Context, raw string) (oidcrp.LogoutClaims, error) {
	switch raw {
	case "jwks-down":
		return oidcrp.LogoutClaims{}, oidcrp.ErrKeySetUnavailable
	}
	c, ok := f[raw]
	if !ok {
		return oidcrp.LogoutClaims{}, oidcrp.ErrInvalidToken
	}
	return c, nil
}

func seedUser(t *testing.T, d *testdb.DB, tenant uuid.UUID, sub, sid string) uuid.UUID {
	id := uuid.NewV7()
	d.Seed(t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		var subArg any
		if sub != "" {
			subArg = sub
		}
		if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, ecopa_sub) VALUES ($1,$2,$3,'U',$4)`,
			id, tenant, fmt.Sprintf("u%s@example.com", id.String()[:8]), subArg); err != nil {
			return err
		}
		for i := range 2 {
			h := sha256.Sum256(fmt.Appendf(nil, "%s-%d", id, i))
			var sidArg any
			if sid != "" {
				sidArg = sid
			}
			if _, err := tx.Exec(ctx, `INSERT INTO sessions (tenant_id, user_id, token_hash, oidc_sid, idle_expires_at, expires_at)
				VALUES ($1,$2,$3,$4, now()+interval '1 hour', now()+interval '2 hours')`, tenant, id, h[:], sidArg); err != nil {
				return err
			}
		}
		return nil
	})
	return id
}

func count(t *testing.T, d *testdb.DB, tenant uuid.UUID, sql string, args ...any) (n int64) {
	d.Seed(t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&n) })
	return n
}

func TestBackchannelLogout(t *testing.T) {
	d := testdb.New(t)
	tA, tB, tC := d.SeedTenant(t, "A"), d.SeedTenant(t, "B"), d.SeedTenant(t, "C")
	uA := seedUser(t, d, tA, "100", "")
	uB := seedUser(t, d, tB, "100", "")
	other := seedUser(t, d, tA, "200", "")
	sidUser := seedUser(t, d, tC, "", "kc-sid-1")
	exp := time.Now().Add(5 * time.Minute)
	v := fakeVerifier{
		"tok-100": {Issuer: "ecopa", Subject: "100", JTI: "j1", IssuedAt: time.Now(), ExpiresAt: exp},
		"tok-sid": {Issuer: "kc", SID: "kc-sid-1", JTI: "j2", IssuedAt: time.Now(), ExpiresAt: exp},
	}
	svc := &logout.Service{DB: d.App, Verifier: v}
	ctx := context.Background()
	live := func(tenant, user uuid.UUID) int64 {
		return count(t, d, tenant, `SELECT count(*) FROM sessions WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL`, tenant, user)
	}

	// Invalid token → 400 invalid_token, sessions intact; JWKS down → transient (503).
	if r, err := svc.Logout(ctx, "bad"); err != nil || r.HTTPStatus != http.StatusBadRequest || r.Error != "invalid_token" {
		t.Fatalf("invalid: %+v %v", r, err)
	}
	if _, err := svc.Logout(ctx, "jwks-down"); err == nil {
		t.Fatal("jwks failure must be transient")
	}
	if live(tA, uA) != 2 {
		t.Fatal("sessions touched by an invalid token")
	}

	// An open case-2 onboarding of sub 100 (no tenant yet) is closed (AUTHN-1).
	pendingHash := make([]byte, 32)
	pendingHash[0] = 1
	d.Seed(t, uuid.Nil(), func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO oidc_pending_onboardings (token_hash, ecopa_sub,
			ecopa_organization_id, organization_name, email, display_name, can_create_workspace, expires_at)
			VALUES ($1,'100','org-new','New Org','owner@example.com','Owner',true, now()+interval '15 minutes')`, pendingHash)
		return err
	})

	// Valid token: every session of sub in every tenant, nobody else.
	r, err := svc.Logout(ctx, "tok-100")
	if err != nil || r.HTTPStatus != 200 || r.Status != "logged_out" || r.Revoked != 4 {
		t.Fatalf("logout: %+v %v", r, err)
	}
	if live(tA, uA)+live(tB, uB) != 0 || live(tA, other) != 2 || live(tC, sidUser) != 2 {
		t.Fatal("wrong sessions revoked")
	}
	if count(t, d, uuid.Nil(), `SELECT count(*) FROM oidc_pending_onboardings WHERE token_hash=$1 AND used_at IS NULL`, pendingHash) != 0 {
		t.Fatal("pending onboarding survived back-channel logout")
	}
	if count(t, d, tA, `SELECT count(*) FROM audit_events WHERE tenant_id=$1 AND action='session.revoked_by_idp' AND entity_id=$2`, tA, uA) != 1 ||
		count(t, d, tB, `SELECT count(*) FROM audit_events WHERE tenant_id=$1 AND action='session.revoked_by_idp'`, tB) != 1 {
		t.Fatal("audit per tenant missing")
	}

	// Replay of the jti: 200 without further effect (new session stays live).
	d.Seed(t, tA, func(tx pgx.Tx) error {
		h := sha256.Sum256([]byte("fresh"))
		_, err := tx.Exec(ctx, `INSERT INTO sessions (tenant_id, user_id, token_hash, idle_expires_at, expires_at)
			VALUES ($1,$2,$3, now()+interval '1 hour', now()+interval '2 hours')`, tA, uA, h[:])
		return err
	})
	r, err = svc.Logout(ctx, "tok-100")
	if err != nil || r.HTTPStatus != 200 || !r.Replay || live(tA, uA) != 1 {
		t.Fatalf("replay: %+v %v live=%d", r, err, live(tA, uA))
	}
	if count(t, d, tA, `SELECT count(*) FROM audit_events WHERE tenant_id=$1 AND action='session.revoked_by_idp'`, tA) != 1 {
		t.Fatal("replay audited again")
	}

	// sid-only token (other IdPs, e.g. Keycloak): sessions with that sid.
	if r, err := svc.Logout(ctx, "tok-sid"); err != nil || r.Revoked != 2 || live(tC, sidUser) != 0 {
		t.Fatalf("sid logout: %+v %v", r, err)
	}
}

// TestBackchannelLogoutRequestShape: form only, exactly one logout_token.
func TestBackchannelLogoutRequestShape(t *testing.T) {
	h := handlers.NewEcopaRoot(&handlers.Deps{})
	for _, c := range []struct{ ct, body string }{
		{"application/json", `{"logout_token":"x"}`},
		{"application/x-www-form-urlencoded", ""},
		{"application/x-www-form-urlencoded", "logout_token=a&logout_token=b"},
	} {
		req := httptest.NewRequest(http.MethodPost, "/oidc/backchannel-logout", strings.NewReader(c.body))
		req.Header.Set("Content-Type", c.ct)
		w := httptest.NewRecorder()
		h.OIDCBackchannelLogout(w, req)
		if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), `"invalid_request"`) {
			t.Errorf("%s %q: %d %s", c.ct, c.body, w.Code, w.Body)
		}
	}
	// Valid shape but no verifier wired → 503 (retry), never 4xx.
	req := httptest.NewRequest(http.MethodPost, "/oidc/backchannel-logout", strings.NewReader("logout_token=abc"))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w := httptest.NewRecorder()
	h.OIDCBackchannelLogout(w, req)
	if w.Code != http.StatusServiceUnavailable {
		t.Errorf("unwired: %d", w.Code)
	}
}
