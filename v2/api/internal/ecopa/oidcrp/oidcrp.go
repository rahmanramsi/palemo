// Package oidcrp is the OpenID Connect relying party for Ecopa (contract
// #05/#08, ECOPA.md §2 P3/P4, §6, §8): own discovery fetch (issuer "ecopa"
// is not a URL, so go-oidc NewProvider cannot be used), a bounded KeySet
// (refresh at most once per 60 s for unknown kid, 5 s HTTP timeout, kid
// required), ID-token and logout-token verification with the extra checks
// go-oidc v3.22 does not do (kid present, alg RS256, sub present, iat
// sanity on logout tokens), and the authorization-code exchange
// (client_secret_post, 10 s, no redirects, PKCE only when advertised).
//
// Owner: ecopa-sso (implementation). ecopa-events consumes LogoutVerifier
// (VerifyLogout) through Deps.Ecopa.RP; this file fixes the shared surface
// in the wave-5 foundation — do not change signatures without telling
// ecopa-events.
//
// Nothing in this package logs or returns token material, codes, state or
// client secrets; error messages are classified reasons only.
package oidcrp

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"

	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	platformconfig "github.com/palemo/palemo/v2/api/internal/platform/config"
)

// Errors. Messages never contain token material.
var (
	// ErrDisabled: integration off or not SSO-ready (config.Values.SSOReady).
	ErrDisabled = errors.New("oidcrp: ecopa integration is not enabled")
	// ErrInvalidToken: any signature/claim failure (callers answer
	// ecopa_token_invalid / 400 invalid_token without detail).
	ErrInvalidToken = errors.New("oidcrp: invalid token")
	// ErrKeySetUnavailable: JWKS or discovery could not be fetched
	// (back-channel logout answers 503 so the IdP retries).
	ErrKeySetUnavailable = errors.New("oidcrp: key set unavailable")
	// ErrNotImplemented: kept for API compatibility (no longer returned).
	ErrNotImplemented = errors.New("oidcrp: not implemented yet")
	// ErrExchange: the token endpoint refused the code or could not be
	// reached (callers answer ecopa_token_invalid; no detail is exposed).
	ErrExchange = errors.New("oidcrp: code exchange failed")
)

// Timeouts and bounds (ECOPA.md §6).
const (
	discoveryTTL        = time.Hour
	discoveryRetryEvery = time.Minute // after a failed refresh, serve stale for this long
	httpTimeout         = 5 * time.Second
	exchangeTimeout     = 10 * time.Second
	jwksMinRefresh      = 60 * time.Second
	jwksEmptyRetry      = 10 * time.Second // retry sooner while no key was ever fetched
	maxMetadataBytes    = 256 << 10
	logoutIATFuture     = 60 * time.Second
	logoutIATMaxAge     = 10 * time.Minute
	// CallbackPath is the redirect URI path registered with Ecopa.
	CallbackPath = "/auth/ecopa/callback"
)

// Discovery is the subset of the provider metadata Palemo uses. Every
// endpoint must share the origin of ecopa_url (checked when fetched).
type Discovery struct {
	Issuer                     string
	AuthorizationEndpoint      string
	TokenEndpoint              string
	JWKSURI                    string
	EndSessionEndpoint         string // "" when not advertised
	CodeChallengeMethods       []string
	BackchannelLogoutSupported bool
}

// Organization is the `organization` claim.
type Organization struct {
	ID   string
	Name string
}

// IDClaims are the verified ID-token claims Palemo reads (explicit struct,
// json/v2). role/app_role/app_scopes are carried for onboarding case 2
// (app_role == "admin" decides only whether the wizard is shown, §3a) and
// never used for authorization.
type IDClaims struct {
	Issuer        string
	Subject       string // non-empty, ≤ 255
	Email         string
	Name          string
	Organization  *Organization // nil → ecopa_no_organization
	PlatformAdmin bool
	AppRole       string
	SID           string // IdP session id when present (Keycloak); Ecopa sends none
	ExpiresAt     time.Time
}

