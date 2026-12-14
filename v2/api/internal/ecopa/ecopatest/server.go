package ecopatest

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"
)

// Organization is the `organization` claim / webhook object.
type Organization struct {
	ID   string `json:"id"`
	Slug string `json:"slug"`
	Name string `json:"name"`
}

// Identity is an Ecopa user as the fake presents it in ID tokens, webhooks
// and the accesses API.
type Identity struct {
	Sub           string        // stable Ecopa user id ("" → token without sub)
	Organization  *Organization // nil → `organization: null`
	Email         string
	Name          string
	PlatformAdmin bool
	// AppRole is the compatibility claim: per Ecopa ADR-025 "admin" for
	// Platform/Organization Owners, "user" for every other allowed user.
	// "" defaults to "user".
	AppRole string
	// Role is the coarse Ecopa role claim ("user" by default).
	Role string
}

func (id Identity) appRole() string {
	if id.AppRole == "" {
		return "user"
	}
	return id.AppRole
}

func (id Identity) role() string {
	if id.Role == "" {
		return "user"
	}
	return id.Role
}

// Options configures the fake. Every field may be changed later through
// the setters (the Palemo httptest URL is often only known after the fake
// exists).
type Options struct {
	ClientID     string // default "pct-test-client"
	ClientSecret string // default random
	// RedirectURI is the registered callback. The token endpoint requires
	// it exactly (the authorize endpoint, like Ecopa's, does not compare
	// it). "" → any redirect_uri accepted at the token endpoint and the
	// audience is derived from the one used at authorize.
	RedirectURI string
	// Audience of ID/logout tokens. "" → origin of RedirectURI (Ecopa
	// quirk: aud = origin, not client_id).
	Audience string
	Issuer   string // default "ecopa" (not a URL)
	AppSlug  string // default "palemo"
	// RegistrationCode is the Integration Code expected in
	// X-Ecopa-Registration-Token ("" → any non-empty value).
	RegistrationCode string
	APIToken         string // company API bearer token for /api/apps/…
	// AdvertisePKCE adds code_challenge_methods_supported ["S256"] (Ecopa
	// does not; Keycloak does).
	AdvertisePKCE bool
	// Now is the token clock (time.Now when nil).
	Now func() time.Time
}

// Server is the fake Ecopa. All methods are safe for concurrent use.
type Server struct {
	*httptest.Server

	closing chan struct{}
	once    sync.Once

	mu      sync.Mutex
	o       Options
	keys    []*signingKey // published keys; keys[0] signs
	foreign *signingKey   // never published
	ident   Identity

	jwksFailing   bool
	discoveryEdit func(map[string]any)
	authorizeDeny bool

	codes           map[string]*authCode
	lastAuthorize   url.Values
	nextIDToken     func(id Identity, aud string) string
	accessTokens    map[string]Identity
	regMode         RegistrationMode
	regDelay        time.Duration
	regRequests     []RegistrationRequest
	nextRegID       int64
	accesses        []Access
	accessErrorPage int
	accessErrorCode int
	accessBadMeta   bool

	counts struct {
		discovery, jwks, authorize, token, registration, accesses, userAccesses, userinfo int
	}
}

type authCode struct {
	id          Identity
	redirectURI string
	clientID    string
	challenge   string
	method      string
	expires     time.Time
}

// New starts the fake and closes it with t.Cleanup.
func New(t testing.TB, o Options) *Server {
	t.Helper()
	if o.ClientID == "" {
		o.ClientID = "pct-test-client"
	}
	if o.ClientSecret == "" {
		o.ClientSecret = randomHex(24)
	}
	if o.Issuer == "" {
		o.Issuer = "ecopa"
	}
	if o.AppSlug == "" {
		o.AppSlug = "palemo"
	}
	if o.Now == nil {
		o.Now = time.Now
	}
	k, err := newSigningKey("ecopa")
	if err != nil {
		t.Fatal(err)
	}
	s := &Server{
		closing:      make(chan struct{}),
		o:            o,
		keys:         []*signingKey{k},
		codes:        map[string]*authCode{},
		accessTokens: map[string]Identity{},
		nextRegID:    1234567890123,
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /.well-known/openid-configuration", s.handleDiscovery)
	mux.HandleFunc("GET /oauth/jwks.json", s.handleJWKS)
	mux.HandleFunc("GET /oauth/authenticate", s.handleAuthorize)
	mux.HandleFunc("POST /oauth/token", s.handleToken)
	mux.HandleFunc("GET /oauth/userinfo", s.handleUserinfo)
	mux.HandleFunc("GET /oauth/logout", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<p>Signed out of fake Ecopa.</p>"))
	})
	mux.HandleFunc("POST /api/app-registration-requests", s.handleRegistration)
	mux.HandleFunc("GET /api/apps/{slug}/accesses", s.handleAppAccesses)
	mux.HandleFunc("GET /api/users/{id}/app-accesses", s.handleUserAccesses)
	s.Server = httptest.NewServer(mux)
	t.Cleanup(s.Close)
	return s
}

