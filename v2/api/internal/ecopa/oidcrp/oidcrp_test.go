package oidcrp

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	jose "github.com/go-jose/go-jose/v4"

	platformconfig "github.com/palemo/palemo/v2/api/internal/platform/config"
)

// fakeIDP imitates Ecopa's quirks (issuer "ecopa", client_secret_post, no
// code_challenge_methods_supported unless pkce is set).
type fakeIDP struct {
	srv       *httptest.Server
	key       *rsa.PrivateKey
	kid       string
	pkce      bool
	jwksHits  atomic.Int32
	jwksFail  atomic.Bool  // JWKS answers 500
	jwksCC    atomic.Value // string: JWKS Cache-Control header
	tokenHits atomic.Int32
	mu        sync.Mutex
	lastForm  url.Values
	idToken   string // returned by /token
	extraDisc map[string]any
}

func newFakeIDP(t *testing.T) *fakeIDP {
	t.Helper()
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeIDP{key: k, kid: "k1"}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", func(w http.ResponseWriter, r *http.Request) {
		d := map[string]any{
			"issuer": "ecopa", "authorization_endpoint": f.srv.URL + "/oauth/authorize",
			"token_endpoint": f.srv.URL + "/oauth/token", "jwks_uri": f.srv.URL + "/oauth/jwks.json",
			"end_session_endpoint": f.srv.URL + "/logout", "token_endpoint_auth_methods_supported": []string{"client_secret_post"},
			"backchannel_logout_supported": true, "id_token_signing_alg_values_supported": []string{"RS256"},
		}
		if f.pkce {
			d["code_challenge_methods_supported"] = []string{"S256"}
		}
		for k, v := range f.extraDisc {
			d[k] = v
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(d)
	})
	mux.HandleFunc("GET /oauth/jwks.json", func(w http.ResponseWriter, r *http.Request) {
		f.jwksHits.Add(1)
		if f.jwksFail.Load() {
			http.Error(w, "down", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if cc, _ := f.jwksCC.Load().(string); cc != "" {
			w.Header().Set("Cache-Control", cc)
		}
		set := jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &f.key.PublicKey, KeyID: f.kid, Algorithm: "RS256", Use: "sig"}}}
		_ = json.NewEncoder(w).Encode(set)
	})
	mux.HandleFunc("POST /oauth/token", func(w http.ResponseWriter, r *http.Request) {
		f.tokenHits.Add(1)
		_ = r.ParseForm()
		f.mu.Lock()
		f.lastForm = r.PostForm
		f.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "at-secret", "token_type": "Bearer", "expires_in": 600, "id_token": f.idToken})
	})
	f.srv = httptest.NewServer(mux)
	t.Cleanup(f.srv.Close)
	return f
}

const testOrigin = "https://palemo.test"

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) add(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

func newTestRP(t *testing.T, f *fakeIDP, mode platformconfig.PKCEMode) (*RP, *clock, *bytes.Buffer) {
	t.Helper()
	c := &clock{t: time.Now()}
	var logs bytes.Buffer
	rp := New(Options{
		PublicOrigin: testOrigin, AllowInsecureHTTP: true, PKCE: mode, Now: c.now,
		Logger: slog.New(slog.NewTextHandler(&logs, &slog.HandlerOptions{Level: slog.LevelDebug})),
	})
	rp.load = func(context.Context, bool) (settings, error) {
		return settings{On: true, EcopaURL: f.srv.URL, RedirectURI: testOrigin + CallbackPath,
			ClientID: "client-123", ClientSecret: "client-secret-xyz"}, nil
	}
	return rp, c, &logs
}

func (f *fakeIDP) claims(now time.Time) map[string]any {
	return map[string]any{
		"iss": "ecopa", "aud": testOrigin, "sub": "user-1", "exp": now.Add(10 * time.Minute).Unix(),
		"iat": now.Unix(), "email": "Owner@Example.com", "name": "Owner",
		"organization": map[string]any{"id": "org-1", "name": "Org One"}, "platform_admin": false, "app_role": "admin",
	}
}

func (f *fakeIDP) sign(t *testing.T, kid string, claims map[string]any) string {
	t.Helper()
	opts := (&jose.SignerOptions{}).WithType("JWT")
	if kid != "" {
		opts = opts.WithHeader("kid", kid)
	}
	s, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: f.key}, opts)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(claims)
	jws, err := s.Sign(b)
	if err != nil {
		t.Fatal(err)
	}
	out, err := jws.CompactSerialize()
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// unsigned builds alg "none" and HS256-with-public-key tokens.
func (f *fakeIDP) forged(t *testing.T, alg string, claims map[string]any) string {
	h, _ := json.Marshal(map[string]any{"alg": alg, "kid": f.kid, "typ": "JWT"})
	p, _ := json.Marshal(claims)
	in := b64(h) + "." + b64(p)
	if alg == "none" {
		return in + "."
	}
	der, _ := x509.MarshalPKIXPublicKey(&f.key.PublicKey)
	m := hmac.New(sha256.New, pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: der}))
	m.Write([]byte(in))
	return in + "." + b64(m.Sum(nil))
}

