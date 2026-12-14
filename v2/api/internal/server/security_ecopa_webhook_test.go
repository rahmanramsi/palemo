package server_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/ecopa/cli"
	ecopaconfig "github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/ecopatest"
	"github.com/palemo/palemo/v2/api/internal/ecopa/oidcrp"
	"github.com/palemo/palemo/v2/api/internal/ecopa/registration"
	"github.com/palemo/palemo/v2/api/internal/ecopa/webhook"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// ECOPA §17 core security, end to end: the production composition
// (server.NewHandler + handlers.NewEcopaRoot + the `ecopa register` CLI)
// on a real listener, the fake Ecopa (ecopatest) and Postgres as
// palemo_app. Covers #1–#9 (webhook), #20–#21 (secrets, log hygiene) and
// #23–#24 (registration). Every log line written during the test (server,
// handlers, auth, RP, slog default) and the CLI output is captured and must
// not contain any secret or token value seen during the run.

// ewLogs is a goroutine-safe log sink.
type ewLogs struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *ewLogs) Write(p []byte) (int, error) { l.mu.Lock(); defer l.mu.Unlock(); return l.b.Write(p) }
func (l *ewLogs) String() string              { l.mu.Lock(); defer l.mu.Unlock(); return l.b.String() }

type ewEnv struct {
	t       *testing.T
	f       *fixture
	h       http.Handler
	fake    *ecopatest.Server
	store   *ecopaconfig.Store
	keys    *secretbox.Keyring
	origin  string
	sender  *ecopatest.WebhookSender
	logs    *ewLogs
	cliOut  *ewLogs
	regCode string

	mu      sync.Mutex
	secrets map[string]string // label → value that must never be logged
}

func (e *ewEnv) secret(label, v string) {
	if v == "" {
		e.t.Fatalf("empty secret %s", label)
	}
	e.mu.Lock()
	e.secrets[label+"#"+strconv.Itoa(len(e.secrets))] = v
	e.mu.Unlock()
}

func ewRandHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func newEwEnv(t *testing.T) *ewEnv {
	t.Helper()
	f := newFixture(t)
	logs, cliOut := &ewLogs{}, &ewLogs{}
	logger := slog.New(slog.NewTextHandler(logs, &slog.HandlerOptions{Level: slog.LevelDebug}))
	prev := slog.Default()
	slog.SetDefault(logger)
	t.Cleanup(func() { slog.SetDefault(prev) })
	f.sess = auth.NewService(f.db.App, auth.DefaultConfig, logger)

	k := make([]byte, 32)
	_, _ = rand.Read(k)
	kr, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(k))
	if err != nil {
		t.Fatal(err)
	}
	store := ecopaconfig.NewStore(f.db.App, kr)
	srv := httptest.NewUnstartedServer(nil)
	origin := "http://" + srv.Listener.Addr().String()
	regCode := strings.ToUpper(ewRandHex(16))
	fake := ecopatest.New(t, ecopatest.Options{RegistrationCode: regCode, AppSlug: "palemo"})
	rp := oidcrp.New(oidcrp.Options{Config: store, PublicOrigin: origin, AllowInsecureHTTP: true, PKCE: config.PKCEAuto, Logger: logger})
	d := &handlers.Deps{Pool: f.db.App, Config: &config.Config{Env: config.EnvTest, PublicOrigin: origin}, Sessions: f.sess,
		Idempotency: &idempotency.Service{Pool: f.db.App}, Logger: logger, Ecopa: &handlers.EcopaDeps{Config: store, RP: rp}}
	h, err := server.NewHandler(server.Options{Logger: logger, DB: f.db.App, MaxBodyBytes: maxBody, API: handlers.New(d),
		Sessions: f.sess, Idempotency: d.Idempotency, EcopaRoot: handlers.NewEcopaRoot(d)})
	if err != nil {
		t.Fatal(err)
	}
	srv.Config.Handler = h
	srv.Start()
	t.Cleanup(srv.Close)
	e := &ewEnv{t: t, f: f, h: h, fake: fake, store: store, keys: kr, origin: origin,
		sender: ecopatest.NewWebhookSender(srv.URL + server.EcopaWebhookPath), logs: logs, cliOut: cliOut,
		regCode: regCode, secrets: map[string]string{}}
	e.secret("registration code", regCode)
	return e
}