// Close releases hanging requests (timeout mode) and stops the server.
func (s *Server) Close() {
	s.once.Do(func() {
		close(s.closing)
		s.Server.Close()
	})
}

// EcopaURL is the origin to store as ecopa_url.
func (s *Server) EcopaURL() string { return s.URL }

// Options returns the current configuration (ClientSecret included: test
// code passes it to the RP config).
func (s *Server) Options() Options {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.o
}

// SetClient sets the registered client (approval callback values).
func (s *Server) SetClient(clientID, clientSecret, redirectURI string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.o.ClientID, s.o.ClientSecret, s.o.RedirectURI = clientID, clientSecret, redirectURI
}

// SetAudience overrides the token audience ("" → origin of RedirectURI).
func (s *Server) SetAudience(aud string) { s.mu.Lock(); s.o.Audience = aud; s.mu.Unlock() }

// SetIdentity selects the user the next /oauth/authenticate admits.
func (s *Server) SetIdentity(id Identity) { s.mu.Lock(); s.ident = id; s.mu.Unlock() }

// SetAPIToken sets the company API token.
func (s *Server) SetAPIToken(tok string) { s.mu.Lock(); s.o.APIToken = tok; s.mu.Unlock() }

// SetAdvertisePKCE toggles code_challenge_methods_supported in discovery.
func (s *Server) SetAdvertisePKCE(on bool) { s.mu.Lock(); s.o.AdvertisePKCE = on; s.mu.Unlock() }

// EditDiscovery mutates every later discovery document (e.g. point
// token_endpoint at another origin). nil removes the edit.
func (s *Server) EditDiscovery(f func(doc map[string]any)) {
	s.mu.Lock()
	s.discoveryEdit = f
	s.mu.Unlock()
}

// SetJWKSFailing makes /oauth/jwks.json answer 503.
func (s *Server) SetJWKSFailing(on bool) { s.mu.Lock(); s.jwksFailing = on; s.mu.Unlock() }

// SetAuthorizeDenied makes /oauth/authenticate answer an Ecopa-hosted 403
// page (inactive app / no App Access) instead of redirecting.
func (s *Server) SetAuthorizeDenied(on bool) { s.mu.Lock(); s.authorizeDeny = on; s.mu.Unlock() }

// Counters.

// DiscoveryFetches counts GET /.well-known/openid-configuration.
func (s *Server) DiscoveryFetches() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.discovery }

// JWKSFetches counts GET /oauth/jwks.json (bounded-refresh tests).
func (s *Server) JWKSFetches() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.jwks }

// AuthorizeCalls counts GET /oauth/authenticate.
func (s *Server) AuthorizeCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.authorize }

// TokenCalls counts POST /oauth/token (state tests: must stay 0).
func (s *Server) TokenCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.token }

// RegistrationCalls counts POST /api/app-registration-requests.
func (s *Server) RegistrationCalls() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.counts.registration
}

// AccessesCalls counts GET /api/apps/{slug}/accesses.
func (s *Server) AccessesCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.accesses }

// UserAccessesCalls counts GET /api/users/{id}/app-accesses.
func (s *Server) UserAccessesCalls() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.counts.userAccesses
}

// ---- discovery and JWKS ----

func (s *Server) handleDiscovery(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	s.counts.discovery++
	base := s.URL
	doc := map[string]any{
		"issuer":                                s.o.Issuer,
		"authorization_endpoint":                base + "/oauth/authenticate",
		"token_endpoint":                        base + "/oauth/token",
		"userinfo_endpoint":                     base + "/oauth/userinfo",
		"jwks_uri":                              base + "/oauth/jwks.json",
		"end_session_endpoint":                  base + "/oauth/logout",
		"response_types_supported":              []string{"code"},
		"grant_types_supported":                 []string{"authorization_code"},
		"subject_types_supported":               []string{"public"},
		"id_token_signing_alg_values_supported": []string{"RS256"},
		"token_endpoint_auth_methods_supported": []string{"client_secret_post"},
		"scopes_supported":                      []string{"openid", "profile", "email"},
		"claims_supported": []string{"iss", "aud", "iat", "nbf", "exp", "sub", "jti", "name", "email",
			"email_verified", "picture", "role", "status", "division", "divisions", "organization"},
		"backchannel_logout_supported":         true,
		"backchannel_logout_session_supported": false,
		"service_documentation":                base + "/docs",
	}
	if s.o.AdvertisePKCE {
		doc["code_challenge_methods_supported"] = []string{"S256"}
	}
	if s.discoveryEdit != nil {
		s.discoveryEdit(doc)
	}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, doc)
}

