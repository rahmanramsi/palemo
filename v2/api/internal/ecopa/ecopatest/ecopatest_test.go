package ecopatest_test

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"github.com/palemo/palemo/v2/api/internal/ecopa/ecopatest"
)

const redirect = "http://palemo.test:8081/auth/ecopa/callback"

var orgB = &ecopatest.Organization{ID: "2", Slug: "org-b", Name: "PT B"}

func newFake(t *testing.T) *ecopatest.Server {
	return ecopatest.New(t, ecopatest.Options{RedirectURI: redirect, APIToken: "company-token-123"})
}

func verifier(t *testing.T, f *ecopatest.Server, aud string) *oidc.IDTokenVerifier {
	t.Helper()
	ctx := context.Background()
	var d struct {
		Issuer  string `json:"issuer"`
		JWKSURI string `json:"jwks_uri"`
	}
	getJSON(t, f.URL+"/.well-known/openid-configuration", &d)
	p := (&oidc.ProviderConfig{IssuerURL: d.Issuer, JWKSURL: d.JWKSURI, Algorithms: []string{"RS256"}}).NewProvider(ctx)
	return p.Verifier(&oidc.Config{ClientID: aud, SupportedSigningAlgs: []string{"RS256"}})
}

func getJSON(t *testing.T, u string, v any) {
	t.Helper()
	resp, err := http.Get(u)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if err := json.NewDecoder(resp.Body).Decode(v); err != nil {
		t.Fatal(err)
	}
}

func TestDiscoveryQuirks(t *testing.T) {
	f := newFake(t)
	var d map[string]any
	getJSON(t, f.URL+"/.well-known/openid-configuration", &d)
	if d["issuer"] != "ecopa" {
		t.Fatalf("issuer = %v", d["issuer"])
	}
	if _, ok := d["code_challenge_methods_supported"]; ok {
		t.Fatal("Ecopa does not advertise PKCE")
	}
	if d["backchannel_logout_supported"] != true || d["backchannel_logout_session_supported"] != false {
		t.Fatal("backchannel flags")
	}
	if m := asSlice(t, d["token_endpoint_auth_methods_supported"]); len(m) != 1 || m[0] != "client_secret_post" {
		t.Fatalf("auth methods %v", m)
	}
	f.SetAdvertisePKCE(true)
	getJSON(t, f.URL+"/.well-known/openid-configuration", &d)
	if _, ok := d["code_challenge_methods_supported"]; !ok {
		t.Fatal("PKCE toggle")
	}
	if f.DiscoveryFetches() != 2 {
		t.Fatalf("discovery count %d", f.DiscoveryFetches())
	}
}

func TestIDTokenAndMaliciousVariantsAgainstGoOIDC(t *testing.T) {
	f := newFake(t)
	ctx := context.Background()
	v := verifier(t, f, ecopatest.Origin(redirect))
	id := ecopatest.Identity{Sub: "1234567890126", Organization: orgB, Email: "b@example.test", Name: "B", AppRole: "admin"}
	tok, err := v.Verify(ctx, f.IDToken(id))
	if err != nil {
		t.Fatalf("valid token rejected: %v", err)
	}
	var c struct {
		Org           ecopatest.Organization `json:"organization"`
		PlatformAdmin bool                   `json:"platform_admin"`
		AppRole       string                 `json:"app_role"`
	}
	if err := tok.Claims(&c); err != nil || c.Org.ID != "2" || c.AppRole != "admin" || tok.Subject != id.Sub {
		t.Fatalf("claims %+v %v", c, err)
	}
	if h, _ := ecopatest.DecodeHeader(f.IDToken(id)); h["kid"] != f.CurrentKID() || h["alg"] != "RS256" {
		t.Fatalf("header %v", h)
	}
	goOIDCRejects := map[ecopatest.BadIDToken]bool{
		ecopatest.IDAlgNone: true, ecopatest.IDHS256PublicKey: true, ecopatest.IDForeignKID: true,
		ecopatest.IDWrongIssuer: true, ecopatest.IDWrongAudience: true, ecopatest.IDAudClientIDOnly: true,
		ecopatest.IDExpired: true, ecopatest.IDNotBeforeFuture: true, ecopatest.IDBadSignature: true,
	}
	for _, kind := range ecopatest.AllBadIDTokens() {
		raw := f.BadIDTokenFor(kind, id, "")
		_, err := v.Verify(ctx, raw)
		if goOIDCRejects[kind] && err == nil {
			t.Errorf("%s accepted by go-oidc", kind)
		}
		c, _ := ecopatest.DecodeClaims(raw)
		h, _ := ecopatest.DecodeHeader(raw)
		switch kind {
		case ecopatest.IDEmptyKID:
			if h["kid"] != "" {
				t.Errorf("empty kid header %v", h)
			}
		case ecopatest.IDMissingKID:
			if _, ok := h["kid"]; ok {
				t.Errorf("kid present %v", h)
			}
		case ecopatest.IDMissingSub:
			if _, ok := c["sub"]; ok {
				t.Error("sub present")
			}
		}
	}
	if c, _ := ecopatest.DecodeClaims(f.BadIDTokenFor(ecopatest.IDWithNonce, id, "")); c["nonce"] == nil {
		t.Error("nonce missing")
	}
}

