package ecopatest

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"
)

type Organization struct {
	ID   string `json:"id"`
	Slug string `json:"slug"`
	Name string `json:"name"`
}

type Identity struct {
	Sub           string
	Organization  *Organization
	Email         string
	Name          string
	PlatformAdmin bool
	AppRole       string
	Role          string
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

type Options struct {
	ClientID         string
	ClientSecret     string
	RedirectURI      string
	Audience         string
	Issuer           string
	AppSlug          string
	RegistrationCode string
	APIToken         string
	AdvertisePKCE    bool
	Now              func() time.Time
}

type Server struct {
	*httptest.Server

	closing chan struct{}
	once    sync.Once

	mu      sync.Mutex
	o       Options
	keys    []*signingKey
	foreign *signingKey
	ident   Identity

	jwksFailing   bool
	discoveryEdit func(map[string]any)
	authorizeDeny bool
	tokenError    TokenError

	codes           map[string]*authCode
	lastAuthorize   url.Values
	nextIDToken     func(id Identity, aud string) string
	accessTokens    map[string]Identity
	regMode         RegistrationMode
	regDelay        time.Duration
	regRequests     []RegistrationRequest
	nextRegID       int64
	registeredSlugs map[string]bool
	accesses        []Access
	accessErrorPage int
	accessErrorCode int
	accessBadMeta   bool
	unrestricted    bool
	unassignedUsers map[string]bool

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

func (s *Server) Close() {
	s.once.Do(func() {
		close(s.closing)
		s.Server.Close()
	})
}

func (s *Server) EcopaURL() string { return s.URL }

func (s *Server) Options() Options {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.o
}

func (s *Server) SetClient(clientID, clientSecret, redirectURI string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.o.ClientID, s.o.ClientSecret, s.o.RedirectURI = clientID, clientSecret, redirectURI
}

func (s *Server) SetAudience(aud string) { s.mu.Lock(); s.o.Audience = aud; s.mu.Unlock() }

func (s *Server) SetIdentity(id Identity) { s.mu.Lock(); s.ident = id; s.mu.Unlock() }

func (s *Server) SetAPIToken(tok string) { s.mu.Lock(); s.o.APIToken = tok; s.mu.Unlock() }

func (s *Server) SetAdvertisePKCE(on bool) { s.mu.Lock(); s.o.AdvertisePKCE = on; s.mu.Unlock() }

func (s *Server) EditDiscovery(f func(doc map[string]any)) {
	s.mu.Lock()
	s.discoveryEdit = f
	s.mu.Unlock()
}

func (s *Server) SetJWKSFailing(on bool) { s.mu.Lock(); s.jwksFailing = on; s.mu.Unlock() }

func (s *Server) SetAuthorizeDenied(on bool) { s.mu.Lock(); s.authorizeDeny = on; s.mu.Unlock() }

func (s *Server) DiscoveryFetches() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.discovery }

func (s *Server) JWKSFetches() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.jwks }

func (s *Server) AuthorizeCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.authorize }

func (s *Server) TokenCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.token }

func (s *Server) RegistrationCalls() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.counts.registration
}

func (s *Server) AccessesCalls() int { s.mu.Lock(); defer s.mu.Unlock(); return s.counts.accesses }

func (s *Server) UserAccessesCalls() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.counts.userAccesses
}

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
	w.Header().Set("Cache-Control", "no-cache, private")
	writeJSON(w, http.StatusOK, map[string]any{"keys": keys})
}

func (s *Server) CurrentKID() string { s.mu.Lock(); defer s.mu.Unlock(); return s.keys[0].kid }

func (s *Server) PublishedKIDs() []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]string, len(s.keys))
	for i, k := range s.keys {
		out[i] = k.kid
	}
	return out
}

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

func (s *Server) handleAuthorize(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	s.mu.Lock()
	s.counts.authorize++
	s.lastAuthorize = q
	deny := s.authorizeDeny
	clientID, registered := s.o.ClientID, s.o.RedirectURI
	ident := s.ident
	s.mu.Unlock()

	redirect := q.Get("redirect_uri")
	ru, err := url.Parse(redirect)
	validRedirect := redirect != "" && err == nil && ru.Scheme != "" && ru.Host != ""
	knownClient := q.Get("client_id") == clientID
	trustedRedirect := validRedirect && knownClient && (registered == "" || redirect == registered)
	var invalid string
	switch {
	case !validRedirect:
		invalid = "The redirect uri field must be a valid URL."
	case q.Get("response_type") != "code":
		invalid = "The selected response type is invalid."
	case q.Get("client_id") == "":
		invalid = "The client id field is required."
	case len(q.Get("state")) < 8:
		invalid = "The state field must be at least 8 characters."
	case !knownClient:
		invalid = "Client data is not registered in portal"
	case !trustedRedirect:
		invalid = "The redirect_uri does not match the registered redirect URI."
	}
	if invalid != "" {
		if !trustedRedirect {
			writeHTML(w, http.StatusBadRequest, "<h1>400</h1><p>The sign-in request is invalid.</p>")
			return
		}
		v := ru.Query()
		v.Set("error", "Invalid Request")
		v.Set("error_description", invalid)
		ru.RawQuery = v.Encode()
		http.Redirect(w, r, ru.String(), http.StatusFound) //nolint:gosec
		return
	}
	if deny {
		writeHTML(w, http.StatusForbidden, "<h1>403</h1><p>You do not have access to this application.</p>")
		return
	}
	code := s.issueCode(ident, redirect, q.Get("client_id"), q.Get("code_challenge"), q.Get("code_challenge_method"))
	v := ru.Query()
	v.Set("code", code)
	v.Set("state", q.Get("state"))
	ru.RawQuery = v.Encode()
	http.Redirect(w, r, ru.String(), http.StatusFound) //nolint:gosec
}

