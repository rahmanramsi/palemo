package onboarding_test

// Ecopa SSO core security tests (ECOPA.md §17 items 10, 13–16 and the
// onboarding parts of 15) through the real root handlers, the real
// oidcrp RP (config store on a fresh test database, palemo_app role, RLS
// on) and a minimal in-process fake Ecopa (issuer "ecopa", client_secret_post).

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	jose "github.com/go-jose/go-jose/v4"
	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/authz"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	platformconfig "github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
	"github.com/palemo/palemo/v2/api/internal/users"
)

const origin = "https://palemo.test"

type fake struct {
	srv       *httptest.Server
	key       *rsa.PrivateKey
	tokenHits atomic.Int32
	next      atomic.Value // map[string]any claims for the next /oauth/token
}

func newFake(t *testing.T) *fake {
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	f := &fake{key: k}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"issuer": "ecopa", "authorization_endpoint": f.srv.URL + "/oauth/authorize",
			"token_endpoint": f.srv.URL + "/oauth/token", "jwks_uri": f.srv.URL + "/oauth/jwks.json",
		})
	})
	mux.HandleFunc("GET /oauth/jwks.json", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &f.key.PublicKey, KeyID: "k1", Algorithm: "RS256", Use: "sig"}}})
	})
	mux.HandleFunc("POST /oauth/token", func(w http.ResponseWriter, r *http.Request) {
		f.tokenHits.Add(1)
		claims, _ := f.next.Load().(map[string]any)
		s, _ := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: f.key}, (&jose.SignerOptions{}).WithHeader("kid", "k1"))
		b, _ := json.Marshal(claims)
		jws, _ := s.Sign(b)
		tok, _ := jws.CompactSerialize()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "at", "token_type": "Bearer", "id_token": tok})
	})
	f.srv = httptest.NewServer(mux)
	t.Cleanup(f.srv.Close)
	return f
}

type env struct {
	t        *testing.T
	db       *testdb.DB
	fake     *fake
	root     *handlers.EcopaRootHandlers
	api      *handlers.EcopaAuthHandlers
	sessions *auth.Service
	logs     *bytes.Buffer
}

func setup(t *testing.T) *env {
	t.Helper()
	d := testdb.New(t)
	f := newFake(t)
	ctx := context.Background()
	raw := make([]byte, 32)
	_, _ = rand.Read(raw)
	kr, err := secretbox.ParseKeyring("t1:" + base64.StdEncoding.EncodeToString(raw))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(d.App, kr)
	for k, v := range map[string]string{
		ecopaconfig.KeyEcopaURL: f.srv.URL, ecopaconfig.KeyRedirectURI: origin + oidcrp.CallbackPath,
		ecopaconfig.KeyIntegrationStatus: ecopaconfig.StatusOn,
	} {
		if err := store.Set(ctx, nil, k, v); err != nil {
			t.Fatal(err)
		}
	}
	for k, v := range map[string]string{ecopaconfig.KeyClientID: "cid-1", ecopaconfig.KeyClientSecret: "csecret-very-secret"} {
		if err := store.SetSecret(ctx, nil, k, []byte(v)); err != nil {
			t.Fatal(err)
		}
	}
	var logs bytes.Buffer
	logger := slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	rp := oidcrp.New(oidcrp.Options{Config: store, PublicOrigin: origin, AllowInsecureHTTP: true, PKCE: platformconfig.PKCEAuto, Logger: logger})
	sessions := auth.NewService(d.App, auth.DefaultConfig, logger)
	deps := &handlers.Deps{Pool: d.App, Logger: logger, Sessions: sessions,
		Ecopa: &handlers.EcopaDeps{Config: store, RP: rp}, EcopaProfileURL: store.ProfileURL}
	return &env{t: t, db: d, fake: f, root: handlers.NewEcopaRoot(deps), api: &handlers.EcopaAuthHandlers{Deps: deps},
		sessions: sessions, logs: &logs}
}

func claims(sub, org, appRole, email string) map[string]any {
	now := time.Now()
	c := map[string]any{
		"iss": "ecopa", "aud": origin, "sub": sub, "iat": now.Unix(), "exp": now.Add(10 * time.Minute).Unix(),
		"email": email, "name": "Person " + sub, "platform_admin": false, "app_role": appRole, "role": "admin",
		"organization": map[string]any{"id": org, "name": "Organization " + org},
	}
	if org == "" {
		c["organization"] = nil
	}
	return c
}

func cookieFrom(resp *http.Response, name string) *http.Cookie {
	for _, c := range resp.Cookies() {
		if c.Name == name {
			return c
		}
	}
	return nil
}