// LogoutClaims are the verified logout-token claims.
type LogoutClaims struct {
	Issuer    string
	Subject   string // required for Ecopa; "" only when SID is set (other IdPs)
	SID       string
	JTI       string
	IssuedAt  time.Time
	ExpiresAt time.Time
}

// LogoutVerifier verifies back-channel logout tokens (used by ecopa-events).
type LogoutVerifier interface {
	VerifyLogout(ctx context.Context, rawToken string) (LogoutClaims, error)
}

// AuthRequest is what /auth/ecopa/redirect needs to send the browser to
// the IdP. CodeVerifier is "" when PKCE is off for this provider.
type AuthRequest struct {
	URL          string
	CodeVerifier string
}

// Options configures the RP.
type Options struct {
	// Config is the integration store (ecopa_url, client_id, client_secret,
	// redirect_uri, integration_status) — read on each login so webhook
	// approval and `ecopa set-status` take effect without restart.
	Config *config.Store
	// PublicOrigin is PALEMO_PUBLIC_ORIGIN (token audience = origin of the
	// redirect URI; must equal it).
	PublicOrigin string
	// AllowInsecureHTTP permits http:// Ecopa URLs (development only).
	AllowInsecureHTTP bool
	// PKCE is PALEMO_OIDC_PKCE (auto: only when discovery advertises S256).
	PKCE platformconfig.PKCEMode
	// HTTPClient for discovery/JWKS/token calls (nil → a client with the
	// §6 timeouts and redirects disabled). Redirects are always refused.
	HTTPClient *http.Client
	Logger     *slog.Logger
	Now        func() time.Time // time.Now when nil
}

// settings are the per-login integration values (secrets decrypted only
// for the duration of one call, never logged).
type settings struct {
	On bool
	// LogoutReady: ecopa_url and redirect_uri configured, whatever the
	// integration status — back-channel logout must keep revoking sessions
	// created before an emergency `set-status off` (as webhooks do).
	LogoutReady  bool
	EcopaURL     string
	RedirectURI  string
	ClientID     string
	ClientSecret string
}

// RP is the relying party. Safe for concurrent use.
type RP struct {
	o Options
	// load reads the settings (the config store in production; tests
	// replace it).
	load func(ctx context.Context, withSecrets bool) (settings, error)

	mu   sync.Mutex
	prov *providerState
	// Negative cache while no metadata exists: the ecopa_url whose discovery
	// last failed and when; no refetch for discoveryRetryEvery.
	discFailURL string
	discFailAt  time.Time
}

// providerState is the cached discovery of one ecopa_url plus the key set
// and verifier built from it.
type providerState struct {
	ecopaURL  string
	audience  string
	disc      Discovery
	fetchedAt time.Time
	failedAt  time.Time
	provider  *oidc.Provider
	keys      *boundedKeySet
	verifier  *oidc.IDTokenVerifier
}

// New returns the RP. It does no I/O.
func New(o Options) *RP {
	if o.Now == nil {
		o.Now = time.Now
	}
	if o.Logger == nil {
		o.Logger = slog.Default()
	}
	rp := &RP{o: o}
	rp.load = rp.loadFromStore
	return rp
}

func (rp *RP) now() time.Time { return rp.o.Now() }

// noRedirect makes every client refuse redirects (§6: a redirect could
// leak the code/secret to another host).
func noRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

// client returns the HTTP client with timeout t and redirects disabled.
func (rp *RP) client(t time.Duration) *http.Client {
	c := &http.Client{Timeout: t}
	if rp.o.HTTPClient != nil {
		cp := *rp.o.HTTPClient
		c = &cp
		if c.Timeout == 0 || c.Timeout > t {
			c.Timeout = t
		}
	}
	c.CheckRedirect = noRedirect
	return c
}