func TestLogoutTokens(t *testing.T) {
	f := newFake(t)
	ctx := context.Background()
	v := verifier(t, f, ecopatest.Origin(redirect))
	lt, err := v.VerifyLogout(ctx, f.LogoutToken("42"))
	if err != nil || lt.Subject != "42" || lt.TokenID == "" {
		t.Fatalf("valid logout token: %v %+v", err, lt)
	}
	a, _ := ecopatest.DecodeClaims(f.LogoutTokenWithJTI("42", "JTI1"))
	b, _ := ecopatest.DecodeClaims(f.LogoutTokenWithJTI("42", "JTI1"))
	if a["jti"] != b["jti"] {
		t.Fatal("replayed jti")
	}
	notGoOIDC := map[ecopatest.BadLogoutToken]bool{
		ecopatest.LogoutMissingIat: true, ecopatest.LogoutIatFuture: true, ecopatest.LogoutIatTooOld: true,
		ecopatest.LogoutEmptyKID: true,
	}
	for _, kind := range ecopatest.AllBadLogoutTokens() {
		_, err := v.VerifyLogout(ctx, f.BadLogoutTokenFor(kind, "42"))
		if !notGoOIDC[kind] && err == nil {
			t.Errorf("%s accepted by go-oidc VerifyLogout", kind)
		}
	}
}

func TestKeyRotationAndJWKSCounter(t *testing.T) {
	f := newFake(t)
	ctx := context.Background()
	v := verifier(t, f, ecopatest.Origin(redirect))
	id := ecopatest.Identity{Sub: "1", Organization: orgB}
	old := f.IDToken(id)
	if _, err := v.Verify(ctx, old); err != nil {
		t.Fatal(err)
	}
	n := f.JWKSFetches()
	if _, err := f.RotateKey(true); err != nil {
		t.Fatal(err)
	}
	if _, err := v.Verify(ctx, f.IDToken(id)); err != nil {
		t.Fatalf("new kid not refreshed: %v", err)
	}
	if f.JWKSFetches() != n+1 {
		t.Fatalf("jwks fetches %d → %d", n, f.JWKSFetches())
	}
	if len(f.PublishedKIDs()) != 2 {
		t.Fatal("overlap window")
	}
	_, _ = f.RotateKey(false)
	if len(f.PublishedKIDs()) != 1 {
		t.Fatal("retire on rotate")
	}
	before := f.JWKSFetches()
	for range 3 {
		_, _ = v.Verify(ctx, f.ForeignKIDToken(f.IDTokenClaims(id)))
	}
	if f.JWKSFetches()-before < 1 {
		t.Fatal("foreign kid did not trigger refresh")
	}
	f.SetJWKSFailing(true)
	resp, _ := http.Get(f.URL + "/oauth/jwks.json")
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatal("jwks failing mode")
	}
	_ = resp.Body.Close()
}

