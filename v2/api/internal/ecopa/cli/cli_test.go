package cli

import (
	"bytes"
	"context"
	"encoding/base64"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/registration"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

const testCode = "8F4A2C1D7E9B0A1B2C3D4E5F60718293"

func keyring(t *testing.T, spec string) *secretbox.Keyring {
	t.Helper()
	kr, err := secretbox.ParseKeyring(spec)
	if err != nil {
		t.Fatal(err)
	}
	return kr
}

func k(b byte) string { return base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{b}, 32)) }

type harness struct {
	d              *testdb.DB
	cfg            *config.Config
	stdout, stderr bytes.Buffer
}

func newHarness(t *testing.T) *harness {
	return &harness{d: testdb.New(t), cfg: &config.Config{
		Env: config.EnvDevelopment, PublicOrigin: "http://palemo.test", EcopaAllowInsecureHTTP: true,
		SecretKeys: keyring(t, "k1:"+k(1)),
	}}
}

func (h *harness) run(t *testing.T, stdin string, args ...string) int {
	t.Helper()
	a := &App{IO: IO{Stdin: strings.NewReader(stdin), Stdout: &h.stdout, Stderr: &h.stderr},
		Cfg: h.cfg, Pool: h.d.Owner, Store: ecopaconfig.NewStore(h.d.Owner, h.cfg.SecretKeys),
		Register: &registration.Client{HTTP: registration.NewHTTPClient(300 * time.Millisecond)}}
	return a.Run(context.Background(), args)
}

func (h *harness) raw(t *testing.T, name string) string { //nolint:contextcheck // test helper
	t.Helper()
	var v *string
	err := h.d.Owner.QueryRow(context.Background(), `SELECT value FROM ecopa_config_integration WHERE name = $1`, name).Scan(&v)
	if err != nil || v == nil {
		return ""
	}
	return *v
}

// msgCode reads the stored registration message code (000028).
func (h *harness) msgCode(t *testing.T) string { //nolint:contextcheck // test helper
	t.Helper()
	var v *string
	err := h.d.Owner.QueryRow(context.Background(), `SELECT registration_message_code FROM ecopa_integration_state`).Scan(&v)
	if err != nil || v == nil {
		return ""
	}
	return *v
}

func (h *harness) noLeak(t *testing.T, secrets ...string) {
	t.Helper()
	out := h.stdout.String() + h.stderr.String()
	for _, s := range secrets {
		if s != "" && strings.Contains(out, s) {
			t.Fatalf("CLI output leaks a secret")
		}
	}
}

// §17 #23: secrets are stored encrypted BEFORE the request; exactly one
// request; the code never appears in output.
func TestRegisterStoresSecretsBeforeRequest(t *testing.T) {
	h := newHarness(t)
	var hits atomic.Int32
	var webhookSecret string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		b, _ := io.ReadAll(r.Body)
		webhookSecret = strings.Split(strings.Split(string(b), `"webhook_secret":"`)[1], `"`)[0]
		ki, rv := h.raw(t, "key_integration"), h.raw(t, "registration_verification_secret") //nolint:contextcheck // test helper
		if !secretbox.IsSealed(ki) || !secretbox.IsSealed(rv) || strings.Contains(rv, testCode) || strings.Contains(ki, webhookSecret) {
			t.Error("secrets not stored encrypted before the request")
		}
		w.WriteHeader(http.StatusAccepted)
		_, _ = io.WriteString(w, `{"data":{"id":42,"status":"pending"}}`)
	}))
	defer srv.Close()

	if code := h.run(t, testCode+"\n", "register", "--ecopa-url", srv.URL, "--slug", "palemo"); code != 0 {
		t.Fatalf("exit %d: %s", code, h.stderr.String())
	}
	if hits.Load() != 1 {
		t.Fatalf("%d requests", hits.Load())
	}
	if h.raw(t, "registration_status") != "pending" || h.raw(t, "registration_request_id") != "42" ||
		h.raw(t, "integration_status") != "off" || h.raw(t, "webhook_url") != "http://palemo.test/webhooks/ecopa" {
		t.Fatal("pending state not stored")
	}
	st := ecopaconfig.NewStore(h.d.Owner, h.cfg.SecretKeys)
	sec, ok, err := st.Secret(context.Background(), nil, ecopaconfig.KeyRegistrationVerification)
	if err != nil || !ok || string(sec.Bytes()) != testCode {
		t.Fatal("verification secret not recoverable")
	}
	// A second register without --force-new is refused (pending request).
	if code := h.run(t, testCode+"\n", "register", "--ecopa-url", srv.URL, "--slug", "palemo"); code != 1 || hits.Load() != 1 {
		t.Fatalf("second register: exit %d, hits %d", code, hits.Load())
	}
	if code := h.run(t, "", "status"); code != 0 || !strings.Contains(h.stdout.String(), "has_client_secret") {
		t.Fatal("status failed")
	}
	h.noLeak(t, testCode, webhookSecret)
	var n int
	_ = h.d.Owner.QueryRow(context.Background(),
		`SELECT count(*) FROM platform_audit_events WHERE actor_type = 'cli' AND action IN ('ecopa.registration_prepared','ecopa.registration_submitted')
		 AND (before::text LIKE '%'||$1||'%' OR after::text LIKE '%'||$1||'%') IS NOT TRUE`, testCode).Scan(&n)
	if n != 2 {
		t.Fatalf("platform audit events = %d", n)
	}
}