func (rp *RP) loadFromStore(ctx context.Context, withSecrets bool) (settings, error) {
	if rp.o.Config == nil {
		return settings{}, nil
	}
	v, err := rp.o.Config.Load(ctx, nil)
	if err != nil {
		return settings{}, err
	}
	s := settings{On: v.SSOReady(), LogoutReady: v.EcopaURL != "" && v.RedirectURI != "",
		EcopaURL: v.EcopaURL, RedirectURI: v.RedirectURI}
	if !s.On || !withSecrets {
		return s, nil
	}
	id, ok, err := rp.o.Config.Secret(ctx, nil, config.KeyClientID)
	if err != nil || !ok {
		return settings{}, errors.Join(ErrDisabled, err)
	}
	sec, ok, err := rp.o.Config.Secret(ctx, nil, config.KeyClientSecret)
	if err != nil || !ok {
		return settings{}, errors.Join(ErrDisabled, err)
	}
	s.ClientID, s.ClientSecret = string(id.Bytes()), string(sec.Bytes())
	return s, nil
}

// Origin returns scheme://host[:port] (lower-cased host) of an absolute
// URL, or "" when u is not an absolute http(s) URL.
func Origin(u string) string {
	p, err := url.Parse(u)
	if err != nil || p.Host == "" || p.User != nil || (p.Scheme != "https" && p.Scheme != "http") {
		return ""
	}
	return p.Scheme + "://" + strings.ToLower(p.Host)
}

// active returns the settings when SSO can run: integration on, ecopa_url
// a valid origin (https unless AllowInsecureHTTP), and the redirect URI
// exactly {PALEMO_PUBLIC_ORIGIN}/auth/ecopa/callback (token audience).
func (rp *RP) active(ctx context.Context, withSecrets bool) (settings, error) {
	return rp.activeFor(ctx, withSecrets, false)
}

// activeFor is active; forLogout also accepts an integration that is off
// (LogoutReady) so back-channel logout works during an emergency switch-off.
func (rp *RP) activeFor(ctx context.Context, withSecrets, forLogout bool) (settings, error) {
	if rp == nil || rp.o.PublicOrigin == "" || rp.load == nil {
		return settings{}, ErrDisabled
	}
	s, err := rp.load(ctx, withSecrets)
	if err != nil {
		if errors.Is(err, ErrDisabled) {
			return settings{}, ErrDisabled
		}
		return settings{}, err
	}
	if !s.On && (!forLogout || !s.LogoutReady) {
		return settings{}, ErrDisabled
	}
	if !rp.validEcopaURL(s.EcopaURL) {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: ecopa_url is not a valid origin")
		return settings{}, ErrDisabled
	}
	if s.RedirectURI != rp.o.PublicOrigin+CallbackPath {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: redirect_uri does not match PALEMO_PUBLIC_ORIGIN"+CallbackPath)
		return settings{}, ErrDisabled
	}
	return s, nil
}

// validEcopaURL: an origin (Ecopa); in development (AllowInsecureHTTP) also
// an issuer base URL with a path (local Keycloak realm interop).
func (rp *RP) validEcopaURL(u string) bool {
	if o, ok := platformconfig.ValidOrigin(u, rp.o.AllowInsecureHTTP); ok && o == strings.TrimSuffix(u, "/") {
		return true
	}
	if !rp.o.AllowInsecureHTTP {
		return false
	}
	d, ok := platformconfig.ValidDevIssuerURL(u)
	return ok && d == strings.TrimSuffix(u, "/")
}

// Enabled reports whether SSO can start (integration on and configured,
// PALEMO_PUBLIC_ORIGIN set). Used by getAuthConfig and the redirect.
func (rp *RP) Enabled(ctx context.Context) (bool, error) {
	if rp == nil || rp.o.PublicOrigin == "" {
		return false, nil
	}
	if _, err := rp.active(ctx, false); err != nil {
		if errors.Is(err, ErrDisabled) {
			return false, nil
		}
		return false, err
	}
	return true, nil
}

// Discovery returns the (cached) provider metadata.
func (rp *RP) Discovery(ctx context.Context) (Discovery, error) {
	s, err := rp.active(ctx, false)
	if err != nil {
		return Discovery{}, err
	}
	ps, err := rp.provider(ctx, s)
	if err != nil {
		return Discovery{}, err
	}
	return ps.disc, nil
}