func TestAuthorizeAndTokenExchange(t *testing.T) {
	f := newFake(t)
	o := f.Options()
	id := ecopatest.Identity{Sub: "7", Organization: orgB, Email: "o@b.test", Name: "Owner", AppRole: "admin"}
	f.SetIdentity(id)

	verifierStr := "verifier-verifier-verifier-verifier-verifier-123"
	sum := sha256.Sum256([]byte(verifierStr))
	q := url.Values{"response_type": {"code"}, "client_id": {o.ClientID}, "redirect_uri": {redirect},
		"state": {"state-123456789"}, "code_challenge": {base64.RawURLEncoding.EncodeToString(sum[:])},
		"code_challenge_method": {"S256"}}
	loc, err := f.Authorize(f.URL + "/oauth/authenticate?" + q.Encode())
	if err != nil {
		t.Fatal(err)
	}
	cb, _ := url.Parse(loc)
	code := cb.Query().Get("code")
	if cb.Query().Get("state") != "state-123456789" || code == "" {
		t.Fatalf("callback %s", loc)
	}
	exchange := func(form url.Values, basic bool) (int, map[string]any) {
		req, _ := http.NewRequest(http.MethodPost, f.URL+"/oauth/token", strings.NewReader(form.Encode()))
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		if basic {
			req.SetBasicAuth(o.ClientID, o.ClientSecret)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = resp.Body.Close() }()
		var m map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&m)
		return resp.StatusCode, m
	}
	form := url.Values{"grant_type": {"authorization_code"}, "code": {code}, "client_id": {o.ClientID},
		"client_secret": {o.ClientSecret}, "redirect_uri": {redirect}, "code_verifier": {verifierStr}}
	form.Del("client_id")
	form.Del("client_secret")
	if st, m := exchange(form, true); st != http.StatusBadRequest || m["error"] != "Invalid Request" {
		t.Fatalf("credentials only in the Basic header: %d %v", st, m)
	}
	form.Set("client_id", o.ClientID)
	form.Set("client_secret", "wrong-client-secret")
	if st, m := exchange(form, false); st != http.StatusBadRequest || m["error_description"] != "Invalid client data." {
		t.Fatalf("wrong client_secret %d %v", st, m)
	}
	form.Set("client_secret", o.ClientSecret)
	for _, e := range []ecopatest.TokenError{ecopatest.TokenAppInactive, ecopatest.TokenAccessLost} {
		f.SetTokenError(e)
		form.Set("code", f.IssueCode(id, redirect))
		if st, m := exchange(form, false); st != http.StatusBadRequest || m["error"] != string(e) {
			t.Fatalf("%s: %d %v", e, st, m)
		}
	}
	f.SetTokenError(ecopatest.TokenOK)
	form.Set("code", f.IssueCode(id, redirect))
	form.Del("code_verifier")
	st, m := exchange(form, false)
	if st != http.StatusOK {
		t.Fatalf("exchange %d %v", st, m)
	}
	c, _ := ecopatest.DecodeClaims(asString(t, m["id_token"]))
	if c["aud"] != "http://palemo.test:8081" || c["iss"] != "ecopa" || c["nonce"] != nil || c["jti"] != nil {
		t.Fatalf("claims %v", c)
	}
	if st, m := exchange(form, false); st != http.StatusBadRequest || m["error_description"] != "Invalid code data." {
		t.Fatalf("code reuse %d %v", st, m)
	}
	form.Set("code", f.IssueCode(id, "http://other.test/auth/ecopa/callback"))
	form.Set("redirect_uri", "http://other.test/auth/ecopa/callback")
	if st, _ := exchange(form, false); st != http.StatusBadRequest {
		t.Fatal("unregistered redirect_uri accepted at token endpoint")
	}
	f.OverrideNextIDToken(func(id ecopatest.Identity, aud string) string {
		return f.BadIDTokenFor(ecopatest.IDAlgNone, id, aud)
	})
	form.Set("code", f.IssueCode(id, redirect))
	form.Set("redirect_uri", redirect)
	_, m = exchange(form, false)
	if h, _ := ecopatest.DecodeHeader(asString(t, m["id_token"])); h["alg"] != "none" {
		t.Fatal("override not applied")
	}
	if f.TokenCalls() != 8 {
		t.Fatalf("token calls %d", f.TokenCalls())
	}
	if f.LastAuthorize().Get("nonce") != "" {
		t.Fatal("unexpected nonce")
	}
	for name, edit := range map[string]func(url.Values){
		"unknown client":        func(v url.Values) { v.Set("client_id", "someone-else") },
		"unregistered redirect": func(v url.Values) { v.Set("redirect_uri", "http://other.test/auth/ecopa/callback") },
	} {
		v := url.Values{"response_type": {"code"}, "client_id": {o.ClientID}, "redirect_uri": {redirect}, "state": {"state-123456789"}}
		edit(v)
		var se *ecopatest.StatusError
		if _, err := f.Authorize(f.URL + "/oauth/authenticate?" + v.Encode()); !errors.As(err, &se) || se.Code != http.StatusBadRequest {
			t.Fatalf("%s: %v, want 400 without a redirect", name, err)
		}
	}
	short := url.Values{"response_type": {"code"}, "client_id": {o.ClientID}, "redirect_uri": {redirect}, "state": {"short"}}
	loc, err = f.Authorize(f.URL + "/oauth/authenticate?" + short.Encode())
	if back, _ := url.Parse(loc); err != nil || back.Query().Get("error") != "Invalid Request" || back.Query().Get("state") != "" {
		t.Fatalf("invalid state answered %q %v", loc, err)
	}
	f.SetAuthorizeDenied(true)
	if _, err := f.Authorize(f.URL + "/oauth/authenticate?" + q.Encode()); err == nil {
		t.Fatal("denied authorize must not redirect")
	}
}

