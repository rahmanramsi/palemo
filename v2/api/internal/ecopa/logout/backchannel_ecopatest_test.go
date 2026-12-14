package logout_test

// ECOPA §17 #17–#19 end to end: POST /oidc/backchannel-logout through the
// real root handler and the real oidcrp verifier, with logout tokens signed
// by the canonical fake Ecopa (internal/ecopa/ecopatest).

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/ecopatest"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	platformconfig "github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

const e2eOrigin = "https://palemo.test"

type bcEnv struct {
	db   *testdb.DB
	fake *ecopatest.Server
	root *handlers.EcopaRootHandlers
	logs *bytes.Buffer
}

func newBCEnv(t *testing.T) *bcEnv {
	t.Helper()
	d := testdb.New(t)
	ctx := context.Background()
	fake := ecopatest.New(t, ecopatest.Options{RedirectURI: e2eOrigin + oidcrp.CallbackPath})
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	kr, err := secretbox.ParseKeyring("t1:" + base64.StdEncoding.EncodeToString(raw))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(d.App, kr)
	for k, v := range map[string]string{
		ecopaconfig.KeyEcopaURL: fake.EcopaURL(), ecopaconfig.KeyRedirectURI: e2eOrigin + oidcrp.CallbackPath,
		ecopaconfig.KeyIntegrationStatus: ecopaconfig.StatusOn,
	} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	o := fake.Options()
	for k, v := range map[string]string{ecopaconfig.KeyClientID: o.ClientID, ecopaconfig.KeyClientSecret: o.ClientSecret} {
		if err := store.SetSecret(ctx, nil, k, []byte(v)); err != nil {
			t.Fatal(err)
		}
	}
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	rp := oidcrp.New(oidcrp.Options{Config: store, PublicOrigin: e2eOrigin, AllowInsecureHTTP: true,
		PKCE: platformconfig.PKCEAuto, Logger: logger})
	deps := &handlers.Deps{Pool: d.App, Logger: logger, Sessions: auth.NewService(d.App, auth.DefaultConfig, logger),
		Ecopa: &handlers.EcopaDeps{Config: store, RP: rp}}
	return &bcEnv{db: d, fake: fake, root: handlers.NewEcopaRoot(deps), logs: &logs}
}

func (e *bcEnv) post(tok string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(http.MethodPost, "/oidc/backchannel-logout", strings.NewReader(url.Values{"logout_token": {tok}}.Encode()))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	w := httptest.NewRecorder()
	e.root.OIDCBackchannelLogout(w, r)
	return w
}

// addSession inserts one live session (optionally with an IdP sid).
func addSession(t *testing.T, d *testdb.DB, tenant, user uuid.UUID, sid string) {
	t.Helper()
	d.Seed(t, tenant, func(tx pgx.Tx) error {
		h := sha256.Sum256([]byte(uuid.NewV7().String()))
		var sidArg any
		if sid != "" {
			sidArg = sid
		}
		_, err := tx.Exec(context.Background(), `INSERT INTO sessions (tenant_id, user_id, token_hash, oidc_sid, idle_expires_at, expires_at)
			VALUES ($1,$2,$3,$4, now()+interval '1 hour', now()+interval '2 hours')`, tenant, user, h[:], sidArg)
		return err
	})
}