func TestIDTokenVerification(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, logs := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	now := c.now()

	good := f.sign(t, f.kid, f.claims(now))
	got, err := rp.VerifyIDToken(ctx, good)
	if err != nil {
		t.Fatalf("valid token rejected: %v", err)
	}
	if got.Subject != "user-1" || got.Organization == nil || got.Organization.ID != "org-1" || got.AppRole != "admin" {
		t.Fatalf("claims = %+v", got)
	}

	mod := func(fn func(m map[string]any)) map[string]any { m := f.claims(now); fn(m); return m }
	cases := map[string]string{
		"alg none":              f.forged(t, "none", f.claims(now)),
		"HS256 public key":      f.forged(t, "HS256", f.claims(now)),
		"wrong iss":             f.sign(t, f.kid, mod(func(m map[string]any) { m["iss"] = "https://evil" })),
		"wrong aud":             f.sign(t, f.kid, mod(func(m map[string]any) { m["aud"] = "https://evil.test" })),
		"aud client_id only":    f.sign(t, f.kid, mod(func(m map[string]any) { m["aud"] = "client-123" })),
		"expired":               f.sign(t, f.kid, mod(func(m map[string]any) { m["exp"] = now.Add(-time.Minute).Unix() })),
		"nbf future":            f.sign(t, f.kid, mod(func(m map[string]any) { m["nbf"] = now.Add(10 * time.Minute).Unix() })),
		"empty kid":             f.sign(t, "", f.claims(now)),
		"empty sub":             f.sign(t, f.kid, mod(func(m map[string]any) { m["sub"] = "" })),
		"sub too long":          f.sign(t, f.kid, mod(func(m map[string]any) { m["sub"] = strings.Repeat("a", 256) })),
		"nonce present":         f.sign(t, f.kid, mod(func(m map[string]any) { m["nonce"] = "n" })),
		"organization.id int":   f.sign(t, f.kid, mod(func(m map[string]any) { m["organization"] = map[string]any{"id": 5} })),
		"organization.id empty": f.sign(t, f.kid, mod(func(m map[string]any) { m["organization"] = map[string]any{"id": ""} })),
	}
	for name, tok := range cases {
		if _, err := rp.VerifyIDToken(ctx, tok); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: err = %v, want ErrInvalidToken", name, err)
		}
	}
	// Unknown kid: inside the 60 s refresh window it may be a key rotated in
	// after the last fetch → unavailable (retryable, no fetch); right after a
	// refresh that still lacks it → invalid.
	unknown := f.sign(t, "other", f.claims(now))
	if _, err := rp.VerifyIDToken(ctx, unknown); !errors.Is(err, ErrKeySetUnavailable) {
		t.Errorf("unknown kid inside refresh window: err = %v, want ErrKeySetUnavailable", err)
	}
	c.add(61 * time.Second)
	if _, err := rp.VerifyIDToken(ctx, unknown); !errors.Is(err, ErrInvalidToken) {
		t.Errorf("unknown kid after refresh: err = %v, want ErrInvalidToken", err)
	}
	// organization null → accepted, nil (caller answers ecopa_no_organization).
	noOrg, err := rp.VerifyIDToken(ctx, f.sign(t, f.kid, mod(func(m map[string]any) { m["organization"] = nil })))
	if err != nil || noOrg.Organization != nil {
		t.Fatalf("null organization: %+v %v", noOrg, err)
	}
	if strings.Contains(logs.String(), good[:40]) {
		t.Fatal("token material logged")
	}
}