func TestRegistrationModes(t *testing.T) {
	f := newFake(t)
	post := func(timeout time.Duration) (int, error) {
		body := `{"name":"Palemo","slug":"palemo","base_url":"http://palemo.test:8081","webhook_secret":"` + strings.Repeat("ab", 32) + `"}`
		req, _ := http.NewRequest(http.MethodPost, f.URL+"/api/app-registration-requests", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Ecopa-Registration-Token", "ABCDEF0123456789ABCDEF0123456789")
		resp, err := (&http.Client{Timeout: timeout}).Do(req)
		if err != nil {
			return 0, err
		}
		_ = resp.Body.Close()
		return resp.StatusCode, nil
	}
	if st, err := post(5 * time.Second); err != nil || st != http.StatusAccepted {
		t.Fatalf("202: %d %v", st, err)
	}
	for mode, want := range map[ecopatest.RegistrationMode]int{
		ecopatest.RegUnauthorized: 401, ecopatest.RegConflict: 409, ecopatest.RegUnprocessable: 422,
		ecopatest.RegTooManyRequests: 429, ecopatest.RegUnavailable: 503,
	} {
		f.SetRegistrationMode(mode)
		if st, err := post(5 * time.Second); err != nil || st != want {
			t.Fatalf("mode %d: %d %v", mode, st, err)
		}
	}
	f.SetRegistrationMode(ecopatest.RegTimeout)
	if _, err := post(200 * time.Millisecond); err == nil {
		t.Fatal("timeout mode answered")
	}
	f.SetRegistrationMode(ecopatest.RegDropConnection)
	if _, err := post(5 * time.Second); err == nil {
		t.Fatal("drop mode answered")
	}
	reqs := f.RegistrationRequests()
	if f.RegistrationCalls() != 8 || len(reqs) != 8 || reqs[0].ID == 0 || reqs[0].WebhookSecret == "" {
		t.Fatalf("recorded %d/%d %+v", f.RegistrationCalls(), len(reqs), reqs[0])
	}
}

func TestRegistrationCodeRotationConflictsAndDecision(t *testing.T) {
	code := "ABCDEF0123456789ABCDEF0123456789"
	f := ecopatest.New(t, ecopatest.Options{RegistrationCode: code})
	post := func(token, slug, secret string) int {
		body := `{"name":"Palemo","slug":"` + slug + `","base_url":"http://palemo.test:8081/","webhook_secret":"` + secret + `"}`
		req, _ := http.NewRequest(http.MethodPost, f.URL+"/api/app-registration-requests", strings.NewReader(body))
		req.Header.Set("X-Ecopa-Registration-Token", token)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return 0
		}
		_ = resp.Body.Close()
		return resp.StatusCode
	}
	secret := strings.Repeat("Ab", 32)
	if st := post("wrong", "palemo", "short"); st != 422 {
		t.Fatalf("validation precedes the code check, got %d", st)
	}
	if st := post("wrong", "palemo", secret); st != 401 {
		t.Fatalf("wrong code %d", st)
	}
	f.SetRegistrationMode(ecopatest.RegResponseLost)
	if st := post(code, "palemo", secret); st != 0 {
		t.Fatalf("lost response answered %d", st)
	}
	f.SetRegistrationMode(ecopatest.RegAccepted)
	if st := post(code, "palemo", secret); st != 401 {
		t.Fatalf("the code must rotate after an accepted request, got %d", st)
	}
	if st := post(f.CurrentRegistrationCode(), "palemo", secret); st != 409 {
		t.Fatalf("pending slug %d", st)
	}
	reqs := f.RegistrationRequests()
	id := reqs[2].ID
	d, ok := f.ApproveRegistration(id)
	if !ok || d.SigningSecret != code || d.WebhookSecret != secret || f.Options().RedirectURI != "http://palemo.test:8081/auth/ecopa/callback" {
		t.Fatalf("decision %+v %v", d.Event, ok)
	}
	if _, ok := f.RejectRegistration(id, "late"); ok {
		t.Fatal("a decided request was decided again")
	}
	if st := post(f.CurrentRegistrationCode(), "palemo", secret); st != 409 {
		t.Fatalf("registered slug %d", st)
	}
	owner := ecopatest.Identity{Sub: "1", Organization: orgB}
	if ev := f.AfterApproval(owner); len(ev) != 2 || ev[0].Event != "app.access.granted" || ev[1].Event != "app.admin_bootstrap" {
		t.Fatalf("events after approval %+v", ev)
	}
}