func (s *Server) handleJWKS(w http.ResponseWriter, _ *http.Request) {
	s.mu.Lock()
	s.counts.jwks++
	if s.jwksFailing {
		s.mu.Unlock()
		writeJSON(w, http.StatusServiceUnavailable, map[string]string{"message": "Service Unavailable"})
		return
	}
	keys := make([]map[string]string, 0, len(s.keys))
	for _, k := range s.keys {
		keys = append(keys, k.jwk())
	}
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{"keys": keys})
}

// CurrentKID is the kid that signs new tokens.
func (s *Server) CurrentKID() string { s.mu.Lock(); defer s.mu.Unlock(); return s.keys[0].kid }

// PublishedKIDs lists the kids in the JWKS (signing key first).
func (s *Server) PublishedKIDs() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]string, len(s.keys))
	for i, k := range s.keys {
		out[i] = k.kid
	}
	return out
}

// RotateKey generates a new signing key and publishes it first. With
// keepOld the previous keys stay in the JWKS (overlap window); without it
// only the new key is published (tokens signed before become unverifiable).
func (s *Server) RotateKey(keepOld bool) (string, error) {
	k, err := newSigningKey("ecopa")
	if err != nil {
		return "", err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if keepOld {
		s.keys = append([]*signingKey{k}, s.keys...)
	} else {
		s.keys = []*signingKey{k}
	}
	return k.kid, nil
}

// RetireKey removes a kid from the JWKS (the signing key cannot be retired).
func (s *Server) RetireKey(kid string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := s.keys[:0:0]
	for i, k := range s.keys {
		if i == 0 || k.kid != kid {
			out = append(out, k)
		}
	}
	s.keys = out
}

// ---- authorization and token ----

func (s *Server) handleAuthorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	s.mu.Lock()
	s.counts.authorize++
	s.lastAuthorize = q
	deny := s.authorizeDeny
	clientID := s.o.ClientID
	ident := s.ident
	s.mu.Unlock()

	if deny {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusForbidden)
		_, _ = w.Write([]byte("<h1>403</h1><p>You do not have access to this application.</p>"))
		return
	}
	redirect := q.Get("redirect_uri")
	ru, err := url.Parse(redirect)
	if redirect == "" || err != nil || ru.Scheme == "" || ru.Host == "" {
		http.Error(w, "redirect_uri must be a URL", http.StatusBadRequest)
		return
	}
	fail := func(desc string) {
		v := ru.Query()
		v.Set("error", "Invalid Request")
		v.Set("error_description", desc)
		ru.RawQuery = v.Encode()
		// Reproduces Ecopa: errors go back to the (unchecked) redirect_uri.
		http.Redirect(w, r, ru.String(), http.StatusFound) //nolint:gosec // test fake imitating Ecopa's authorize quirk
	}
	switch {
	case q.Get("response_type") != "code":
		fail("The response type field is invalid.")
		return
	case q.Get("client_id") != clientID:
		fail("Client not found.")
		return
	case len(q.Get("state")) < 8:
		fail("The state field is required.")
		return
	}
	// Quirk reproduced: redirect_uri is not compared with the registered
	// value here (only at the token endpoint).
	code := s.issueCode(ident, redirect, q.Get("client_id"), q.Get("code_challenge"), q.Get("code_challenge_method"))
	v := ru.Query()
	v.Set("code", code)
	v.Set("state", q.Get("state"))
	ru.RawQuery = v.Encode()
	http.Redirect(w, r, ru.String(), http.StatusFound) //nolint:gosec // test fake imitating Ecopa's authorize quirk
}

func (s *Server) issueCode(id Identity, redirectURI, clientID, challenge, method string) string {
	code := randomHex(20)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.codes[code] = &authCode{id: id, redirectURI: redirectURI, clientID: clientID,
		challenge: challenge, method: method, expires: s.o.Now().Add(5 * time.Minute)}
	return code
}

// IssueCode creates an authorization code for id without a browser round
// trip (single use, 5 minutes, like Ecopa).
func (s *Server) IssueCode(id Identity, redirectURI string) string {
	return s.issueCode(id, redirectURI, s.Options().ClientID, "", "")
}

// LastAuthorize returns the query of the last /oauth/authenticate request
// (assert no nonce, PKCE presence, exact redirect_uri, …).
func (s *Server) LastAuthorize() url.Values {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := url.Values{}
	for k, v := range s.lastAuthorize {
		out[k] = append([]string(nil), v...)
	}
	return out
}