func TestBoundedJWKSRefresh(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	if _, err := rp.VerifyIDToken(ctx, f.sign(t, f.kid, f.claims(c.now()))); err != nil {
		t.Fatal(err)
	}
	base := f.jwksHits.Load()
	// A burst of random kids within the first 60 s after the last fetch:
	// no fetch at all (the initial fetch used this window).
	for i := range 50 {
		_, _ = rp.VerifyIDToken(ctx, f.sign(t, fmt.Sprintf("rnd-%d", i), f.claims(c.now())))
	}
	if n := f.jwksHits.Load() - base; n != 0 {
		t.Fatalf("JWKS fetched %d times within 60 s", n)
	}
	c.add(61 * time.Second)
	for i := range 50 {
		_, _ = rp.VerifyIDToken(ctx, f.sign(t, fmt.Sprintf("rnd2-%d", i), f.claims(c.now())))
	}
	if n := f.jwksHits.Load() - base; n != 1 {
		t.Fatalf("JWKS fetched %d times in the next window, want 1", n)
	}
	// Key rotation: a new kid is picked up once the window allows.
	k2, _ := rsa.GenerateKey(rand.Reader, 2048)
	f.key, f.kid = k2, "k2"
	c.add(61 * time.Second)
	if _, err := rp.VerifyIDToken(ctx, f.sign(t, "k2", f.claims(c.now()))); err != nil {
		t.Fatalf("rotated key rejected: %v", err)
	}
}

// AUTHN-2: a kid Ecopa removed from its JWKS stops verifying once the
// cached set is older than its max age (one refetch within the 60 s
// budget); a failed refetch keeps serving the stale keys.
func TestJWKSRemovedKeyExpires(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	k1 := f.key
	if _, err := rp.VerifyIDToken(ctx, f.sign(t, "k1", f.claims(c.now()))); err != nil {
		t.Fatalf("k1 rejected: %v", err)
	}
	// Ecopa rotates k1 out.
	k2, _ := rsa.GenerateKey(rand.Reader, 2048)
	f.key, f.kid = k2, "k2"
	signK1 := func() string {
		f.key = k1
		defer func() { f.key = k2 }()
		return f.sign(t, "k1", f.claims(c.now()))
	}
	c.add(time.Hour)
	if _, err := rp.VerifyIDToken(ctx, signK1()); err != nil {
		t.Fatalf("k1 rejected before max age: %v", err)
	}
	c.add(jwksMaxAge)
	f.jwksFail.Store(true)
	if _, err := rp.VerifyIDToken(ctx, signK1()); err != nil {
		t.Fatalf("stale k1 rejected while JWKS is down: %v", err)
	}
	f.jwksFail.Store(false)
	c.add(61 * time.Second)
	if _, err := rp.VerifyIDToken(ctx, signK1()); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("removed k1 after max age: err = %v, want ErrInvalidToken", err)
	}
	if _, err := rp.VerifyIDToken(ctx, f.sign(t, "k2", f.claims(c.now()))); err != nil {
		t.Fatalf("k2 rejected: %v", err)
	}
	for cc, want := range map[string]time.Duration{"": jwksMaxAge, "public, max-age=3600": time.Hour,
		"max-age=999999999": jwksMaxAge, "no-store": jwksMinMaxAge, "no-cache": jwksMinMaxAge,
		"max-age=0": jwksMinMaxAge, "max-age=60": jwksMinMaxAge, "max-age=x": jwksMaxAge} {
		if got := cacheMaxAge(cc); got != want {
			t.Errorf("cacheMaxAge(%q) = %v, want %v", cc, got, want)
		}
	}
}

func logoutClaims(now time.Time) map[string]any {
	return map[string]any{
		"iss": "ecopa", "aud": testOrigin, "sub": "user-1", "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(),
		"jti": "jti-1", "events": map[string]any{"http://schemas.openid.net/event/backchannel-logout": map[string]any{}},
	}
}