func TestAccessesPagination(t *testing.T) {
	f := newFake(t)
	var list []ecopatest.Access
	now := time.Now()
	for i := range 5 {
		a := ecopatest.Access{User: ecopatest.Identity{Sub: string(rune('1' + i)), Organization: orgB}, GrantedAt: now}
		if i == 4 {
			a.RevokedAt = &now
		}
		list = append(list, a)
	}
	f.SetAccesses(list)
	get := func(token, path string) (int, map[string]any) {
		req, _ := http.NewRequest(http.MethodGet, f.URL+path, nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = resp.Body.Close() }()
		var m map[string]any
		b, _ := io.ReadAll(resp.Body)
		_ = json.Unmarshal(b, &m)
		return resp.StatusCode, m
	}
	if st, _ := get("", "/api/apps/palemo/accesses"); st != 401 {
		t.Fatal("missing token")
	}
	if st, _ := get("wrong", "/api/apps/palemo/accesses"); st != 403 {
		t.Fatal("wrong token")
	}
	st, m := get("company-token-123", "/api/apps/palemo/accesses?per_page=2&include_revoked=false&page=2")
	meta := asMap(t, m["meta"])
	if st != 200 || meta["last_page"] != float64(2) || meta["total"] != float64(4) || len(asSlice(t, m["data"])) != 2 {
		t.Fatalf("page 2: %d %v", st, m)
	}
	if uid := asMap(t, asSlice(t, m["data"])[0])["user_id"]; uid != float64(3) {
		t.Fatalf("numeric user_id quirk: %v", uid)
	}
	f.SetAccessesErrorOnPage(2, 500)
	if st, _ := get("company-token-123", "/api/apps/palemo/accesses?per_page=2&page=2"); st != 500 {
		t.Fatal("error in the middle")
	}
	if st, _ := get("company-token-123", "/api/users/1/app-accesses"); st != 200 {
		t.Fatal("user accesses")
	}
	if st, m := get("company-token-123", "/api/users/5/app-accesses"); st != 200 || len(asSlice(t, m["data"])) != 0 {
		t.Fatalf("revoked access listed: %d %v", st, m)
	}
	f.SetUnassignedUsers("77")
	if st, m := get("company-token-123", "/api/users/77/app-accesses"); st != 200 || len(asSlice(t, m["data"])) != 0 {
		t.Fatalf("unassigned user: %d %v", st, m)
	}
	if st, _ := get("company-token-123", "/api/users/78/app-accesses"); st != 404 {
		t.Fatalf("unknown user: %d", st)
	}
	if st, _ := get("company-token-123", "/api/apps/"+ecopatest.OtherAppSlug+"/accesses"); st != 403 {
		t.Fatal("another application's slug")
	}
	f.SetAppRestricted(false)
	if st, _ := get("company-token-123", "/api/apps/palemo/accesses"); st != 403 {
		t.Fatal("the accesses API answered for an unrestricted application")
	}
}