// start runs /auth/ecopa/redirect and returns state + binding cookie.
func (e *env) start(returnTo string) (string, *http.Cookie) {
	e.t.Helper()
	w := httptest.NewRecorder()
	e.root.EcopaLoginRedirect(w, httptest.NewRequest("GET", "/auth/ecopa/redirect?return_to="+url.QueryEscape(returnTo), nil))
	resp := w.Result()
	if resp.StatusCode != http.StatusFound {
		e.t.Fatalf("redirect status %d: %s", resp.StatusCode, w.Body)
	}
	u, _ := url.Parse(resp.Header.Get("Location"))
	if !strings.HasPrefix(u.String(), e.fake.srv.URL+"/oauth/authorize") || u.Query().Has("nonce") || u.Query().Has("code_challenge") {
		e.t.Fatalf("authorize url %s", u)
	}
	b := cookieFrom(resp, handlers.OIDCBindingCookie)
	if b == nil || !b.HttpOnly || !b.Secure || b.SameSite != http.SameSiteLaxMode {
		e.t.Fatalf("binding cookie %+v", b)
	}
	return u.Query().Get("state"), b
}

// callback runs /auth/ecopa/callback and returns the response.
func (e *env) callback(state string, binding *http.Cookie, c map[string]any) *http.Response {
	e.t.Helper()
	e.fake.next.Store(c)
	r := httptest.NewRequest("GET", "/auth/ecopa/callback?code=authcode-123&state="+url.QueryEscape(state), nil)
	if binding != nil {
		r.AddCookie(binding)
	}
	w := httptest.NewRecorder()
	e.root.EcopaLoginCallback(w, r)
	resp := w.Result()
	if resp.StatusCode != http.StatusFound {
		e.t.Fatalf("callback status %d: %s", resp.StatusCode, w.Body)
	}
	return resp
}

func (e *env) login(returnTo string, c map[string]any) *http.Response {
	state, b := e.start(returnTo)
	return e.callback(state, b, c)
}

// identity resolves the session cookie of resp.
func (e *env) identity(resp *http.Response) auth.Identity {
	e.t.Helper()
	sc := cookieFrom(resp, auth.CookieName)
	if sc == nil {
		e.t.Fatalf("no session cookie (Location %s)", resp.Header.Get("Location"))
	}
	r := httptest.NewRequest("GET", "/api/v1/me", nil)
	r.AddCookie(sc)
	id, err := e.sessions.Resolve(context.Background(), r)
	if err != nil {
		e.t.Fatalf("resolve session: %v", err)
	}
	return id
}