func TestVerifyLogout(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	now := c.now()
	lc, err := rp.VerifyLogout(ctx, f.sign(t, f.kid, logoutClaims(now)))
	if err != nil || lc.Subject != "user-1" || lc.JTI != "jti-1" || lc.Issuer != "ecopa" {
		t.Fatalf("valid logout token: %+v %v", lc, err)
	}
	mod := func(fn func(m map[string]any)) map[string]any { m := logoutClaims(now); fn(m); return m }
	cases := map[string]string{
		"no events":       f.sign(t, f.kid, mod(func(m map[string]any) { delete(m, "events") })),
		"nonce":           f.sign(t, f.kid, mod(func(m map[string]any) { m["nonce"] = "x" })),
		"no jti":          f.sign(t, f.kid, mod(func(m map[string]any) { delete(m, "jti") })),
		"no exp":          f.sign(t, f.kid, mod(func(m map[string]any) { delete(m, "exp") })),
		"no iat":          f.sign(t, f.kid, mod(func(m map[string]any) { delete(m, "iat") })),
		"iat future":      f.sign(t, f.kid, mod(func(m map[string]any) { m["iat"] = now.Add(2 * time.Minute).Unix() })),
		"iat too old":     f.sign(t, f.kid, mod(func(m map[string]any) { m["iat"] = now.Add(-11 * time.Minute).Unix() })),
		"wrong aud":       f.sign(t, f.kid, mod(func(m map[string]any) { m["aud"] = "client-123" })),
		"wrong iss":       f.sign(t, f.kid, mod(func(m map[string]any) { m["iss"] = "other" })),
		"sid only":        f.sign(t, f.kid, mod(func(m map[string]any) { delete(m, "sub"); m["sid"] = "s1" })),
		"empty kid":       f.sign(t, "", logoutClaims(now)),
		"id token reused": f.sign(t, f.kid, f.claims(now)),
	}
	for name, tok := range cases {
		if _, err := rp.VerifyLogout(ctx, tok); !errors.Is(err, ErrInvalidToken) {
			t.Errorf("%s: err = %v, want ErrInvalidToken", name, err)
		}
	}
}

func TestLogoutKeySetUnavailable(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	tok := f.sign(t, f.kid, logoutClaims(c.now()))
	if _, err := rp.Discovery(context.Background()); err != nil {
		t.Fatal(err)
	}
	f.srv.Close() // JWKS unreachable, nothing cached
	if _, err := rp.VerifyLogout(context.Background(), tok); !errors.Is(err, ErrKeySetUnavailable) {
		t.Fatalf("err = %v, want ErrKeySetUnavailable", err)
	}
}

func TestDiscoveryOriginAndPKCE(t *testing.T) {
	ctx := context.Background()
	f := newFakeIDP(t)
	rp, _, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ar, err := rp.AuthCodeURL(ctx, "st")
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(ar.URL)
	qv := u.Query()
	if ar.CodeVerifier != "" || qv.Has("code_challenge") || qv.Has("nonce") {
		t.Fatalf("PKCE/nonce sent although not advertised: %s", ar.URL)
	}
	if qv.Get("client_id") != "client-123" || qv.Get("redirect_uri") != testOrigin+CallbackPath || qv.Get("state") != "st" || qv.Get("response_type") != "code" {
		t.Fatalf("auth url = %s", ar.URL)
	}

	f2 := newFakeIDP(t)
	f2.pkce = true
	rp2, _, _ := newTestRP(t, f2, platformconfig.PKCEAuto)
	ar2, err := rp2.AuthCodeURL(ctx, "st")
	if err != nil || ar2.CodeVerifier == "" || !strings.Contains(ar2.URL, "code_challenge_method=S256") {
		t.Fatalf("PKCE auto with S256 advertised: %+v %v", ar2, err)
	}
	rp3, _, _ := newTestRP(t, f2, platformconfig.PKCEOff)
	if ar3, err := rp3.AuthCodeURL(ctx, "st"); err != nil || ar3.CodeVerifier != "" {
		t.Fatalf("PKCE off: %+v %v", ar3, err)
	}

	f3 := newFakeIDP(t)
	f3.extraDisc = map[string]any{"token_endpoint": "https://evil.test/token"}
	rp4, _, _ := newTestRP(t, f3, platformconfig.PKCEAuto)
	if _, err := rp4.Discovery(ctx); !errors.Is(err, ErrKeySetUnavailable) {
		t.Fatalf("cross-origin token endpoint accepted: %v", err)
	}
}