func TestWebhookSender(t *testing.T) {
	f := newFake(t)
	var (
		mu     sync.Mutex
		got    []http.Header
		bodies [][]byte
	)
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		mu.Lock()
		got = append(got, r.Header.Clone())
		bodies = append(bodies, b)
		mu.Unlock()
		if r.Header.Get("X-Ecopa-Signature") != ecopatest.Signature("key-int", b) {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.WriteHeader(http.StatusOK)
	}))
	defer target.Close()
	ws := ecopatest.NewWebhookSender(target.URL)
	ctx := context.Background()
	id := ecopatest.Identity{Sub: "9", Organization: orgB}
	d, err := ws.Send(ctx, "key-int", f.AccessGranted(id))
	if err != nil || d.Status != 200 {
		t.Fatalf("send %v %d", err, d.Status)
	}
	if !strings.HasPrefix(d.Signature, "sha256=") || len(d.Signature) != 71 {
		t.Fatalf("signature %q", d.Signature)
	}
	if sent := got[0]; sent.Get("X-Ecopa-Delivery") == "" || !strings.Contains(string(bodies[0]), `"event_id":"`+sent.Get("X-Ecopa-Delivery")+`"`) {
		t.Fatal("Ecopa sends event_id as X-Ecopa-Delivery")
	}
	if r, _ := ws.Replay(ctx, d); r.Status != 200 || string(bodies[1]) != string(bodies[0]) {
		t.Fatal("replay")
	}
	if d, _ := ws.Send(ctx, "key-int", f.AccessGranted(id), ecopatest.WithTamperedBody()); d.Status != 401 {
		t.Fatal("tampered accepted")
	}
	if d, _ := ws.Send(ctx, "registration-code", f.AccessGranted(id)); d.Status != 401 {
		t.Fatal("wrong secret accepted")
	}
	if d, _ := ws.Send(ctx, "key-int", f.AccessGranted(id), ecopatest.WithoutHeader("X-Ecopa-Signature")); d.Status != 401 || got[len(got)-1].Get("X-Ecopa-Signature") != "" {
		t.Fatal("missing header")
	}
	revoked := f.AccessRevoked(id, true)
	granted := ecopatest.Stale(f.AccessGranted(id), time.Hour)
	ds, err := ws.SendReversed(ctx, "key-int", revoked, granted)
	if err != nil || len(ds) != 2 || ds[0].Event != "app.access.granted" {
		t.Fatalf("reversed %v", err)
	}
	var env map[string]any
	_ = json.Unmarshal(ds[1].Body, &env)
	if env["event"] != "app.access.revoked" || !strings.HasSuffix(asString(t, env["occurred_at"]), "+00:00") {
		t.Fatalf("envelope %v", env)
	}
	if subj := asMap(t, env["subject"]); subj["hard_deleted"] != true || subj["user_id"] != "9" {
		t.Fatalf("subject %v", subj)
	}
	cds, err := ws.SendConcurrently(ctx, "key-int", f.UserDisabled(id), 4)
	if err != nil || len(cds) != 4 {
		t.Fatal("concurrent")
	}
}

func asMap(t *testing.T, v any) map[string]any {
	t.Helper()
	m, ok := v.(map[string]any)
	if !ok {
		t.Fatalf("not an object: %T", v)
	}
	return m
}

func asSlice(t *testing.T, v any) []any {
	t.Helper()
	m, ok := v.([]any)
	if !ok {
		t.Fatalf("not an array: %T", v)
	}
	return m
}

func asString(t *testing.T, v any) string {
	t.Helper()
	m, ok := v.(string)
	if !ok {
		t.Fatalf("not a string: %T", v)
	}
	return m
}
