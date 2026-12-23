package onboarding_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/ecopatest"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/ecopa/onboarding"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	platformconfig "github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

type ssoEnv struct {
	t        *testing.T
	db       *testdb.DB
	fake     *ecopatest.Server
	rp       *oidcrp.RP
	root     *handlers.EcopaRootHandlers
	api      *handlers.EcopaAuthHandlers
	sessions *auth.Service
	logs     *bytes.Buffer
	clock    *fakeClock
}

type fakeClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *fakeClock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *fakeClock) add(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

func newSSO(t *testing.T) *ssoEnv {
	t.Helper()
	d := testdb.New(t)
	ctx := context.Background()
	clk := &fakeClock{t: time.Now()}
	fake := ecopatest.New(t, ecopatest.Options{RedirectURI: origin + oidcrp.CallbackPath, Now: clk.now})
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	kr, err := secretbox.ParseKeyring("t1:" + base64.StdEncoding.EncodeToString(raw))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(d.App, kr)
	for k, v := range map[string]string{
		ecopaconfig.KeyEcopaURL: fake.EcopaURL(), ecopaconfig.KeyRedirectURI: origin + oidcrp.CallbackPath,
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
	rp := oidcrp.New(oidcrp.Options{Config: store, PublicOrigin: origin, AllowInsecureHTTP: true,
		PKCE: platformconfig.PKCEAuto, Logger: logger, Now: clk.now})
	sessions := auth.NewService(d.App, auth.DefaultConfig, logger)
	deps := &handlers.Deps{Pool: d.App, Logger: logger, Sessions: sessions,
		Ecopa: &handlers.EcopaDeps{Config: store, RP: rp}, EcopaProfileURL: store.ProfileURL}
	return &ssoEnv{t: t, db: d, fake: fake, rp: rp, root: handlers.NewEcopaRoot(deps),
		api: &handlers.EcopaAuthHandlers{Deps: deps}, sessions: sessions, logs: &logs, clock: clk}
}

func (e *ssoEnv) begin(returnTo string) (string, *http.Cookie) {
	e.t.Helper()
	w := httptest.NewRecorder()
	e.root.EcopaLoginRedirect(w, httptest.NewRequest("GET", "/auth/ecopa/redirect?return_to="+url.QueryEscape(returnTo), nil))
	resp := w.Result()
	defer func() { _ = resp.Body.Close() }()
	b := cookieFrom(resp, handlers.OIDCBindingCookie)
	if resp.StatusCode != http.StatusFound || b == nil {
		e.t.Fatalf("redirect: %d %s", resp.StatusCode, w.Body)
	}
	return resp.Header.Get("Location"), b
}

func (e *ssoEnv) authorize(authURL string, id ecopatest.Identity) *url.URL {
	e.t.Helper()
	e.fake.SetIdentity(id)
	loc, err := e.fake.Authorize(authURL)
	if err != nil {
		e.t.Fatal(err)
	}
	u, err := url.Parse(loc)
	if err != nil || u.Query().Get("code") == "" {
		e.t.Fatalf("authorize answered %q", loc)
	}
	return u
}

type outcome struct {
	Header  http.Header
	cookies []*http.Cookie
}

func (o outcome) cookie(name string) *http.Cookie {
	for _, c := range o.cookies {
		if c.Name == name {
			return c
		}
	}
	return nil
}

func (e *ssoEnv) callbackURL(cb *url.URL, binding *http.Cookie) outcome {
	e.t.Helper()
	r := httptest.NewRequest("GET", cb.RequestURI(), nil)
	if binding != nil {
		r.AddCookie(binding)
	}
	w := httptest.NewRecorder()
	e.root.EcopaLoginCallback(w, r)
	if w.Code != http.StatusFound {
		e.t.Fatalf("callback: %d %s", w.Code, w.Body)
	}
	resp := w.Result()
	defer func() { _ = resp.Body.Close() }()
	return outcome{Header: resp.Header, cookies: resp.Cookies()}
}

func (e *ssoEnv) loginAs(id ecopatest.Identity, returnTo string) outcome {
	e.t.Helper()
	authURL, b := e.begin(returnTo)
	return e.callbackURL(e.authorize(authURL, id), b)
}

func (e *ssoEnv) identityOf(resp outcome) auth.Identity {
	e.t.Helper()
	sc := resp.cookie(auth.CookieName)
	if sc == nil {
		e.t.Fatalf("no session cookie (Location %s)", resp.Header.Get("Location"))
	}
	r := httptest.NewRequest("GET", "/api/v1/me", nil)
	r.AddCookie(sc)
	id, err := e.sessions.Resolve(context.Background(), r)
	if err != nil {
		e.t.Fatalf("resolve: %v", err)
	}
	return id
}

func (e *ssoEnv) ownerCount(sql string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.db.Owner.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func person(sub, org string) ecopatest.Identity {
	id := ecopatest.Identity{Sub: sub, Email: sub + "@example.com", Name: "P " + sub}
	if org != "" {
		id.Organization = &ecopatest.Organization{ID: org, Slug: org, Name: "Org " + org}
	}
	return id
}

const errState = "/login?error=ecopa_state_invalid"

func TestSSOStateRejectedBeforeCodeExchange(t *testing.T) {
	e := newSSO(t)
	seedOrgTenant(t, e.db, "org-a")
	id := person("s-1", "org-a")

	authURL, b := e.begin("/")
	cb := e.authorize(authURL, id)
	authURL2, b2 := e.begin("/")
	cb2 := e.authorize(authURL2, id)
	noState := *cb
	qv := noState.Query()
	qv.Del("state")
	noState.RawQuery = qv.Encode()
	unknown := *cb
	qv = unknown.Query()
	qv.Set("state", "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")
	unknown.RawQuery = qv.Encode()

	for name, resp := range map[string]outcome{
		"missing state":          e.callbackURL(&noState, b),
		"unknown state":          e.callbackURL(&unknown, b),
		"missing binding cookie": e.callbackURL(cb, nil),
		"binding of other flow":  e.callbackURL(cb, b2),
		"malformed binding":      e.callbackURL(cb, &http.Cookie{Name: handlers.OIDCBindingCookie, Value: "short"}),
	} {
		if l := resp.Header.Get("Location"); l != errState || resp.cookie(auth.CookieName) != nil {
			t.Errorf("%s: Location %s", name, l)
		}
	}
	authURL3, b3 := e.begin("/")
	cb3 := e.authorize(authURL3, id)
	if _, err := e.db.Owner.Exec(context.Background(), `UPDATE oidc_login_states SET created_at = now() - interval '20 minutes', expires_at = now() - interval '1 second'
		WHERE state_hash = sha256(convert_to($1, 'UTF8'))`, cb3.Query().Get("state")); err != nil {
		t.Fatal(err)
	}
	if l := e.callbackURL(cb3, b3).Header.Get("Location"); l != errState {
		t.Errorf("expired state: %s", l)
	}
	if n := e.fake.TokenCalls(); n != 0 {
		t.Fatalf("token endpoint called %d times before state validation", n)
	}
	for _, f := range []struct {
		cb *url.URL
		b  *http.Cookie
	}{{cb, b}, {cb2, b2}} {
		if l := e.callbackURL(f.cb, f.b).Header.Get("Location"); l != "/" {
			t.Fatalf("valid flow: %s", l)
		}
	}
	calls := e.fake.TokenCalls()
	if l := e.callbackURL(cb, b).Header.Get("Location"); l != errState || e.fake.TokenCalls() != calls {
		t.Fatalf("reused state: %s (token calls %d → %d)", l, calls, e.fake.TokenCalls())
	}
}

func TestSSOMaliciousIDTokensRejectedAtCallback(t *testing.T) {
	e := newSSO(t)
	tenant := seedOrgTenant(t, e.db, "org-a")
	id := person("evil-sub", "org-a")
	for _, kind := range append(ecopatest.AllBadIDTokens(), ecopatest.IDWithNonce) {
		e.fake.OverrideNextIDToken(func(ident ecopatest.Identity, aud string) string {
			return e.fake.BadIDTokenFor(kind, ident, aud)
		})
		resp := e.loginAs(id, "/")
		if l := resp.Header.Get("Location"); l != "/login?error=ecopa_token_invalid" || resp.cookie(auth.CookieName) != nil {
			t.Errorf("%s: Location %s", kind, l)
		}
	}
	if n := e.ownerCount(`SELECT count(*) FROM users WHERE tenant_id = $1`, tenant); n != 0 {
		t.Fatalf("%d users created from rejected tokens", n)
	}
	if n := e.ownerCount(`SELECT count(*) FROM sessions`); n != 0 {
		t.Fatalf("%d sessions created from rejected tokens", n)
	}
	if l := e.loginAs(id, "/").Header.Get("Location"); l != "/" {
		t.Fatalf("valid token: %s", l)
	}
}

func TestSSOJWKSStormBounded(t *testing.T) {
	e := newSSO(t)
	ctx := context.Background()
	id := person("s-1", "org-a")
	if _, err := e.rp.VerifyIDToken(ctx, e.fake.IDToken(id)); err != nil {
		t.Fatalf("valid token: %v", err)
	}
	base := e.fake.JWKSFetches()
	for window := range 3 {
		for range 40 {
			if _, err := e.rp.VerifyIDToken(ctx, e.fake.ForeignKIDToken(e.fake.IDTokenClaims(id))); err == nil {
				t.Fatal("foreign kid accepted")
			}
		}
		if n := e.fake.JWKSFetches() - base; n > window {
			t.Fatalf("window %d: %d JWKS fetches, want ≤ %d", window, n, window)
		}
		e.clock.add(61 * time.Second)
	}
	if n := e.fake.JWKSFetches() - base; n < 1 {
		t.Fatalf("no refresh at all after %d windows", n)
	}
}

func TestSSOReturnToOpenRedirect(t *testing.T) {
	e := newSSO(t)
	seedOrgTenant(t, e.db, "org-a")
	for _, rt := range []string{"https://evil.example/x", "//evil.example", "/\\evil.example", "http:/evil", "/%5Cevil"} {
		resp := e.loginAs(person("s-rt", "org-a"), rt)
		l := resp.Header.Get("Location")
		if rt == "/%5Cevil" {
			if strings.HasPrefix(l, "//") || strings.HasPrefix(l, "/\\") {
				t.Errorf("%q → %q", rt, l)
			}
			continue
		}
		if l != "/" {
			t.Errorf("return_to %q → Location %q, want /", rt, l)
		}
	}
	if l := e.loginAs(person("s-rt", "org-a"), "/projects?tab=1").Header.Get("Location"); l != "/projects?tab=1" {
		t.Fatalf("relative return_to lost: %s", l)
	}
}

func TestSSOIdentityTenantAndRoleRules(t *testing.T) {
	e := newSSO(t)
	ctx := context.Background()
	tA := seedOrgTenant(t, e.db, "org-a")
	tB := seedOrgTenant(t, e.db, "org-b")

	alice := person("alice", "org-a")
	a1 := e.identityOf(e.loginAs(alice, "/"))
	alice.Email = "alice.new@example.com"
	a2 := e.identityOf(e.loginAs(alice, "/"))
	if a1.Principal.UserID != a2.Principal.UserID || a2.Email != "alice.new@example.com" {
		t.Fatalf("email change: %v → %v (%s)", a1.Principal.UserID, a2.Principal.UserID, a2.Email)
	}
	mallory := person("mallory", "org-a")
	mallory.Email = "Alice.New@example.com"
	m := e.identityOf(e.loginAs(mallory, "/"))
	if m.Principal.UserID == a1.Principal.UserID {
		t.Fatal("colliding email merged two Ecopa subjects")
	}
	if n := e.ownerCount(`SELECT count(*) FROM users WHERE tenant_id = $1 AND ecopa_sub = 'alice'`, tA); n != 1 {
		t.Fatalf("alice rows = %d", n)
	}

	var bobB uuid.UUID
	e.db.Seed(t, tB, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `INSERT INTO users (tenant_id, email, display_name, tenant_role, ecopa_sub)
			VALUES ($1, 'bob@b.example', 'Bob B', 'admin', 'bob') RETURNING id`, tB).Scan(&bobB)
	})
	bob := e.identityOf(e.loginAs(person("bob", "org-a"), "/"))
	if bob.Principal.TenantID != tA || bob.Principal.UserID == bobB {
		t.Fatalf("org-A token entered tenant B: %+v", bob.Principal)
	}
	if n := e.ownerCount(`SELECT count(*) FROM sessions WHERE tenant_id = $1`, tB); n != 0 {
		t.Fatalf("sessions in tenant B: %d", n)
	}
	var bEmail string
	_ = e.db.Owner.QueryRow(ctx, `SELECT email FROM users WHERE id = $1`, bobB).Scan(&bEmail)
	if bEmail != "bob@b.example" {
		t.Fatalf("tenant-B user synced from an org-A login: %s", bEmail)
	}

	boss := person("boss", "org-a")
	boss.AppRole, boss.Role = "admin", "admin"
	if p := e.identityOf(e.loginAs(boss, "/")).Principal; p.TenantRole != "" || len(p.Memberships) != 0 {
		t.Fatalf("admin claims granted tenant role %q memberships %v", p.TenantRole, p.Memberships)
	}
	coarse := person("coarse", "org-new")
	coarse.Role = "admin"
	resp := e.loginAs(coarse, "/")
	if l := resp.Header.Get("Location"); l != "/login?error=workspace_not_ready" || resp.cookie(onboarding.OnboardingCookie) != nil {
		t.Fatalf("role=admin without app_role admin: %s", l)
	}
}

func (e *ssoEnv) createWorkspace(c *http.Cookie, key, name string) (gen.CreateEcopaWorkspaceResponseObject, error) {
	r := onboardingRequest(c)
	return strict(r, func(ctx context.Context) (gen.CreateEcopaWorkspaceResponseObject, error) {
		return e.api.CreateEcopaWorkspace(ctx, gen.CreateEcopaWorkspaceRequestObject{
			Params: gen.CreateEcopaWorkspaceParams{IdempotencyKey: gen.IdempotencyKey(key)},
			Body:   &gen.EcopaWorkspaceCreate{Name: name}})
	})
}

func TestSSOOnboardingMemberAndOwnerRace(t *testing.T) {
	e := newSSO(t)
	ctx := context.Background()

	resp := e.loginAs(person("member", "org-new"), "/")
	if l := resp.Header.Get("Location"); l != "/login?error=workspace_not_ready" || resp.cookie(onboarding.OnboardingCookie) != nil {
		t.Fatalf("member: %s", l)
	}
	if _, err := e.createWorkspace(nil, "k-member-0001", "Hijack"); !isKind(err, apperr.ErrUnauthenticated) {
		t.Fatalf("member POST without record: %v", err)
	}
	tok := strings.Repeat("M", 43)
	if _, err := e.db.Owner.Exec(ctx, `INSERT INTO oidc_pending_onboardings (token_hash, ecopa_sub, ecopa_organization_id,
		organization_name, email, display_name, platform_admin, can_create_workspace, expires_at)
		VALUES (sha256(convert_to($1, 'UTF8')), 'member', 'org-new', 'Org', 'm@example.com', 'M', false, false, now() + interval '10 minutes')`, tok); err != nil {
		t.Fatal(err)
	}
	if _, err := e.createWorkspace(&http.Cookie{Name: onboarding.OnboardingCookie, Value: tok}, "k-member-0002", "Hijack"); !isCode(err, onboarding.CodeWorkspaceNotReady) || !isKind(err, apperr.ErrForbidden) {
		t.Fatalf("member pending record: %v", err)
	}
	if n := e.ownerCount(`SELECT count(*) FROM tenants WHERE ecopa_organization_id = 'org-new'`); n != 0 {
		t.Fatalf("member created %d tenants", n)
	}

	cookies := make([]*http.Cookie, 2)
	for i := range cookies {
		o := person(fmt.Sprintf("owner-%d", i), "org-new")
		o.AppRole = "admin"
		r := e.loginAs(o, "/")
		cookies[i] = r.cookie(onboarding.OnboardingCookie)
		if r.Header.Get("Location") != "/onboarding/workspace" || cookies[i] == nil {
			t.Fatalf("owner %d: %s", i, r.Header.Get("Location"))
		}
	}
	roles := make([]string, 2)
	errs := make([]error, 2)
	var wg sync.WaitGroup
	for i := range cookies {
		wg.Go(func() {
			out, err := e.createWorkspace(cookies[i], fmt.Sprintf("k-owner-%04d", i), fmt.Sprintf("Workspace %d", i))
			errs[i] = err
			if ok, isOK := out.(handlers.EcopaWorkspaceCreated); isOK {
				roles[i] = "staff"
				if v, err := ok.Body.TenantRole.Get(); err == nil {
					roles[i] = string(v)
				}
			}
		})
	}
	wg.Wait()
	for i, err := range errs {
		if err != nil {
			t.Fatalf("owner %d: %v", i, err)
		}
	}
	if n := e.ownerCount(`SELECT count(*) FROM tenants WHERE ecopa_organization_id = 'org-new'`); n != 1 {
		t.Fatalf("tenants for org-new = %d, want 1", n)
	}
	if roles[0] == roles[1] || roles[0]+roles[1] != "adminstaff" && roles[0]+roles[1] != "staffadmin" {
		t.Fatalf("roles = %v, want one admin (creator) and one staff", roles)
	}
	for _, s := range []string{e.fake.Options().ClientSecret, tok} {
		if strings.Contains(e.logs.String(), s) {
			t.Fatal("secret material in logs")
		}
	}
}