func seedOrgTenant(t *testing.T, d *testdb.DB, org string) uuid.UUID {
	id := uuid.NewV7()
	d.Seed(t, id, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO tenants (id, name, ecopa_organization_id) VALUES ($1, $2, $3)`, id, "T "+org, org)
		return err
	})
	return id
}

func TestStateRejectedBeforeExchange(t *testing.T) {
	e := setup(t)
	c := claims("s1", "org-a", "user", "a@example.com")
	seedOrgTenant(t, e.db, "org-a")
	loc := func(r *http.Response) string { return r.Header.Get("Location") }

	state, b := e.start("/")
	other := &http.Cookie{Name: handlers.OIDCBindingCookie, Value: strings.Repeat("A", 43)}
	for name, resp := range map[string]*http.Response{
		"no binding cookie":   e.callback(state, nil, c),
		"other browser":       e.callback(state, other, c),
		"unknown state":       e.callback("nope", b, c),
		"state of other flow": e.callback(state+"x", b, c),
	} {
		if loc(resp) != "/login?error=ecopa_state_invalid" {
			t.Errorf("%s: Location %s", name, loc(resp))
		}
	}
	if n := e.fake.tokenHits.Load(); n != 0 {
		t.Fatalf("token endpoint called %d times before state validation", n)
	}
	// Expired state.
	st2, b2 := e.start("/")
	if _, err := e.db.Owner.Exec(context.Background(), `UPDATE oidc_login_states SET created_at = now() - interval '20 minutes', expires_at = now() - interval '1 minute' WHERE state_hash = sha256(convert_to($1, 'UTF8'))`, st2); err != nil {
		t.Fatal(err)
	}
	if l := loc(e.callback(st2, b2, c)); l != "/login?error=ecopa_state_invalid" {
		t.Fatalf("expired: %s", l)
	}
	if n := e.fake.tokenHits.Load(); n != 0 {
		t.Fatalf("token endpoint called %d times", n)
	}
	// The original state still works once, then is consumed.
	if l := loc(e.callback(state, b, c)); l != "/" {
		t.Fatalf("valid state: %s", l)
	}
	if l := loc(e.callback(state, b, c)); l != "/login?error=ecopa_state_invalid" {
		t.Fatalf("replayed state: %s", l)
	}
	// IdP error: never reflected.
	w := httptest.NewRecorder()
	e.root.EcopaLoginCallback(w, httptest.NewRequest("GET", "/auth/ecopa/callback?error=access_denied&error_description=%3Cscript%3E", nil))
	if l := w.Result().Header.Get("Location"); l != "/login?error=ecopa_denied" {
		t.Fatalf("idp error: %s", l)
	}
	for _, secret := range []string{"authcode-123", state, b.Value, "csecret-very-secret"} {
		if strings.Contains(e.logs.String(), secret) {
			t.Fatalf("secret material logged")
		}
	}
}

func TestReturnToSanitized(t *testing.T) {
	for in, want := range map[string]string{
		"/projects?x=1": "/projects?x=1", "https://evil.test/": "/", "//evil.test": "/", "/\\evil.test": "/",
		"/\t/evil.test": "/", "evil": "/", "": "/", "/" + strings.Repeat("a", 600): "/", "javascript:alert(1)": "/",
	} {
		if got := handlers.SanitizeReturnTo(in); got != want {
			t.Errorf("SanitizeReturnTo(%q) = %q, want %q", in, got, want)
		}
	}
	e := setup(t)
	seedOrgTenant(t, e.db, "org-a")
	if l := e.login("//evil.test/x", claims("s1", "org-a", "user", "a@example.com")).Header.Get("Location"); l != "/" {
		t.Fatalf("Location %s", l)
	}
}

func TestCase1LinkedTenant(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	tenantA := seedOrgTenant(t, e.db, "org-a")
	tenantB := seedOrgTenant(t, e.db, "org-b")
	// A local (non-Ecopa) account with the same email must not be merged.
	e.db.Seed(t, tenantA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO users (tenant_id, email, display_name, role) VALUES ($1, 'clash@example.com', 'Local', 'admin')`, tenantA)
		return err
	})

	// app_role=admin and role=admin claims do not grant tenant admin (§17 #16).
	resp := e.login("/tasks", claims("sub-1", "org-a", "admin", "clash@example.com"))
	if l := resp.Header.Get("Location"); l != "/tasks" {
		t.Fatalf("Location %s", l)
	}
	id := e.identity(resp)
	if id.Principal.TenantID != tenantA || id.Principal.Role != "staff" || id.Provider != auth.ProviderEcopa {
		t.Fatalf("identity %+v", id.Principal)
	}
	var n int
	e.db.Seed(t, tenantA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT count(*) FROM users WHERE tenant_id = $1 AND email = 'clash@example.com'`, tenantA).Scan(&n)
	})
	if n != 2 {
		t.Fatalf("email clash merged accounts: %d rows", n)
	}
	// Email change → same user (matched by sub, §17 #14).
	id2 := e.identity(e.login("/", claims("sub-1", "org-a", "user", "new@example.com")))
	if id2.Principal.UserID != id.Principal.UserID || id2.Email != "new@example.com" {
		t.Fatalf("email change created another user: %v vs %v", id2.Principal.UserID, id.Principal.UserID)
	}
	// Same person signing in for org B lands in tenant B only (§17 #15).
	id3 := e.identity(e.login("/", claims("sub-1", "org-b", "user", "new@example.com")))
	if id3.Principal.TenantID != tenantB || id3.Principal.UserID == id.Principal.UserID {
		t.Fatalf("cross-tenant: %+v", id3.Principal)
	}
	// Revoked App Access is not restored by a login (E16).
	e.db.Seed(t, tenantA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE users SET app_access_status = 'revoked' WHERE tenant_id = $1 AND id = $2`, tenantA, id.Principal.UserID)
		return err
	})
	resp = e.login("/", claims("sub-1", "org-a", "user", "new@example.com"))
	if l := resp.Header.Get("Location"); l != "/login?error=app_access_revoked" || cookieFrom(resp, auth.CookieName) != nil {
		t.Fatalf("revoked user: %s", l)
	}
	// No organization.
	if l := e.login("/", claims("sub-9", "", "admin", "x@example.com")).Header.Get("Location"); l != "/login?error=ecopa_no_organization" {
		t.Fatalf("no org: %s", l)
	}
}