// register runs `palemo-api ecopa register` with the runtime pool.
func (e *ewEnv) register(args ...string) int {
	a := &cli.App{IO: cli.IO{Stdin: strings.NewReader(e.regCode + "\n"), Stdout: e.cliOut, Stderr: e.cliOut},
		Cfg:  &config.Config{Env: config.EnvDevelopment, PublicOrigin: e.origin, EcopaAllowInsecureHTTP: true, SecretKeys: e.keys},
		Pool: e.f.db.App, Store: e.store, Register: &registration.Client{HTTP: registration.NewHTTPClient(300 * time.Millisecond)}}
	return a.Run(context.Background(), append([]string{"register", "--ecopa-url", e.fake.URL, "--slug", "palemo"}, args...))
}

func (e *ewEnv) raw(name string) string {
	var v *string
	if err := e.f.db.App.QueryRow(context.Background(), `SELECT value FROM ecopa_config_integration WHERE name = $1`, name).Scan(&v); err != nil || v == nil {
		return ""
	}
	return *v
}

func (e *ewEnv) count(tenant uuid.UUID, sql string, args ...any) (n int64) {
	e.t.Helper()
	e.f.db.Seed(e.t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&n) })
	return n
}

func (e *ewEnv) receipts() int64 {
	e.t.Helper()
	var n int64
	if err := e.f.db.App.QueryRow(context.Background(), `SELECT count(*) FROM ecopa_webhook_receipts`).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func (e *ewEnv) linkOrg(tenant uuid.UUID, org string) {
	e.f.db.Seed(e.t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE tenants SET ecopa_organization_id = $1 WHERE id = $2`, org, tenant)
		return err
	})
}

// user inserts an Ecopa-linked user and returns its id and a live session.
func (e *ewEnv) user(tenant uuid.UUID, sub, role string) (uuid.UUID, string) {
	e.t.Helper()
	id := uuid.NewV7()
	e.f.db.Seed(e.t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO users (id, tenant_id, email, display_name, role, ecopa_sub)
			VALUES ($1, $2, $3, 'U '||$4, $5, $4)`, id, tenant, "u"+sub+"@example.test", sub, role)
		return err
	})
	return id, e.login(tenant, id)
}

func (e *ewEnv) login(tenant, user uuid.UUID) string {
	e.t.Helper()
	setCookie, err := e.f.sess.Login(context.Background(), httptest.NewRequest(http.MethodPost, "/", nil), tenant, user)
	if err != nil {
		e.t.Fatal(err)
	}
	c, err := http.ParseSetCookie(setCookie)
	if err != nil {
		e.t.Fatal(err)
	}
	return c.Name + "=" + c.Value
}

func (e *ewEnv) me(cookie string) int {
	return do(e.h, req(http.MethodGet, "/api/v1/me", cookie, "")).Code
}

func (e *ewEnv) send(secret string, ev ecopatest.Event, opts ...ecopatest.DeliveryOption) *ecopatest.Delivery {
	e.t.Helper()
	d, err := e.sender.Send(context.Background(), secret, ev, opts...)
	if err != nil {
		e.t.Fatal(err)
	}
	return d
}

func expectDelivery(t *testing.T, d *ecopatest.Delivery, status int, wantStatus, code string) {
	t.Helper()
	m := d.ResponseJSON()
	if d.Status != status || (wantStatus != "" && m["status"] != wantStatus) || (code != "" && m["code"] != code) {
		t.Fatalf("delivery %s = %d %s; want %d %s %s", d.Event, d.Status, d.Response, status, wantStatus, code)
	}
}

func ident(sub, org string) ecopatest.Identity {
	var o *ecopatest.Organization
	if org != "" {
		o = &ecopatest.Organization{ID: org, Slug: org, Name: "Org " + org}
	}
	return ecopatest.Identity{Sub: sub, Organization: o, Email: "u" + sub + "@example.test", Name: "U " + sub}
}