func TestBackchannelLogoutEndToEnd(t *testing.T) {
	e := newBCEnv(t)
	d := e.db
	ctx := context.Background()
	tA, tB, tC := d.SeedTenant(t, "A"), d.SeedTenant(t, "B"), d.SeedTenant(t, "C")
	victimA := seedUser(t, d, tA, "sub-victim", "")      // 2 sessions
	victimB := seedUser(t, d, tB, "sub-victim", "")      // 2 sessions
	bystander := seedUser(t, d, tA, "sub-bystander", "") // 2 sessions, must survive
	sidHolder := seedUser(t, d, tC, "sub-other", "")     // 2 sessions without sid
	addSession(t, d, tC, sidHolder, "idp-sid-9")         // + 1 session with the IdP sid
	live := func(tenant, user uuid.UUID) int64 {
		return count(t, d, tenant, `SELECT count(*) FROM sessions WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL`, tenant, user)
	}
	totalLive := func() (n int64) {
		if err := d.Owner.QueryRow(ctx, `SELECT count(*) FROM sessions WHERE revoked_at IS NULL`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	before := totalLive()

	// #19: every malformed / malicious logout token → 400 invalid_token,
	// nothing revoked, no jti consumed.
	// The foreign kid goes first: the key set is then fetched for it, so a kid
	// still unknown right after a refresh is invalid (400). Inside the 60 s
	// refresh window an unknown kid is retryable (503, see below).
	kinds := []ecopatest.BadLogoutToken{ecopatest.LogoutForeignKID}
	for _, k := range ecopatest.AllBadLogoutTokens() {
		if k != ecopatest.LogoutForeignKID {
			kinds = append(kinds, k)
		}
	}
	for _, kind := range kinds {
		w := e.post(e.fake.BadLogoutTokenFor(kind, "sub-victim"))
		if w.Code != http.StatusBadRequest || !strings.Contains(w.Body.String(), `"invalid_token"`) {
			t.Errorf("%s: %d %s", kind, w.Code, w.Body)
		}
	}
	// Unknown kid inside the refresh window (possibly a key Ecopa just
	// rotated in): 503 so Ecopa retries after its backoff, never a permanent 400.
	if w := e.post(e.fake.BadLogoutTokenFor(ecopatest.LogoutForeignKID, "sub-victim")); w.Code != http.StatusServiceUnavailable {
		t.Errorf("foreign kid inside refresh window: %d %s", w.Code, w.Body)
	}
	if n := totalLive(); n != before {
		t.Fatalf("bad tokens revoked sessions: %d → %d", before, n)
	}
	var jtis int
	_ = d.Owner.QueryRow(ctx, `SELECT count(*) FROM oidc_logout_tokens`).Scan(&jtis)
	if jtis != 0 {
		t.Fatalf("bad tokens stored %d jti rows", jtis)
	}

	// #17: valid token with sub (+ sid) → all sessions of sub in all
	// tenants and the sessions carrying that sid; nobody else.
	c := e.fake.LogoutTokenClaims("sub-victim")
	c["sid"] = "idp-sid-9"
	c["jti"] = "JTI-REPLAY-0001"
	tok := e.fake.Sign(c)
	w := e.post(tok)
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"logged_out"`) {
		t.Fatalf("valid logout: %d %s", w.Code, w.Body)
	}
	if live(tA, victimA) != 0 || live(tB, victimB) != 0 {
		t.Fatal("sub sessions not revoked in every tenant")
	}
	if live(tA, bystander) != 2 {
		t.Fatal("other user's sessions revoked")
	}
	if live(tC, sidHolder) != 2 {
		t.Fatalf("sid sessions: live=%d, want 2 (only the sid session revoked)", live(tC, sidHolder))
	}
	audits := func() int64 {
		return count(t, d, tA, `SELECT count(*) FROM audit_events WHERE tenant_id=$1 AND action='session.revoked_by_idp'`, tA) +
			count(t, d, tB, `SELECT count(*) FROM audit_events WHERE tenant_id=$1 AND action='session.revoked_by_idp'`, tB)
	}
	if audits() != 2 {
		t.Fatalf("audit events = %d, want 2", audits())
	}

	// #18: replay of the same jti (even re-signed) → 200, no extra effect.
	addSession(t, d, tA, victimA, "")
	for _, replay := range []string{tok, e.fake.Sign(c)} {
		if w := e.post(replay); w.Code != http.StatusOK {
			t.Fatalf("replay: %d %s", w.Code, w.Body)
		}
	}
	if live(tA, victimA) != 1 || audits() != 2 {
		t.Fatalf("replay had effects: live=%d audits=%d", live(tA, victimA), audits())
	}
	// A fresh jti for the same sub works again (not a blanket block).
	if w := e.post(e.fake.LogoutToken("sub-victim")); w.Code != http.StatusOK || live(tA, victimA) != 0 {
		t.Fatalf("fresh jti: %d live=%d", w.Code, live(tA, victimA))
	}
	if strings.Contains(e.logs.String(), tok[:40]) {
		t.Fatal("logout token logged")
	}
}