// strict calls a strict handler with the request in ctx (WithRequest).
func strict[T any](r *http.Request, fn func(ctx context.Context) (T, error)) (T, error) {
	var out T
	var err error
	_, _ = handlers.WithRequest(func(ctx context.Context, _ http.ResponseWriter, _ *http.Request, _ any) (any, error) {
		out, err = fn(ctx)
		return nil, nil
	}, "")(r.Context(), httptest.NewRecorder(), r, nil)
	return out, err
}

func onboardingRequest(c *http.Cookie) *http.Request {
	r := httptest.NewRequest("POST", "/api/v1/auth/ecopa/onboarding/workspace", nil)
	if c != nil {
		r.AddCookie(c)
	}
	return r
}

func TestCase2And3Onboarding(t *testing.T) {
	e := setup(t)
	ctx := context.Background()

	// Case 3: member of an organization without workspace → no wizard.
	resp := e.login("/", claims("member-1", "org-new", "user", "m@example.com"))
	if l := resp.Header.Get("Location"); l != "/login?error=workspace_not_ready" || cookieFrom(resp, "__Host-palemo_onboarding") != nil {
		t.Fatalf("case 3: %s", l)
	}
	// POST without a valid pending record → rejected (401), nothing created.
	create := func(c *http.Cookie, key, name string) (gen.CreateEcopaWorkspaceResponseObject, error) {
		return strict(onboardingRequest(c), func(ctx context.Context) (gen.CreateEcopaWorkspaceResponseObject, error) {
			return e.api.CreateEcopaWorkspace(ctx, gen.CreateEcopaWorkspaceRequestObject{
				Params: gen.CreateEcopaWorkspaceParams{IdempotencyKey: gen.IdempotencyKey(key)},
				Body:   &gen.EcopaWorkspaceCreate{Name: name}})
		})
	}
	bogus := &http.Cookie{Name: "__Host-palemo_onboarding", Value: strings.Repeat("B", 43)}
	for _, c := range []*http.Cookie{nil, bogus} {
		if _, err := create(c, "k-0000000001", "Evil"); !isKind(err, apperr.ErrUnauthenticated) {
			t.Fatalf("POST without pending: %v", err)
		}
	}

	// Case 2: two owners of the same new organization start the wizard.
	r1 := e.login("/", claims("owner-1", "org-new", "admin", "o1@example.com"))
	r2 := e.login("/", claims("owner-2", "org-new", "admin", "o2@example.com"))
	c1, c2 := cookieFrom(r1, "__Host-palemo_onboarding"), cookieFrom(r2, "__Host-palemo_onboarding")
	if r1.Header.Get("Location") != "/onboarding/workspace" || c1 == nil || !c1.HttpOnly || c2 == nil {
		t.Fatalf("case 2 redirect: %s", r1.Header.Get("Location"))
	}
	p, err := strict(onboardingRequest(c1), func(ctx context.Context) (gen.GetEcopaOnboardingResponseObject, error) {
		return e.api.GetEcopaOnboarding(ctx, gen.GetEcopaOnboardingRequestObject{})
	})
	if p200, isOK := p.(gen.GetEcopaOnboarding200JSONResponse); err != nil || !isOK || p200.Body.OrganizationName != "Organization org-new" {
		t.Fatalf("get onboarding: %+v %v", p, err)
	}
	out, err := create(c1, "k-0000000001", "  New Org  ")
	if err != nil {
		t.Fatalf("create workspace: %v", err)
	}
	ok, isOK := out.(handlers.EcopaWorkspaceCreated)
	if !isOK {
		t.Fatalf("create workspace: %T", out)
	}
	if ok.Body.Role != "admin" || ok.Headers.Location != "/api/v1/me" || ok.Headers.SetCookie == nil {
		t.Fatalf("201: %+v", ok)
	}
	// The 201 also clears the onboarding cookie (no later replay from the browser).
	rec := httptest.NewRecorder()
	if err := ok.VisitCreateEcopaWorkspaceResponse(rec); err != nil {
		t.Fatal(err)
	}
	if sc := rec.Result().Cookies(); len(sc) != 2 || sc[1].Name != "__Host-palemo_onboarding" || sc[1].MaxAge >= 0 {
		t.Fatalf("201 cookies: %v", rec.Header().Values("Set-Cookie"))
	}
	// Retry with the same key → same user, no second tenant.
	again, err := create(c1, "k-0000000001", "New Org")
	if a201, isOK := again.(handlers.EcopaWorkspaceCreated); err != nil || !isOK || a201.Body.User.Id != ok.Body.User.Id {
		t.Fatalf("replay: %v", err)
	}
	// Another key with the consumed cookie → 401.
	if _, err := create(c1, "k-0000000002", "New Org"); !isKind(err, apperr.ErrUnauthenticated) {
		t.Fatalf("reuse: %v", err)
	}
	// Second owner: already linked → case 1 as staff, same tenant, no new tenant.
	out2, err := create(c2, "k-0000000003", "Other Name")
	if err != nil {
		t.Fatalf("second owner: %v", err)
	}
	if o201, isOK := out2.(handlers.EcopaWorkspaceCreated); !isOK || o201.Body.Role != "staff" {
		t.Fatalf("second owner: %+v", out2)
	}
	var tenants, audits int
	if err := e.db.Owner.QueryRow(ctx, `SELECT count(*) FROM tenants WHERE ecopa_organization_id = 'org-new'`).Scan(&tenants); err != nil {
		t.Fatal(err)
	}
	var tid uuid.UUID
	_ = e.db.Owner.QueryRow(ctx, `SELECT id FROM tenants WHERE ecopa_organization_id = 'org-new'`).Scan(&tid)
	e.db.Seed(t, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT count(*) FROM audit_events WHERE tenant_id = $1 AND action = 'tenant.created_via_ecopa'`, tid).Scan(&audits)
	})
	if tenants != 1 || audits != 1 {
		t.Fatalf("tenants=%d audits=%d", tenants, audits)
	}
	// Later logins of the owner are case 1 in the new tenant, role kept.
	id := e.identity(e.login("/", claims("owner-1", "org-new", "user", "o1@example.com")))
	if id.Principal.TenantID != tid || id.Principal.Role != "admin" {
		t.Fatalf("owner relogin: %+v", id.Principal)
	}
}

func isKind(err error, kind error) bool {
	ae, ok := errors.AsType[*apperr.Error](err)
	return ok && errors.Is(ae.Kind, kind)
}

func isCode(err error, code string) bool {
	ae, ok := errors.AsType[*apperr.Error](err)
	return ok && ae.Code == code
}

// Admin links a local account to an Ecopa subject explicitly (§5 case 1,
// E17): unique per tenant → 409 ecopa_sub_taken; the next Ecopa login with
// that sub uses the linked account; audited without the subject value.
func TestAdminLinksEcopaSub(t *testing.T) {
	e := setup(t)
	ctx := context.Background()
	tenantA := seedOrgTenant(t, e.db, "org-a")
	var admin, local1, local2 uuid.UUID
	e.db.Seed(t, tenantA, func(tx pgx.Tx) error {
		for _, x := range []struct {
			dst         *uuid.UUID
			email, role string
		}{{&admin, "adm@example.com", "admin"}, {&local1, "l1@example.com", "staff"}, {&local2, "l2@example.com", "staff"}} {
			if err := tx.QueryRow(ctx, `INSERT INTO users (tenant_id, email, display_name, role) VALUES ($1, $2, 'N', $3) RETURNING id`,
				tenantA, x.email, x.role).Scan(x.dst); err != nil {
				return err
			}
		}
		return nil
	})
	actx := auth.WithIdentity(ctx, auth.Identity{Principal: authz.Principal{TenantID: tenantA, UserID: admin, Role: authz.RoleAdmin}})
	svc := &users.Service{InTx: func(ctx context.Context, fn func(pgx.Tx) error) error {
		return db.InTenantTx(ctx, e.db.App, tenantA, fn)
	}}
	sub := "ecopa-sub-77"
	u, err := svc.Update(actx, local1, 1, users.Patch{EcopaSubSet: true, EcopaSub: &sub})
	if err != nil || !u.EcopaLinked {
		t.Fatalf("link: %+v %v", u, err)
	}
	if _, err := svc.Update(actx, local2, 1, users.Patch{EcopaSubSet: true, EcopaSub: &sub}); err == nil ||
		!isCode(err, users.CodeEcopaSubTaken) {
		t.Fatalf("duplicate link: %v", err)
	}
	id := e.identity(e.login("/", claims(sub, "org-a", "user", "other@example.com")))
	if id.Principal.UserID != local1 {
		t.Fatalf("login did not use the linked account")
	}
	var after string
	e.db.Seed(t, tenantA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT after::text FROM audit_events WHERE tenant_id = $1 AND entity_id = $2 AND action = 'user.update'`, tenantA, local1).Scan(&after)
	})
	if strings.Contains(after, sub) || !strings.Contains(after, "ecopa_linked") {
		t.Fatalf("audit after = %s", after)
	}
}
