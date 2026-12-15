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

var (
	ErrDisabled          = errors.New("oidcrp: ecopa integration is not enabled")
	ErrInvalidToken      = errors.New("oidcrp: invalid token")
	ErrKeySetUnavailable = errors.New("oidcrp: key set unavailable")
	ErrNotImplemented    = errors.New("oidcrp: not implemented yet")
	ErrExchange          = errors.New("oidcrp: code exchange failed")
)

const (
	discoveryTTL               = time.Hour
	discoveryRetryEvery        = time.Minute
	httpTimeout                = 5 * time.Second
	exchangeTimeout            = 10 * time.Second
	jwksMinRefresh             = 60 * time.Second
	jwksRetryWhileNoKeyFetched = 10 * time.Second
	maxMetadataBytes           = 256 << 10
	logoutIATFuture            = 60 * time.Second
	logoutIATMaxAge            = 10 * time.Minute
	maxClaimLen                = 255
	maxIssuerLen               = 2048
	CallbackPath               = "/auth/ecopa/callback"
)

type Discovery struct {
	Issuer                     string
	AuthorizationEndpoint      string
	TokenEndpoint              string
	JWKSURI                    string
	EndSessionEndpoint         string
	CodeChallengeMethods       []string
	BackchannelLogoutSupported bool
}

type Organization struct {
	ID   string
	Name string
}

type IDClaims struct {
	Issuer        string
	Subject       string
	Email         string
	Name          string
	Organization  *Organization
	PlatformAdmin bool
	AppRole       string
	SID           string
	ExpiresAt     time.Time
}

type LogoutClaims struct {
	Issuer    string
	Subject   string
	SID       string
	JTI       string
	IssuedAt  time.Time
	ExpiresAt time.Time
}

type LogoutVerifier interface {
	VerifyLogout(ctx context.Context, rawToken string) (LogoutClaims, error)
}

type AuthRequest struct {
	URL          string
	CodeVerifier string
}

type Options struct {
	Config            *config.Store
	PublicOrigin      string
	AllowInsecureHTTP bool
	PKCE              platformconfig.PKCEMode
	HTTPClient        *http.Client
	Logger            *slog.Logger
	Now               func() time.Time
}

type settings struct {
	On           bool
	LogoutReady  bool
	EcopaURL     string
	RedirectURI  string
	ClientID     string
	ClientSecret string
}

type RP struct {
	o    Options
	load func(ctx context.Context, withSecrets bool) (settings, error)

	mu          sync.Mutex
	prov        *providerState
	discFailURL string
	discFailAt  time.Time
}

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

func noRedirect(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }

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

func Origin(u string) string {
	p, err := url.Parse(u)
	if err != nil || p.Host == "" || p.User != nil || (p.Scheme != "https" && p.Scheme != "http") {
		return ""
	}
	return p.Scheme + "://" + strings.ToLower(p.Host)
}

func (rp *RP) active(ctx context.Context, withSecrets bool) (settings, error) {
	return rp.activeFor(ctx, withSecrets, false)
}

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
		return cur, nil
	}
	if cur == nil && rp.discFailURL == s.EcopaURL && now.Sub(rp.discFailAt) < discoveryRetryEvery {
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
	if d.Issuer == "" || len(d.Issuer) > maxIssuerLen {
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

func (rp *RP) pkce(d Discovery) bool {
	return rp.o.PKCE != platformconfig.PKCEOff && slices.Contains(d.CodeChallengeMethods, "S256")
}

const clientSecretPost = oauth2.AuthStyleInParams

func oauthConfig(ps *providerState, s settings) *oauth2.Config {
	return &oauth2.Config{
		ClientID: s.ClientID, ClientSecret: s.ClientSecret, RedirectURL: s.RedirectURI,
		Endpoint: oauth2.Endpoint{
			AuthURL: ps.disc.AuthorizationEndpoint, TokenURL: ps.disc.TokenEndpoint,
			AuthStyle: clientSecretPost,
		},
		Scopes: []string{oidc.ScopeOpenID, oidc.ScopeProfile, oidc.ScopeEmail},
	}
}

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
			reason = fmt.Sprintf("status %d", re.Response.StatusCode)
		}
		rp.o.Logger.WarnContext(ctx, "ecopa sso: code exchange failed", slog.String("reason", reason))
		return IDClaims{}, ErrExchange
	}
	raw, _ := tok.Extra("id_token").(string)
	if raw == "" {
		rp.o.Logger.WarnContext(ctx, "ecopa sso: token response without id_token")
		return IDClaims{}, ErrInvalidToken
	}
	return rp.verifyIDToken(ctx, ps, raw)
}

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
	case lt.Subject == "" || len(lt.Subject) > maxClaimLen:
		return LogoutClaims{}, rp.reject(ctx, "logout token", "sub missing or too long")
	case len(lt.TokenID) > maxClaimLen || len(lt.SessionID) > maxClaimLen:
		return LogoutClaims{}, rp.reject(ctx, "logout token", "jti/sid too long")
	}
	return LogoutClaims{
		Issuer: lt.Issuer, Subject: lt.Subject, SID: lt.SessionID, JTI: lt.TokenID,
		IssuedAt: lt.IssuedAt, ExpiresAt: lt.Expiry,
	}, nil
}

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