func writeHTML(w http.ResponseWriter, status int, body string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = io.WriteString(w, body)
}

func (s *Server) issueCode(id Identity, redirectURI, clientID, challenge, method string) string {
	code := randomHex(20)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.codes[code] = &authCode{id: id, redirectURI: redirectURI, clientID: clientID,
		challenge: challenge, method: method, expires: s.o.Now().Add(5 * time.Minute)}
	return code
}

func (s *Server) IssueCode(id Identity, redirectURI string) string {
	return s.issueCode(id, redirectURI, s.Options().ClientID, "", "")
}

func (s *Server) LastAuthorize() url.Values {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := url.Values{}
	for k, v := range s.lastAuthorize {
		out[k] = append([]string(nil), v...)
	}
	return out
}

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

type StatusError struct{ Code int }

func (e *StatusError) Error() string {
	return "ecopatest: authorize answered " + http.StatusText(e.Code)
}

func (s *Server) OverrideNextIDToken(f func(id Identity, aud string) string) {
	s.mu.Lock()
	s.nextIDToken = f
	s.mu.Unlock()
}

func (s *Server) handleToken(w http.ResponseWriter, r *http.Request) {
	s.mu.Lock()
	s.counts.token++
	s.mu.Unlock()
	if err := r.ParseForm(); err != nil {
		writeTokenError(w, "Invalid Request", "The given data was invalid.")
		return
	}
	f := r.PostForm
	if f.Get("grant_type") != "authorization_code" || len(f.Get("code")) < 25 || len(f.Get("client_id")) < 8 ||
		len(f.Get("client_secret")) < 8 || Origin(f.Get("redirect_uri")) == "" {
		writeTokenError(w, "Invalid Request", "The given data was invalid.")
		return
	}
	s.mu.Lock()
	o := s.o
	ac := s.codes[f.Get("code")]
	delete(s.codes, f.Get("code"))
	override := s.nextIDToken
	tokenError := s.tokenError
	s.mu.Unlock()

	switch {
	case ac == nil || o.Now().After(ac.expires):
		writeTokenError(w, "Invalid Request", "Invalid code data.")
		return
	case ac.clientID != f.Get("client_id") || ac.redirectURI != f.Get("redirect_uri"):
		writeTokenError(w, "Invalid Request", "code and client data is not match.")
		return
	case f.Get("client_id") != o.ClientID || (o.RedirectURI != "" && f.Get("redirect_uri") != o.RedirectURI) ||
		subtle.ConstantTimeCompare([]byte(f.Get("client_secret")), []byte(o.ClientSecret)) != 1:
		writeTokenError(w, "Invalid Request", "Invalid client data.")
		return
	case tokenError == TokenAppInactive:
		writeTokenError(w, string(tokenError), "Application is inactive.")
		return
	case tokenError == TokenAccessLost:
		writeTokenError(w, string(tokenError), "User no longer has access to this application.")
		return
	}
	if o.AdvertisePKCE && ac.challenge != "" {
		sum := sha256.Sum256([]byte(f.Get("code_verifier")))
		if ac.method != "S256" || base64.RawURLEncoding.EncodeToString(sum[:]) != ac.challenge {
			writeTokenError(w, "Invalid Request", "Invalid code data.")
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

type TokenError string

const (
	TokenOK          TokenError = ""
	TokenAppInactive TokenError = "unauthorized_client"
	TokenAccessLost  TokenError = "invalid_grant"
)

func (s *Server) SetTokenError(e TokenError) { s.mu.Lock(); s.tokenError = e; s.mu.Unlock() }

func writeTokenError(w http.ResponseWriter, code, desc string) {
	writeJSON(w, http.StatusBadRequest, map[string]string{"error": code, "error_description": desc})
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
	e := json.NewEncoder(w)
	e.SetEscapeHTML(false)
	_ = e.Encode(v)
}