func TestEcopaCoreSecurityEndToEnd(t *testing.T) {
	e := newEwEnv(t)
	t.Cleanup(func() { e.assertNoSecretsLogged(t) })
	var keyIntegration, reqID string

	// §17 #24: 401/409/422/429/503 → no request id, state off, verification
	// code cleared (Ecopa did not rotate it), audited kind; one request each.
	t.Run("registration error mapping", func(t *testing.T) {
		for _, c := range []struct {
			mode   ecopatest.RegistrationMode
			status int
			kind   registration.Kind
		}{
			{ecopatest.RegUnauthorized, 401, registration.KindUnauthorized},
			{ecopatest.RegConflict, 409, registration.KindConflict},
			{ecopatest.RegUnprocessable, 422, registration.KindValidation},
			{ecopatest.RegTooManyRequests, 429, registration.KindRateLimited},
			{ecopatest.RegUnavailable, 503, registration.KindUnavailable},
		} {
			e.fake.SetRegistrationMode(c.mode)
			n0 := len(e.fake.RegistrationRequests())
			if code := e.register(); code != 1 {
				t.Fatalf("%d: exit %d", c.status, code)
			}
			reqs := e.fake.RegistrationRequests()
			if len(reqs) != n0+1 || reqs[n0].Token != e.regCode {
				t.Fatalf("%d: %d requests, want exactly one more", c.status, len(reqs)-n0)
			}
			e.secret("webhook_secret", reqs[n0].WebhookSecret)
			if e.raw(ecopaconfig.KeyRegistrationStatus) != "" || e.raw(ecopaconfig.KeyIntegrationStatus) != ecopaconfig.StatusOff ||
				e.raw(ecopaconfig.KeyRegistrationVerification) != "" || e.raw(ecopaconfig.KeyRegistrationRequestID) != "" ||
				!secretbox.IsSealed(e.raw(ecopaconfig.KeyIntegration)) ||
				!strings.Contains(e.raw(ecopaconfig.KeyRegistrationMessage), "("+strconv.Itoa(c.status)+")") {
				t.Fatalf("%d: wrong state, message %q", c.status, e.raw(ecopaconfig.KeyRegistrationMessage))
			}
			var kind string
			var httpStatus int
			if err := e.f.db.App.QueryRow(context.Background(), `SELECT after->>'kind', (after->>'http_status')::int FROM platform_audit_events
				WHERE action = 'ecopa.registration_failed' ORDER BY created_at DESC, id DESC LIMIT 1`).Scan(&kind, &httpStatus); err != nil {
				t.Fatal(err)
			}
			if kind != string(c.kind) || httpStatus != c.status {
				t.Fatalf("%d: audited kind %q status %d", c.status, kind, httpStatus)
			}
		}
	})

	// §17 #23: timeout → exactly one request (no retry), both secrets were
	// stored encrypted before it was sent, the code is kept (outcome
	// unknown) and a plain re-register is refused without a new request.
	t.Run("registration timeout", func(t *testing.T) {
		e.fake.SetRegistrationMode(ecopatest.RegTimeout)
		n0 := len(e.fake.RegistrationRequests())
		done := make(chan int, 1)
		go func() { done <- e.register() }()
		deadline := time.Now().Add(5 * time.Second)
		for len(e.fake.RegistrationRequests()) == n0 && time.Now().Before(deadline) {
			time.Sleep(5 * time.Millisecond)
		}
		reqs := e.fake.RegistrationRequests()
		if len(reqs) != n0+1 {
			t.Fatal("no registration request reached the fake")
		}
		// Request in flight: secrets already persisted, sealed, recoverable.
		ki, rv := e.raw(ecopaconfig.KeyIntegration), e.raw(ecopaconfig.KeyRegistrationVerification)
		if !secretbox.IsSealed(ki) || !secretbox.IsSealed(rv) || strings.Contains(ki, reqs[n0].WebhookSecret) || strings.Contains(rv, e.regCode) {
			t.Fatal("secrets not stored encrypted before the request")
		}
		if s, ok, err := e.store.Secret(context.Background(), nil, ecopaconfig.KeyIntegration); err != nil || !ok || string(s.Bytes()) != reqs[n0].WebhookSecret {
			t.Fatal("key_integration in flight differs from the submitted webhook_secret")
		}
		e.secret("webhook_secret", reqs[n0].WebhookSecret)
		if code := <-done; code != 1 {
			t.Fatalf("timeout exit %d", code)
		}
		time.Sleep(100 * time.Millisecond)
		if n := len(e.fake.RegistrationRequests()); n != n0+1 {
			t.Fatalf("%d requests after a timeout, want exactly 1", n-n0)
		}
		if !secretbox.IsSealed(e.raw(ecopaconfig.KeyRegistrationVerification)) || e.raw(ecopaconfig.KeyRegistrationStatus) != "" {
			t.Fatal("unknown outcome must keep the verification code and stay unregistered")
		}
		e.fake.SetRegistrationMode(ecopatest.RegAccepted)
		if code := e.register(); code != 1 || len(e.fake.RegistrationRequests()) != n0+1 || !strings.Contains(e.cliOut.String(), "--force-new") {
			t.Fatalf("re-register after timeout: exit %d", code)
		}
	})

	t.Run("registration accepted", func(t *testing.T) {
		n0 := len(e.fake.RegistrationRequests())
		if code := e.register("--force-new", "--reason", "previous attempt timed out"); code != 0 {
			t.Fatalf("exit %d: %s", code, e.cliOut.String())
		}
		reqs := e.fake.RegistrationRequests()
		if len(reqs) != n0+1 || reqs[n0].Status != http.StatusAccepted {
			t.Fatalf("accepted: %d requests", len(reqs)-n0)
		}
		keyIntegration, reqID = reqs[n0].WebhookSecret, ecopatest.RegistrationRequestID(reqs[n0].ID)
		e.secret("webhook_secret", keyIntegration)
		if e.raw(ecopaconfig.KeyRegistrationStatus) != ecopaconfig.RegistrationPending || e.raw(ecopaconfig.KeyRegistrationRequestID) != reqID {
			t.Fatal("pending state not stored")
		}
	})
	if keyIntegration == "" {
		t.FailNow()
	}

	tA := e.f.tenant
	e.linkOrg(tA, "org-a")
	tB := e.f.db.SeedTenant(t, "Beta")
	e.linkOrg(tB, "org-b")
	callback := e.origin + server.EcopaCallbackPath
	clientID, clientSecret := "pct-"+ewRandHex(8), ewRandHex(24)
	e.secret("client_secret", clientSecret)

	// §17 #8 and #2: mismatching approvals and cross-phase signatures are
	// rejected and store no credentials; then the real approval activates.
	t.Run("approval callbacks and secret separation", func(t *testing.T) {
		_, cookie := e.user(tA, "1000", "staff")
		noCreds := func(label string) {
			t.Helper()
			v, err := e.store.Load(context.Background(), nil)
			if err != nil {
				t.Fatal(err)
			}
			if v.Has[ecopaconfig.KeyClientSecret] || v.Has[ecopaconfig.KeyClientID] || v.On() {
				t.Fatalf("%s: credentials stored or integration on", label)
			}
		}
		expectDelivery(t, e.send(e.regCode, e.fake.RegistrationApproved("999", "palemo", clientID, clientSecret, callback)),
			409, webhook.StatusRejected, webhook.CodeRegistrationMismatch)
		noCreds("wrong request id")
		expectDelivery(t, e.send(e.regCode, e.fake.RegistrationApproved(reqID, "other-app", clientID, clientSecret, callback)),
			409, webhook.StatusRejected, webhook.CodeRegistrationMismatch)
		noCreds("wrong slug")
		expectDelivery(t, e.send(e.regCode, e.fake.RegistrationApproved(reqID, "palemo", clientID, clientSecret, "https://evil.example"+server.EcopaCallbackPath)),
			422, webhook.StatusRejected, webhook.CodeRedirectURIMismatch)
		noCreds("wrong redirect_uri")
		// Registration event signed with key_integration → 401.
		expectDelivery(t, e.send(keyIntegration, e.fake.RegistrationApproved(reqID, "palemo", clientID, clientSecret, callback)),
			401, webhook.StatusRejected, webhook.CodeInvalidSignature)
		noCreds("registration signed with key_integration")
		// Operational event signed with the registration code → 401, no effect.
		expectDelivery(t, e.send(e.regCode, e.fake.UserDisabled(ident("1000", "org-a"))), 401, webhook.StatusRejected, webhook.CodeInvalidSignature)
		if e.me(cookie) != http.StatusOK || e.receipts() != 0 {
			t.Fatal("rejected delivery had an effect")
		}

		e.fake.SetClient(clientID, clientSecret, callback)
		expectDelivery(t, e.send(e.regCode, e.fake.RegistrationApproved(reqID, "palemo", clientID, clientSecret, callback)),
			200, webhook.StatusApplied, webhook.CodeRegistrationActivated)
		v, err := e.store.Load(context.Background(), nil)
		if err != nil || !v.On() || v.RegistrationStatus != ecopaconfig.RegistrationActive {
			t.Fatalf("after approval: %+v %v", v, err)
		}
		if s, ok, err := e.store.Secret(context.Background(), nil, ecopaconfig.KeyClientSecret); err != nil || !ok || string(s.Bytes()) != clientSecret {
			t.Fatal("client_secret not recoverable")
		}
	})

	// §17 #20: no plaintext secret in ecopa_config_integration; a sealed
	// value moved to another key does not decrypt (AAD = key name).
	t.Run("secrets encrypted at rest with AAD", func(t *testing.T) {
		rows, err := e.f.db.App.Query(context.Background(), `SELECT name, coalesce(value, '') FROM ecopa_config_integration`)
		if err != nil {
			t.Fatal(err)
		}
		vals := map[string]string{}
		for rows.Next() {
			var n, v string
			if err := rows.Scan(&n, &v); err != nil {
				t.Fatal(err)
			}
			vals[n] = v
		}
		rows.Close()
		for _, k := range ecopaconfig.SecretKeys {
			if v := vals[k]; v != "" && !secretbox.IsSealed(v) {
				t.Fatalf("%s stored unsealed", k)
			}
		}
		e.mu.Lock()
		all := append([]string{clientID}, func() (s []string) {
			for _, v := range e.secrets {
				s = append(s, v)
			}
			return
		}()...)
		e.mu.Unlock()
		for n, v := range vals {
			for _, s := range all {
				if strings.Contains(v, s) {
					t.Fatalf("plaintext secret in ecopa_config_integration row %s", n)
				}
			}
		}
		// Move the client_secret ciphertext into api_token (attacker with DB write).
		if _, err := e.f.db.App.Exec(context.Background(), `INSERT INTO ecopa_config_integration (name, value) VALUES ('api_token', $1)
			ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value`, vals[ecopaconfig.KeyClientSecret]); err != nil {
			t.Fatal(err)
		}
		if _, ok, err := e.store.Secret(context.Background(), nil, ecopaconfig.KeyAPIToken); err == nil || ok {
			t.Fatal("ciphertext moved to another key decrypted (AAD not bound to the key name)")
		}
		if err := e.store.ClearSecret(context.Background(), nil, ecopaconfig.KeyAPIToken); err != nil {
			t.Fatal(err)
		}
	})

	// §17 #1 and #3: bad signatures → 401; header/body event mismatch and
	// another app's slug → 422; none has an effect (no receipt, session live).
	t.Run("signature and envelope rejections", func(t *testing.T) {
		_, cookie := e.user(tA, "1001", "staff")
		ev := e.fake.UserDisabled(ident("1001", "org-a"))
		r0, a0 := e.receipts(), e.count(tA, `SELECT count(*) FROM audit_events WHERE tenant_id = $1`, tA)
		expectDelivery(t, e.send(keyIntegration, ev, ecopatest.WithSignature(ecopatest.Signature("wrong-secret", []byte("x")))), 401, webhook.StatusRejected, webhook.CodeInvalidSignature)
		expectDelivery(t, e.send(keyIntegration, ev, ecopatest.WithTamperedBody()), 401, webhook.StatusRejected, webhook.CodeInvalidSignature)
		expectDelivery(t, e.send(keyIntegration, ev, ecopatest.WithoutHeader("X-Ecopa-Signature")), 401, webhook.StatusRejected, webhook.CodeInvalidSignature)
		expectDelivery(t, e.send(keyIntegration, ev, ecopatest.WithHeaderEvent(webhook.EventUserEnabled)), 422, webhook.StatusRejected, webhook.CodeEventMismatch)
		other := e.fake.AccessRevoked(ident("1001", "org-a"), false)
		subj, _ := other.Subject.(map[string]any)
		subj["app"] = map[string]any{"id": 1, "slug": "other-app", "code": "other-app", "name": "Other"}
		expectDelivery(t, e.send(keyIntegration, other), 422, webhook.StatusRejected, webhook.CodeAppSlugMismatch)
		if e.me(cookie) != http.StatusOK || e.receipts() != r0 || e.count(tA, `SELECT count(*) FROM audit_events WHERE tenant_id = $1`, tA) != a0 {
			t.Fatal("rejected delivery had an effect")
		}
	})

	// §17 #4: concurrent deliveries of one event → exactly one effect; a
	// retry → 200 duplicate, effects and audit not doubled.
	t.Run("duplicates and concurrency", func(t *testing.T) {
		uid, cookie := e.user(tA, "1002", "staff")
		ev := e.fake.UserDisabled(ident("1002", "org-a"))
		ds, err := e.sender.SendConcurrently(context.Background(), keyIntegration, ev, 6)
		if err != nil {
			t.Fatal(err)
		}
		applied := 0
		for _, d := range ds {
			if d.Status != http.StatusOK {
				t.Fatalf("concurrent delivery = %d %s", d.Status, d.Response)
			}
			if d.ResponseJSON()["status"] == webhook.StatusApplied {
				applied++
			}
		}
		audits := func() int64 {
			return e.count(tA, `SELECT count(*) FROM audit_events WHERE tenant_id = $1 AND entity_id = $2`, tA, uid)
		}
		if applied != 1 || audits() != 1 || e.me(cookie) != http.StatusUnauthorized {
			t.Fatalf("applied %d, audit rows %d", applied, audits())
		}
		d, err := e.sender.Replay(context.Background(), ds[0])
		if err != nil {
			t.Fatal(err)
		}
		expectDelivery(t, d, 200, webhook.StatusDuplicate, "")
		var n int64
		if err := e.f.db.App.QueryRow(context.Background(), `SELECT count(*) FROM ecopa_webhook_receipts WHERE event_id = $1`, ev.EventID).Scan(&n); err != nil || n != 1 {
			t.Fatalf("receipts for the event = %d (%v)", n, err)
		}
		if audits() != 1 {
			t.Fatal("duplicate added audit rows")
		}
	})

	// §17 #5 and #6: revoked/disabled/deleted/platform_admin change → the
	// old session is 401; a stale grant after revoke keeps the user revoked;
	// blocked users cannot sign in again (except after user.updated).
	t.Run("revocations and stale grant", func(t *testing.T) {
		revUser, revCookie := e.user(tA, "1003", "staff")
		id := ident("1003", "org-a")
		grant := ecopatest.Stale(e.fake.AccessGranted(id), time.Minute) // older than the revoke
		expectDelivery(t, e.send(keyIntegration, e.fake.AccessRevoked(id, false)), 200, webhook.StatusApplied, "")
		if e.me(revCookie) != http.StatusUnauthorized {
			t.Fatal("app.access.revoked: old session still valid")
		}
		expectDelivery(t, e.send(keyIntegration, grant), 200, "", "")
		var st string
		e.f.db.Seed(t, tA, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT app_access_status FROM users WHERE tenant_id = $1 AND id = $2`, tA, revUser).Scan(&st)
		})
		if st != "revoked" || e.me(e.login(tA, revUser)) != http.StatusUnauthorized {
			t.Fatalf("stale grant: app_access_status %q / new session accepted", st)
		}

		delUser, delCookie := e.user(tA, "1004", "staff")
		expectDelivery(t, e.send(keyIntegration, e.fake.UserDeleted(ident("1004", "org-a"))), 200, webhook.StatusApplied, "")
		if e.me(delCookie) != http.StatusUnauthorized || e.me(e.login(tA, delUser)) != http.StatusUnauthorized {
			t.Fatal("user.deleted: session not revoked or new session accepted")
		}
		paUser, paCookie := e.user(tA, "1005", "staff")
		_, keepCookie := e.user(tA, "1006", "staff")
		pa := ident("1005", "org-a")
		pa.PlatformAdmin = true
		expectDelivery(t, e.send(keyIntegration, e.fake.UserUpdated(pa)), 200, webhook.StatusApplied, "")
		renamed := ident("1006", "org-a")
		renamed.Name = "Renamed"
		expectDelivery(t, e.send(keyIntegration, e.fake.UserUpdated(renamed)), 200, webhook.StatusApplied, "")
		if e.me(paCookie) != http.StatusUnauthorized {
			t.Fatal("user.updated (platform_admin change): old session still valid")
		}
		if e.me(keepCookie) != http.StatusOK {
			t.Fatal("user.updated without platform_admin change revoked the session")
		}
		if e.me(e.login(tA, paUser)) != http.StatusOK {
			t.Fatal("login after user.updated must be allowed")
		}
	})

	// §17 #7: app.admin_bootstrap for org A changes nothing in tenant B and
	// creates no division/team.
	t.Run("admin bootstrap stays in its tenant", func(t *testing.T) {
		bUser, bCookie := e.user(tB, "2001", "staff")
		e.user(tA, "2001", "staff")
		snapshot := func(tenant uuid.UUID) string {
			return strconv.FormatInt(e.count(tenant, `SELECT count(*) FROM users WHERE tenant_id = $1`, tenant), 10) + "/" +
				strconv.FormatInt(e.count(tenant, `SELECT count(*) FROM audit_events WHERE tenant_id = $1`, tenant), 10) + "/" +
				strconv.FormatInt(e.count(tenant, `SELECT count(*) FROM divisions WHERE tenant_id = $1`, tenant)+e.count(tenant, `SELECT count(*) FROM teams WHERE tenant_id = $1`, tenant), 10)
		}
		beforeB, structA := snapshot(tB), e.count(tA, `SELECT count(*) FROM divisions WHERE tenant_id = $1`, tA)+e.count(tA, `SELECT count(*) FROM teams WHERE tenant_id = $1`, tA)
		expectDelivery(t, e.send(keyIntegration, e.fake.AdminBootstrap(ident("2001", "org-a"), ident("2002", "org-a"))), 200, webhook.StatusApplied, "")
		if snapshot(tB) != beforeB || e.me(bCookie) != http.StatusOK {
			t.Fatalf("tenant B changed: %s → %s", beforeB, snapshot(tB))
		}
		var roleB string
		e.f.db.Seed(t, tB, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT role FROM users WHERE tenant_id = $1 AND id = $2`, tB, bUser).Scan(&roleB)
		})
		if roleB != "staff" {
			t.Fatalf("tenant B user role = %s", roleB)
		}
		if n := e.count(tA, `SELECT count(*) FROM users WHERE tenant_id = $1 AND ecopa_sub IN ('2001','2002') AND role = 'admin'`, tA); n != 2 {
			t.Fatalf("tenant A admins from bootstrap = %d, want 2", n)
		}
		if s := e.count(tA, `SELECT count(*) FROM divisions WHERE tenant_id = $1`, tA) + e.count(tA, `SELECT count(*) FROM teams WHERE tenant_id = $1`, tA); s != structA {
			t.Fatal("bootstrap created divisions or teams")
		}
	})

	// §17 #9: body > 1 MiB → 413 before any processing.
	t.Run("oversized body", func(t *testing.T) {
		r0 := e.receipts()
		big := bytes.Repeat([]byte("a"), 1<<20+1)
		d := e.send(keyIntegration, e.fake.UserDisabled(ident("1006", "org-a")), ecopatest.WithRawBody(big))
		if d.Status != http.StatusRequestEntityTooLarge || e.receipts() != r0 {
			t.Fatalf("oversized = %d", d.Status)
		}
	})

	// SSO round trip + back-channel logout so the leak check also covers the
	// authorization code, state, binding cookie, ID token and logout token.
	t.Run("sso login and backchannel logout", func(t *testing.T) {
		_, _ = e.user(tA, "3001", "staff")
		cookie, loc := e.ssoLogin(t, ident("3001", "org-a"))
		if cookie == "" || e.me(cookie) != http.StatusOK {
			t.Fatalf("sso login failed: %s", loc)
		}
		tok := e.fake.LogoutToken("3001")
		e.secret("logout token", tok)
		if st, body, err := ecopatest.SendLogout(context.Background(), e.origin+server.OIDCBackchannelPath, tok); err != nil || st != http.StatusOK {
			t.Fatalf("backchannel logout = %d %s %v", st, body, err)
		}
		if e.me(cookie) != http.StatusUnauthorized {
			t.Fatal("backchannel logout did not revoke the session")
		}
		// Revoked user (1003) cannot sign in through SSO.
		if c, loc := e.ssoLogin(t, ident("1003", "org-a")); c != "" || !strings.HasPrefix(loc, "/login?error=") {
			t.Fatalf("revoked user signed in: %q", loc)
		}
	})
}