// Authorize follows the RP's authorization URL as a browser would (one hop,
// no redirects followed) and returns the Location the fake answers with:
// normally the RP callback with code and state.
func (s *Server) Authorize(authURL string) (string, error) {
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, err := http.NewRequestWithContext(context.Background(), http.MethodGet, authURL, nil)
	if err != nil {
		return "", err
	}
	resp, err := c.Do(req)
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusFound {
		return "", &StatusError{Code: resp.StatusCode}
	}
	return resp.Header.Get("Location"), nil
}

// StatusError is a non-redirect answer from Authorize.
type StatusError struct{ Code int }

func (e *StatusError) Error() string {
	return "ecopatest: authorize answered " + http.StatusText(e.Code)
}

// OverrideNextIDToken makes the next successful token exchange return the
// token produced by f instead of a valid ID token (malicious-token tests
// through the real callback). aud is the audience the fake would use.
func (s *Server) OverrideNextIDToken(f func(id Identity, aud string) string) {
	s.mu.Lock()
	s.nextIDToken = f
	s.mu.Unlock()
}

func (s *Server) handleToken(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.counts.token++
	s.mu.Unlock()
	if _, _, ok := r.BasicAuth(); ok {
		// Only client_secret_post is supported.
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid_client", "error_description": "Client authentication failed."})
		return
	}
	if err := r.ParseForm(); err != nil {
		writeJSON(w, http.StatusBadRequest, invalidCode())
		return
	}
	f := r.PostForm
	s.mu.Lock()
	o := s.o
	ac := s.codes[f.Get("code")]
	delete(s.codes, f.Get("code")) // single use, even when the rest fails
	override := s.nextIDToken
	s.mu.Unlock()

	if f.Get("grant_type") != "authorization_code" {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "unsupported_grant_type"})
		return
	}
	if f.Get("client_id") != o.ClientID ||
		subtle.ConstantTimeCompare([]byte(f.Get("client_secret")), []byte(o.ClientSecret)) != 1 {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid_client", "error_description": "Client authentication failed."})
		return
	}
	if ac == nil || o.Now().After(ac.expires) || ac.clientID != o.ClientID || ac.redirectURI != f.Get("redirect_uri") ||
		(o.RedirectURI != "" && f.Get("redirect_uri") != o.RedirectURI) {
		writeJSON(w, http.StatusBadRequest, invalidCode())
		return
	}
	if ac.challenge != "" {
		sum := sha256.Sum256([]byte(f.Get("code_verifier")))
		if ac.method != "S256" || base64.RawURLEncoding.EncodeToString(sum[:]) != ac.challenge {
			writeJSON(w, http.StatusBadRequest, invalidCode())
			return
		}
	}
	aud := o.Audience
	if aud == "" {
		aud = Origin(ac.redirectURI)
	}
	var idToken string
	if override != nil {
		s.mu.Lock()
		s.nextIDToken = nil
		s.mu.Unlock()
		idToken = override(ac.id, aud)
	} else {
		c := s.IDTokenClaims(ac.id)
		c["aud"] = aud
		idToken = s.Sign(c)
	}
	access := randomHex(32)
	s.mu.Lock()
	s.accessTokens[access] = ac.id
	s.mu.Unlock()
	writeJSON(w, http.StatusOK, map[string]any{
		"id_token":     idToken,
		"access_token": access,
		"token_type":   "Bearer",
		"expires_in":   3600,
	})
}

func invalidCode() map[string]string {
	return map[string]string{"error": "Invalid Request", "error_description": "Invalid code data."}
}

func (s *Server) handleUserinfo(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.counts.userinfo++
	tok := bearer(r)
	id, ok := s.accessTokens[tok]
	s.mu.Unlock()
	if !ok {
		writeJSON(w, http.StatusUnauthorized, map[string]string{"message": "Unauthenticated."})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"sub": id.Sub, "name": id.Name, "email": id.Email, "email_verified": true, "picture": nil,
		"role": id.role(), "app_role": id.appRole(), "app_scopes": []string{}, "status": true,
		"divisions": []string{}, "organization": id.Organization, "platform_admin": id.PlatformAdmin,
	})
}

// ---- helpers ----

// Origin returns scheme://host[:port] of u ("" when unparsable).
func Origin(u string) string {
	p, err := url.Parse(u)
	if err != nil || p.Scheme == "" || p.Host == "" {
		return ""
	}
	return p.Scheme + "://" + p.Host
}

func bearer(r *http.Request) string {
	h := r.Header.Get("Authorization")
	const p = "Bearer "
	if len(h) > len(p) && h[:len(p)] == p {
		return h[len(p):]
	}
	return ""
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