// provider returns the cached provider state for s.EcopaURL, fetching
// discovery when absent, stale (1 h) or for another ecopa_url. A failed
// refresh keeps serving the previous metadata (retried at most once a
// minute); without any metadata it fails with ErrKeySetUnavailable, and
// after such a failure it does not refetch for a minute (negative cache).
func (rp *RP) provider(ctx context.Context, s settings) (*providerState, error) {
	rp.mu.Lock()
	defer rp.mu.Unlock()
	now := rp.now()
	aud := Origin(s.RedirectURI)
	cur := rp.prov
	if cur != nil && (cur.ecopaURL != s.EcopaURL || cur.audience != aud) {
		cur = nil
	}
	if cur != nil && now.Sub(cur.fetchedAt) < discoveryTTL {
		return cur, nil
	}
	if cur != nil && !cur.failedAt.IsZero() && now.Sub(cur.failedAt) < discoveryRetryEvery {
		return cur, nil // stale but usable; refresh failed recently
	}
	if cur == nil && rp.discFailURL == s.EcopaURL && now.Sub(rp.discFailAt) < discoveryRetryEvery {
		// Bounded: unauthenticated requests must not drive a discovery
		// fetch each while Ecopa is unreachable.
		return nil, fmt.Errorf("%w: discovery (recent failure)", ErrKeySetUnavailable)
	}
	disc, err := rp.fetchDiscovery(ctx, s.EcopaURL)
	if err != nil {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: discovery fetch failed", slog.String("reason", err.Error()))
		if cur != nil {
			cur.failedAt = now
			return cur, nil
		}
		rp.discFailURL, rp.discFailAt = s.EcopaURL, now
		return nil, fmt.Errorf("%w: discovery", ErrKeySetUnavailable)
	}
	rp.discFailURL = ""
	if cur != nil && cur.disc.JWKSURI == disc.JWKSURI && cur.disc.Issuer == disc.Issuer {
		// Same keys and issuer: keep the key cache, refresh the metadata.
		cur.disc, cur.fetchedAt, cur.failedAt = disc, now, time.Time{}
		return cur, nil
	}
	ctxc := oidc.ClientContext(context.WithoutCancel(ctx), rp.client(httpTimeout))
	pc := oidc.ProviderConfig{
		IssuerURL: disc.Issuer, AuthURL: disc.AuthorizationEndpoint, TokenURL: disc.TokenEndpoint,
		JWKSURL: disc.JWKSURI, Algorithms: []string{"RS256"},
	}
	ks := newBoundedKeySet(disc.JWKSURI, rp.client(httpTimeout), rp.o.Now)
	ps := &providerState{
		ecopaURL: s.EcopaURL, audience: aud, disc: disc, fetchedAt: now,
		provider: pc.NewProvider(ctxc), keys: ks,
	}
	ps.verifier = oidc.NewVerifier(disc.Issuer, ks, &oidc.Config{
		ClientID: aud, SupportedSigningAlgs: []string{"RS256"}, Now: rp.o.Now,
	})
	rp.prov = ps
	return ps, nil
}

// discoveryJSON is the wire shape (json/v2; unknown members ignored).
type discoveryJSON struct {
	Issuer                     string   `json:"issuer"`
	AuthorizationEndpoint      string   `json:"authorization_endpoint"`
	TokenEndpoint              string   `json:"token_endpoint"`
	JWKSURI                    string   `json:"jwks_uri"`
	EndSessionEndpoint         string   `json:"end_session_endpoint"`
	CodeChallengeMethods       []string `json:"code_challenge_methods_supported"`
	IDTokenSigningAlgs         []string `json:"id_token_signing_alg_values_supported"`
	BackchannelLogoutSupported bool     `json:"backchannel_logout_supported"`
}