// ssoLogin runs redirect → fake authorize → callback and returns the
// session cookie ("" when none) and the final Location.
func (e *ewEnv) ssoLogin(t *testing.T, id ecopatest.Identity) (string, string) {
	t.Helper()
	c := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	get := func(u, cookie string) (int, http.Header) {
		r, err := http.NewRequestWithContext(context.Background(), http.MethodGet, u, nil)
		if err != nil {
			t.Fatal(err)
		}
		if cookie != "" {
			r.Header.Set("Cookie", cookie)
		}
		resp, err := c.Do(r)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.Copy(io.Discard, resp.Body)
		_ = resp.Body.Close()
		return resp.StatusCode, resp.Header
	}
	status, hdr := get(e.origin+server.EcopaRedirectPath, "")
	var binding string
	for _, sc := range hdr.Values("Set-Cookie") {
		if ck, err := http.ParseSetCookie(sc); err == nil && ck.Name == handlers.OIDCBindingCookie {
			binding = ck.Name + "=" + ck.Value
			e.secret("binding", ck.Value)
		}
	}
	authURL := hdr.Get("Location")
	au, err := url.Parse(authURL)
	if err != nil || binding == "" || au.Query().Get("state") == "" {
		t.Fatalf("redirect = %d %q", status, authURL)
	}
	e.secret("state", au.Query().Get("state"))
	e.fake.SetIdentity(id)
	e.fake.OverrideNextIDToken(func(id ecopatest.Identity, aud string) string {
		cl := e.fake.IDTokenClaims(id)
		cl["aud"] = aud
		tok := e.fake.Sign(cl)
		e.secret("id token", tok)
		return tok
	})
	cb, err := e.fake.Authorize(authURL)
	if err != nil {
		t.Fatal(err)
	}
	cu, _ := url.Parse(cb)
	e.secret("authorization code", cu.Query().Get("code"))
	_, hdr = get(cb, binding)
	for _, sc := range hdr.Values("Set-Cookie") {
		if ck, err := http.ParseSetCookie(sc); err == nil && ck.Name == auth.CookieName && ck.Value != "" {
			return ck.Name + "=" + ck.Value, hdr.Get("Location")
		}
	}
	return "", hdr.Get("Location")
}

// assertNoSecretsLogged: §17 #21 — no captured log line or CLI output
// contains a secret or token value used during the test.
func (e *ewEnv) assertNoSecretsLogged(t *testing.T) {
	logs := e.logs.String()
	if !strings.Contains(logs, "ecopa webhook") || !strings.Contains(logs, "oidc backchannel logout") {
		t.Error("log capture did not see the Ecopa handlers")
	}
	all := logs + e.cliOut.String()
	e.mu.Lock()
	defer e.mu.Unlock()
	for label, v := range e.secrets {
		if strings.Contains(all, v) {
			t.Errorf("captured logs contain %s", label)
		}
	}
}
