package cookies

import "net/http"

type Kind int

const (
	Session Kind = iota + 1
	OIDCBinding
	Onboarding
)

const (
	SessionName     = "__Host-palemo_session"
	OIDCBindingName = "__Host-palemo_oidc"
	OnboardingName  = "__Host-palemo_onboarding"
)

const (
	DevSessionName     = "palemo_session_dev"
	DevOIDCBindingName = "palemo_oidc_dev"
	DevOnboardingName  = "palemo_onboarding_dev"
)

type Policy struct {
	localInsecure bool
}

func New(localInsecure bool) Policy { return Policy{localInsecure: localInsecure} }

func (p Policy) LocalInsecure() bool { return p.localInsecure }

func (p Policy) secureUnlessLocalHTTPDevelopment() bool { return !p.localInsecure }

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

func (p Policy) Cookie(k Kind, value string, maxAge int) *http.Cookie {
	return &http.Cookie{ //nolint:gosec
		Name: p.Name(k), Value: value, Path: "/",
		Secure: p.secureUnlessLocalHTTPDevelopment(), HttpOnly: true, SameSite: http.SameSiteLaxMode,
		MaxAge: maxAge,
	}
}

func (p Policy) Set(k Kind, value string, maxAge int) string {
	return p.Cookie(k, value, maxAge).String()
}

func (p Policy) Clear(k Kind) string { return p.Set(k, "", -1) }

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