func (rp *RP) fetchDiscovery(ctx context.Context, ecopaURL string) (Discovery, error) {
	base := strings.TrimSuffix(ecopaURL, "/")
	var d discoveryJSON
	if err := getJSON(ctx, rp.client(httpTimeout), base+"/.well-known/openid-configuration", &d); err != nil {
		return Discovery{}, err
	}
	origin := Origin(base)
	if d.Issuer == "" || len(d.Issuer) > 2048 {
		return Discovery{}, errors.New("discovery: issuer missing")
	}
	for name, u := range map[string]string{
		"authorization_endpoint": d.AuthorizationEndpoint, "token_endpoint": d.TokenEndpoint, "jwks_uri": d.JWKSURI,
	} {
		if u == "" || Origin(u) != origin {
			return Discovery{}, fmt.Errorf("discovery: %s missing or not on the ecopa_url origin", name)
		}
	}
	if d.EndSessionEndpoint != "" && Origin(d.EndSessionEndpoint) != origin {
		return Discovery{}, errors.New("discovery: end_session_endpoint not on the ecopa_url origin")
	}
	if len(d.IDTokenSigningAlgs) > 0 && !slices.Contains(d.IDTokenSigningAlgs, "RS256") {
		return Discovery{}, errors.New("discovery: RS256 not supported")
	}
	return Discovery{
		Issuer: d.Issuer, AuthorizationEndpoint: d.AuthorizationEndpoint, TokenEndpoint: d.TokenEndpoint,
		JWKSURI: d.JWKSURI, EndSessionEndpoint: d.EndSessionEndpoint, CodeChallengeMethods: d.CodeChallengeMethods,
		BackchannelLogoutSupported: d.BackchannelLogoutSupported,
	}, nil
}

// pkce reports whether PKCE S256 is used with this provider (P1).
func (rp *RP) pkce(d Discovery) bool {
	return rp.o.PKCE != platformconfig.PKCEOff && slices.Contains(d.CodeChallengeMethods, "S256")
}

func oauthConfig(ps *providerState, s settings) *oauth2.Config {
	return &oauth2.Config{
		ClientID: s.ClientID, ClientSecret: s.ClientSecret, RedirectURL: s.RedirectURI,
		Endpoint: oauth2.Endpoint{
			AuthURL: ps.disc.AuthorizationEndpoint, TokenURL: ps.disc.TokenEndpoint,
			AuthStyle: oauth2.AuthStyleInParams, // client_secret_post
		},
		// Ecopa ignores scope; sent for other IdPs (Keycloak).
		Scopes: []string{oidc.ScopeOpenID, oidc.ScopeProfile, oidc.ScopeEmail},
	}
}

// AuthCodeURL builds the authorization request for state (PKCE verifier
// generated when enabled for this provider). No nonce is sent (Ecopa does
// not support it; the browser-bound single-use state replaces it, §6).
func (rp *RP) AuthCodeURL(ctx context.Context, state string) (AuthRequest, error) {
	s, err := rp.active(ctx, true)
	if err != nil {
		return AuthRequest{}, err
	}
	ps, err := rp.provider(ctx, s)
	if err != nil {
		return AuthRequest{}, err
	}
	cfg := oauthConfig(ps, s)
	var ar AuthRequest
	var opts []oauth2.AuthCodeOption
	if rp.pkce(ps.disc) {
		ar.CodeVerifier = oauth2.GenerateVerifier()
		opts = append(opts, oauth2.S256ChallengeOption(ar.CodeVerifier))
	}
	ar.URL = cfg.AuthCodeURL(state, opts...)
	return ar, nil
}

// Exchange trades the code for tokens (client_secret_post, 10 s, no
// redirects) and returns the verified ID-token claims; the access token is
// discarded (§6 step 5).
func (rp *RP) Exchange(ctx context.Context, code, codeVerifier string) (IDClaims, error) {
	s, err := rp.active(ctx, true)
	if err != nil {
		return IDClaims{}, err
	}
	ps, err := rp.provider(ctx, s)
	if err != nil {
		return IDClaims{}, err
	}
	cfg := oauthConfig(ps, s)
	ctx2, cancel := context.WithTimeout(ctx, exchangeTimeout)
	defer cancel()
	ctx2 = context.WithValue(ctx2, oauth2.HTTPClient, rp.client(exchangeTimeout))
	var opts []oauth2.AuthCodeOption
	if codeVerifier != "" {
		opts = append(opts, oauth2.VerifierOption(codeVerifier))
	}
	tok, err := cfg.Exchange(ctx2, code, opts...)
	if err != nil {
		reason := "transport"
		var re *oauth2.RetrieveError
		if errors.As(err, &re) && re.Response != nil {
			reason = fmt.Sprintf("status %d", re.Response.StatusCode) // never the body
		}
		rp.o.Logger.WarnContext(ctx, "ecopa sso: code exchange failed", slog.String("reason", reason))
		return IDClaims{}, ErrExchange
	}
	raw, _ := tok.Extra("id_token").(string)
	// The access token (and any refresh token) in tok is dropped here:
	// never stored, never used (E4).
	if raw == "" {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: token response without id_token")
		return IDClaims{}, ErrInvalidToken
	}
	return rp.verifyIDToken(ctx, ps, raw)
}