func TestExchangeClientSecretPost(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, logs := newTestRP(t, f, platformconfig.PKCEAuto)
	f.idToken = f.sign(t, f.kid, f.claims(c.now()))
	got, err := rp.Exchange(context.Background(), "the-code", "")
	if err != nil || got.Subject != "user-1" {
		t.Fatalf("exchange: %+v %v", got, err)
	}
	f.mu.Lock()
	form := f.lastForm
	f.mu.Unlock()
	if form.Get("client_secret") != "client-secret-xyz" || form.Get("client_id") != "client-123" || form.Get("code") != "the-code" ||
		form.Get("redirect_uri") != testOrigin+CallbackPath || form.Has("code_verifier") {
		t.Fatalf("token request form = %v", form)
	}
	for _, s := range []string{"the-code", "client-secret-xyz", "at-secret", f.idToken[:30]} {
		if strings.Contains(logs.String(), s) {
			t.Fatalf("secret material %q logged", s)
		}
	}
}

// Stale-on-failure is bounded: while the JWKS fetch keeps failing, cached
// keys serve up to jwksStaleLimit past max age, then every kid fails closed
// as unavailable (503, retryable) until a fetch succeeds again.
func TestJWKSStaleLimit(t *testing.T) {
	f := newFakeIDP(t)
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	verify := func() error { _, err := rp.VerifyIDToken(ctx, f.sign(t, f.kid, f.claims(c.now()))); return err }
	if err := verify(); err != nil {
		t.Fatalf("k1 rejected: %v", err)
	}
	f.jwksFail.Store(true)
	c.add(jwksMaxAge + jwksStaleLimit - time.Hour)
	if err := verify(); err != nil {
		t.Fatalf("stale k1 within the stale limit: %v", err)
	}
	c.add(time.Hour)
	if err := verify(); !errors.Is(err, ErrKeySetUnavailable) {
		t.Fatalf("stale k1 past the stale limit: err = %v, want ErrKeySetUnavailable", err)
	}
	// Inside the retry gap: still closed, no fetch.
	hits := f.jwksHits.Load()
	if err := verify(); !errors.Is(err, ErrKeySetUnavailable) || f.jwksHits.Load() != hits {
		t.Fatalf("past the stale limit inside the retry gap: err = %v, fetches %d → %d", err, hits, f.jwksHits.Load())
	}
	f.jwksFail.Store(false)
	c.add(jwksEmptyRetry)
	if err := verify(); err != nil {
		t.Fatalf("k1 after JWKS recovered: %v", err)
	}
}

// no-store / no-cache / max-age=0 floor to jwksMinMaxAge: a known kid does
// not trigger a synchronous JWKS fetch on every verification.
func TestJWKSNoStoreFloor(t *testing.T) {
	f := newFakeIDP(t)
	f.jwksCC.Store("no-store")
	rp, c, _ := newTestRP(t, f, platformconfig.PKCEAuto)
	ctx := context.Background()
	verify := func() error { _, err := rp.VerifyIDToken(ctx, f.sign(t, f.kid, f.claims(c.now()))); return err }
	if err := verify(); err != nil {
		t.Fatalf("k1 rejected: %v", err)
	}
	hits := f.jwksHits.Load()
	for range 3 {
		c.add(61 * time.Second)
		if err := verify(); err != nil {
			t.Fatalf("k1 rejected: %v", err)
		}
	}
	if f.jwksHits.Load() != hits {
		t.Fatalf("no-store refetched within the floor: fetches %d → %d", hits, f.jwksHits.Load())
	}
	c.add(jwksMinMaxAge)
	if err := verify(); err != nil || f.jwksHits.Load() != hits+1 {
		t.Fatalf("after the floor: err = %v, fetches %d → %d (want one refetch)", err, hits, f.jwksHits.Load())
	}
}
