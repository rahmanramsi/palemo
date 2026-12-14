// Package cookies is the single source of the names and attributes of every
// browser cookie the API writes or reads: the session, the OIDC login
// binding and the Ecopa onboarding cookie.
//
// The zero Policy is the secure mode used in every environment except local
// development over plain http: "__Host-" names with Secure, HttpOnly,
// SameSite=Lax, Path=/ and no Domain. LocalInsecure (see config
// Config.LocalInsecureCookies, which only turns it on with
// APP_ENV=development and an http PALEMO_PUBLIC_ORIGIN) drops the "__Host-"
// prefix and the Secure attribute, because Safari/WebKit refuses to store
// Secure (and therefore __Host-) cookies on http://localhost even though the
// page is a secure context. HttpOnly, SameSite=Lax, Path=/ and the absence of
// Domain are kept in both modes.
package cookies

import "net/http"

// Kind identifies a cookie.
type Kind int

const (
	// Session is the server-side session token (auth).
	Session Kind = iota + 1
	// OIDCBinding binds an OIDC login state to the browser that started it.
	OIDCBinding
	// Onboarding carries the Ecopa case-2 pending onboarding token.
	Onboarding
)

// Secure (production) cookie names.
const (
	SessionName     = "__Host-palemo_session"
	OIDCBindingName = "__Host-palemo_oidc"
	OnboardingName  = "__Host-palemo_onboarding"
)

// Local insecure development cookie names (no __Host- prefix, no Secure).
const (
	DevSessionName     = "palemo_session_dev"
	DevOIDCBindingName = "palemo_oidc_dev"
	DevOnboardingName  = "palemo_onboarding_dev"
)

// Policy decides cookie names and attributes. The zero value is secure.
type Policy struct {
	localInsecure bool
}

// New returns the policy. localInsecure must come from
// config.Config.LocalInsecureCookies (development + http origin only).
func New(localInsecure bool) Policy { return Policy{localInsecure: localInsecure} }

// LocalInsecure reports whether the local http development mode is active.
func (p Policy) LocalInsecure() bool { return p.localInsecure }

// Name returns the cookie name of k ("" for an unknown kind).
func (p Policy) Name(k Kind) string {
	switch k {
	case Session:
		if p.localInsecure {
			return DevSessionName
		}
		return SessionName
	case OIDCBinding:
		if p.localInsecure {
			return DevOIDCBindingName
		}
		return OIDCBindingName
	case Onboarding:
		if p.localInsecure {
			return DevOnboardingName
		}
		return OnboardingName
	}
	return ""
}

// Cookie returns the cookie k with value and Max-Age (-1 deletes).
func (p Policy) Cookie(k Kind, value string, maxAge int) *http.Cookie {
	// Secure is false only in the local insecure mode (development + http
	// origin, decided by config); HttpOnly and SameSite=Lax always hold.
	return &http.Cookie{ //nolint:gosec // G124: see above
		Name: p.Name(k), Value: value, Path: "/",
		Secure: !p.localInsecure, HttpOnly: true, SameSite: http.SameSiteLaxMode,
		MaxAge: maxAge,
	}
}

// Set returns the Set-Cookie header value for k.
func (p Policy) Set(k Kind, value string, maxAge int) string {
	return p.Cookie(k, value, maxAge).String()
}

// Clear returns the Set-Cookie header value that deletes k.
func (p Policy) Clear(k Kind) string { return p.Set(k, "", -1) }

// Read returns the value of cookie k on r ("" and false when absent).
func (p Policy) Read(r *http.Request, k Kind) (string, bool) {
	if r == nil {
		return "", false
	}
	c, err := r.Cookie(p.Name(k))
	if err != nil {
		return "", false
	}
	return c.Value, true
}