// VerifyIDToken verifies a raw ID token (§6 step 4).
func (rp *RP) VerifyIDToken(ctx context.Context, raw string) (IDClaims, error) {
	s, err := rp.active(ctx, false)
	if err != nil {
		return IDClaims{}, err
	}
	ps, err := rp.provider(ctx, s)
	if err != nil {
		return IDClaims{}, err
	}
	return rp.verifyIDToken(ctx, ps, raw)
}

// VerifyLogout verifies a back-channel logout token (§8 step 2): go-oidc
// VerifyLogout (signature via the bounded KeySet, events claim, no nonce,
// jti, exp, iss, aud = origin of the redirect URI) plus kid present, alg
// RS256, iat present / ≤ 60 s in the future / ≤ 10 min old, and sub
// required (Ecopa always sends sub; sid is optional). Errors:
// ErrInvalidToken, ErrKeySetUnavailable (JWKS/discovery fetch failed →
// 503 so the IdP retries), ErrDisabled (ecopa_url/redirect_uri not
// configured; works while integration_status is off).
func (rp *RP) VerifyLogout(ctx context.Context, raw string) (LogoutClaims, error) {
	s, err := rp.activeFor(ctx, false, true)
	if err != nil {
		return LogoutClaims{}, err
	}
	ps, err := rp.provider(ctx, s)
	if err != nil {
		return LogoutClaims{}, err
	}
	vs := &verifyStatus{}
	lt, err := ps.verifier.VerifyLogout(withStatus(ctx, vs), raw)
	if err != nil {
		return LogoutClaims{}, rp.classify(ctx, "logout token", vs, err)
	}
	now := rp.now()
	switch {
	case lt.IssuedAt.IsZero():
		return LogoutClaims{}, rp.reject(ctx, "logout token", "iat missing")
	case lt.IssuedAt.After(now.Add(logoutIATFuture)):
		return LogoutClaims{}, rp.reject(ctx, "logout token", "iat in the future")
	case lt.IssuedAt.Before(now.Add(-logoutIATMaxAge)):
		return LogoutClaims{}, rp.reject(ctx, "logout token", "iat too old")
	case lt.Subject == "" || len(lt.Subject) > 255:
		return LogoutClaims{}, rp.reject(ctx, "logout token", "sub missing or too long")
	case len(lt.TokenID) > 255 || len(lt.SessionID) > 255:
		return LogoutClaims{}, rp.reject(ctx, "logout token", "jti/sid too long")
	}
	return LogoutClaims{
		Issuer: lt.Issuer, Subject: lt.Subject, SID: lt.SessionID, JTI: lt.TokenID,
		IssuedAt: lt.IssuedAt, ExpiresAt: lt.Expiry,
	}, nil
}

// classify maps a go-oidc verification error: key-set fetch failures →
// ErrKeySetUnavailable, everything else → ErrInvalidToken. Only a
// classified reason is logged (go-oidc messages may quote claim values).
func (rp *RP) classify(ctx context.Context, what string, vs *verifyStatus, err error) error {
	if vs.unavailable {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: key set unavailable", slog.String("token", what))
		return ErrKeySetUnavailable
	}
	reason := "signature or claims"
	var te *oidc.TokenExpiredError
	if errors.As(err, &te) {
		reason = "expired"
	} else if vs.reason != "" {
		reason = vs.reason
	}
	return rp.reject(ctx, what, reason)
}

func (rp *RP) reject(ctx context.Context, what, reason string) error {
	rp.o.Logger.InfoContext(ctx, "ecopa sso: token rejected", slog.String("token", what), slog.String("reason", reason))
	return ErrInvalidToken
}

var _ LogoutVerifier = (*RP)(nil)