// §17 #24: error responses keep the right state; output has no secrets.
// Timeout: state (secrets) kept and a new register needs --force-new.
func TestRegisterErrors(t *testing.T) {
	for _, tc := range []struct {
		status   int
		keepCode bool
	}{{401, false}, {409, false}, {422, false}, {429, false}, {503, false}, {0, true}} {
		h := newHarness(t)
		var hits atomic.Int32
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			hits.Add(1)
			if tc.status == 0 {
				time.Sleep(time.Second) // client timeout 300 ms
				return
			}
			w.WriteHeader(tc.status)
			_, _ = io.WriteString(w, `{"message":"x","errors":{"slug":["`+testCode+`"]}}`)
		}))
		code := h.run(t, testCode+"\n", "register", "--ecopa-url", srv.URL, "--slug", "palemo")
		srv.Close()
		if code != 1 || hits.Load() != 1 {
			t.Fatalf("%d: exit %d hits %d", tc.status, code, hits.Load())
		}
		if got := h.raw(t, "registration_verification_secret") != ""; got != tc.keepCode {
			t.Fatalf("%d: verification secret kept=%v", tc.status, got)
		}
		if h.raw(t, "registration_status") != "" || h.raw(t, "integration_status") != "off" || h.raw(t, "registration_message") == "" ||
			h.msgCode(t) != ecopaconfig.MsgRegistrationFailed {
			t.Fatalf("%d: wrong state (code %q)", tc.status, h.msgCode(t))
		}
		if !secretbox.IsSealed(h.raw(t, "key_integration")) {
			t.Fatalf("%d: key_integration not kept encrypted", tc.status)
		}
		h.noLeak(t, testCode)
		if strings.Contains(h.raw(t, "registration_message"), testCode) {
			t.Fatal("message leaks the code")
		}
		if tc.status == 0 {
			if code := h.run(t, testCode+"\n", "register", "--ecopa-url", "http://127.0.0.1:1", "--slug", "palemo"); code != 1 ||
				!strings.Contains(h.stderr.String(), "--force-new") {
				t.Fatal("register after an unknown outcome must require --force-new")
			}
		}
	}
}

func TestLinkTenantOnce(t *testing.T) {
	h := newHarness(t)
	a, b := h.d.SeedTenant(t, "A"), h.d.SeedTenant(t, "B")
	if code := h.run(t, "", "link-tenant", "--tenant-id", a.String(), "--organization-id", "org-1"); code != 0 {
		t.Fatalf("link: %s", h.stderr.String())
	}
	if code := h.run(t, "", "link-tenant", "--tenant-id", a.String(), "--organization-id", "org-2"); code != 1 {
		t.Fatal("relink accepted")
	}
	if code := h.run(t, "", "link-tenant", "--tenant-id", b.String(), "--organization-id", "org-1"); code != 1 {
		t.Fatal("organization linked twice")
	}
	if code := h.run(t, "", "link-tenant", "--tenant-id", uuid.NewV7().String(), "--organization-id", "org-3"); code != 1 {
		t.Fatal("unknown tenant linked")
	}
}

func TestDevConfigureStatusAndRotate(t *testing.T) {
	h := newHarness(t)
	if code := h.run(t, "", "set-status", "on"); code != 1 {
		t.Fatal("set-status on without registration accepted")
	}
	if code := h.run(t, "dev-client-secret-value\n", "dev-configure", "--ecopa-url", "http://127.0.0.1:8180", "--client-id", "palemo-dev"); code != 0 {
		t.Fatalf("dev-configure: %s", h.stderr.String())
	}
	if h.raw(t, "integration_status") != "on" || h.raw(t, "redirect_uri") != "http://palemo.test/auth/ecopa/callback" ||
		!secretbox.IsSealed(h.raw(t, "client_secret")) || !secretbox.IsSealed(h.raw(t, "client_id")) ||
		h.msgCode(t) != ecopaconfig.MsgConfiguredManuallyDev {
		t.Fatal("dev-configure state")
	}
	if code := h.run(t, "", "set-status", "off"); code != 0 || h.raw(t, "integration_status") != "off" {
		t.Fatal("set-status off")
	}
	// Rotation: new primary k2; afterwards k1 can be dropped.
	h.cfg.SecretKeys = keyring(t, "k2:"+k(2)+",k1:"+k(1))
	if code := h.run(t, "", "rotate-secrets"); code != 0 {
		t.Fatalf("rotate: %s", h.stderr.String())
	}
	if id, _ := secretbox.KeyID(h.raw(t, "client_secret")); id != "k2" {
		t.Fatalf("client_secret key id %q", id)
	}
	only2 := ecopaconfig.NewStore(h.d.Owner, keyring(t, "k2:"+k(2)))
	if err := only2.CheckKeys(context.Background()); err != nil {
		t.Fatal(err)
	}
	if err := ecopaconfig.NewStore(h.d.Owner, keyring(t, "k1:"+k(1))).CheckKeys(context.Background()); err == nil {
		t.Fatal("CheckKeys accepted values sealed with an unconfigured key")
	}
	h.noLeak(t, "dev-client-secret-value")
	// dev-configure is refused outside development.
	h.cfg.Env = config.EnvProduction
	if code := h.run(t, "x\n", "dev-configure", "--ecopa-url", "https://e.example", "--client-id", "c"); code != 1 {
		t.Fatal("dev-configure accepted in production")
	}
}
