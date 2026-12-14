package cookies_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
)

var kinds = []cookies.Kind{cookies.Session, cookies.OIDCBinding, cookies.Onboarding}

func env(m map[string]string) func(string) string {
	base := map[string]string{"DATABASE_URL": "postgres://app@db:5432/palemo"}
	for k, v := range m {
		base[k] = v
	}
	return func(k string) string { return base[k] }
}

// policyFor loads the configuration and builds the policy exactly as main does.
func policyFor(t *testing.T, vars map[string]string) cookies.Policy {
	t.Helper()
	cfg, err := config.Load(env(vars))
	if err != nil {
		t.Fatalf("config.Load: %v", err)
	}
	return cookies.New(cfg.LocalInsecureCookies)
}

func parse(t *testing.T, setCookie string) *http.Cookie {
	t.Helper()
	c, err := http.ParseSetCookie(setCookie)
	if err != nil {
		t.Fatalf("ParseSetCookie(%q): %v", setCookie, err)
	}
	return c
}

// checkCommon: attributes that hold in every mode.
func checkCommon(t *testing.T, raw string) {
	t.Helper()
	c := parse(t, raw)
	if !c.HttpOnly || c.SameSite != http.SameSiteLaxMode || c.Path != "/" || c.Domain != "" ||
		strings.Contains(strings.ToLower(raw), "domain=") {
		t.Errorf("%q: want HttpOnly, SameSite=Lax, Path=/ and no Domain", raw)
	}
}

// TestSecurePolicyOutsideLocalHTTP: production, test, and development over
// https (or without a public origin) keep __Host- names and Secure.
func TestSecurePolicyOutsideLocalHTTP(t *testing.T) {
	t.Parallel()
	want := map[cookies.Kind]string{
		cookies.Session: "__Host-palemo_session", cookies.OIDCBinding: "__Host-palemo_oidc",
		cookies.Onboarding: "__Host-palemo_onboarding",
	}
	cases := map[string]cookies.Policy{
		"zero value":            {},
		"production https":      policyFor(t, map[string]string{"APP_ENV": "production", "PALEMO_PUBLIC_ORIGIN": "https://palemo.example"}),
		"test https":            policyFor(t, map[string]string{"APP_ENV": "test", "PALEMO_PUBLIC_ORIGIN": "https://palemo.example"}),
		"test no origin":        policyFor(t, map[string]string{"APP_ENV": "test"}),
		"development https":     policyFor(t, map[string]string{"APP_ENV": "development", "PALEMO_PUBLIC_ORIGIN": "https://localhost:8443"}),
		"development no origin": policyFor(t, map[string]string{"APP_ENV": "development"}),
	}
	for name, p := range cases {
		if p.LocalInsecure() {
			t.Errorf("%s: local insecure mode must be off", name)
		}
		for _, k := range kinds {
			if got := p.Name(k); got != want[k] || !strings.HasPrefix(got, "__Host-") {
				t.Errorf("%s: Name(%d) = %q, want %q", name, k, got, want[k])
			}
			for _, raw := range []string{p.Set(k, strings.Repeat("A", 43), 60), p.Clear(k)} {
				checkCommon(t, raw)
				if c := parse(t, raw); !c.Secure || c.Name != want[k] {
					t.Errorf("%s: %q must be Secure with name %q", name, raw, want[k])
				}
			}
		}
	}
}

// TestLocalInsecurePolicyDevelopmentHTTP: APP_ENV=development with an http
// public origin drops the __Host- prefix and Secure, nothing else.
func TestLocalInsecurePolicyDevelopmentHTTP(t *testing.T) {
	t.Parallel()
	p := policyFor(t, map[string]string{
		"APP_ENV": "development", "PALEMO_ECOPA_ALLOW_INSECURE_HTTP": "true",
		"PALEMO_PUBLIC_ORIGIN": "http://localhost:8081",
	})
	if !p.LocalInsecure() {
		t.Fatal("development + http origin must enable the local insecure mode")
	}
	want := map[cookies.Kind]string{
		cookies.Session: "palemo_session_dev", cookies.OIDCBinding: "palemo_oidc_dev",
		cookies.Onboarding: "palemo_onboarding_dev",
	}
	for _, k := range kinds {
		if got := p.Name(k); got != want[k] {
			t.Errorf("Name(%d) = %q, want %q", k, got, want[k])
		}
		for _, raw := range []string{p.Set(k, "v", 60), p.Clear(k)} {
			checkCommon(t, raw)
			if c := parse(t, raw); c.Secure || c.Name != want[k] || strings.Contains(raw, "Secure") {
				t.Errorf("%q: want name %q without Secure", raw, want[k])
			}
		}
	}
}

// TestHTTPOriginRejectedOutsideDevelopment: config stays fail-closed, so the
// insecure mode cannot be reached in production or test.
func TestHTTPOriginRejectedOutsideDevelopment(t *testing.T) {
	t.Parallel()
	for _, e := range []string{"production", "test"} {
		for _, allow := range []string{"", "true"} {
			_, err := config.Load(env(map[string]string{
				"APP_ENV": e, "PALEMO_PUBLIC_ORIGIN": "http://localhost:8081",
				"PALEMO_ECOPA_ALLOW_INSECURE_HTTP": allow,
			}))
			if err == nil {
				t.Errorf("APP_ENV=%s allow_insecure=%q: http PALEMO_PUBLIC_ORIGIN must be rejected", e, allow)
			}
		}
	}
	// Development still needs the explicit insecure-http opt-in.
	if _, err := config.Load(env(map[string]string{"APP_ENV": "development", "PALEMO_PUBLIC_ORIGIN": "http://localhost:8081"})); err == nil {
		t.Error("development http origin without PALEMO_ECOPA_ALLOW_INSECURE_HTTP must be rejected")
	}
}

// TestReadUsesPolicyName: each mode reads only its own cookie name, so a
// dev-named cookie is ignored by the secure policy and vice versa.
func TestReadUsesPolicyName(t *testing.T) {
	t.Parallel()
	secure, dev := cookies.Policy{}, cookies.New(true)
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(&http.Cookie{Name: cookies.DevSessionName, Value: "dev"})
	if v, ok := secure.Read(r, cookies.Session); ok {
		t.Errorf("secure policy read the dev cookie: %q", v)
	}
	if v, ok := dev.Read(r, cookies.Session); !ok || v != "dev" {
		t.Errorf("dev policy Read = %q, %v", v, ok)
	}
	r = httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(&http.Cookie{Name: cookies.SessionName, Value: "sec"})
	if _, ok := dev.Read(r, cookies.Session); ok {
		t.Error("dev policy read the __Host- cookie")
	}
	if v, ok := secure.Read(nil, cookies.Session); ok || v != "" {
		t.Error("nil request must read nothing")
	}
}
