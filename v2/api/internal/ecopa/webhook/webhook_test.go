package webhook_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/ecopa/config"
	"github.com/palemo/palemo/v2/api/internal/ecopa/webhook"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
)

const (
	keyIntegration = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	regCode        = "ABCDEF0123456789ABCDEF0123456789"
	baseURL        = "https://palemo.example"
)

type fixture struct {
	t     *testing.T
	db    *testdb.DB
	store *config.Store
	svc   *webhook.Service
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	d := testdb.New(t)
	k := make([]byte, 32)
	_, _ = rand.Read(k)
	ring, err := secretbox.ParseKeyring("k1:" + base64.StdEncoding.EncodeToString(k))
	if err != nil {
		t.Fatal(err)
	}
	st := config.NewStore(d.App, ring)
	ctx := context.Background()
	must(t, st.SetSecret(ctx, nil, config.KeyIntegration, []byte(keyIntegration)))
	must(t, st.Set(ctx, nil, config.KeyAppSlug, "palemo"))
	must(t, st.Set(ctx, nil, config.KeyBaseURL, baseURL))
	must(t, st.Set(ctx, nil, config.KeyIntegrationStatus, config.StatusOn))
	return &fixture{t: t, db: d, store: st, svc: &webhook.Service{DB: d.App, Config: st}}
}

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func (f *fixture) tenant(org string) uuid.UUID {
	id := uuid.NewV7()
	f.db.Seed(f.t, id, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO tenants (id, name, ecopa_organization_id) VALUES ($1, $2, $3)`, id, "T "+org, org)
		return err
	})
	return id
}

func (f *fixture) user(tenant uuid.UUID, sub, role string) uuid.UUID {
	id := uuid.NewV7()
	f.db.Seed(f.t, tenant, func(tx pgx.Tx) error {
		ctx := context.Background()
		if _, err := tx.Exec(ctx, `INSERT INTO users (id, tenant_id, email, display_name, tenant_role, ecopa_sub) VALUES ($1,$2,$3,$4,CASE WHEN $5::text IN ('admin','manager') THEN $5::text END,$6)`,
			id, tenant, "u"+sub+"@example.com", "User "+sub, role, sub); err != nil {
			return err
		}
		h := sha256.Sum256([]byte(id.String()))
		_, err := tx.Exec(ctx, `INSERT INTO sessions (tenant_id, user_id, token_hash, oidc_sid, idle_expires_at, expires_at)
			VALUES ($1,$2,$3,'sid-'||$4::text, now()+interval '1 hour', now()+interval '2 hours')`, tenant, id, h[:], sub)
		return err
	})
	return id
}

func (f *fixture) scalar(tenant uuid.UUID, sql string, args ...any) (v int64) {
	f.t.Helper()
	f.db.Seed(f.t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&v) })
	return v
}

func (f *fixture) text(tenant uuid.UUID, sql string, args ...any) (v string) {
	f.t.Helper()
	f.db.Seed(f.t, tenant, func(tx pgx.Tx) error { return tx.QueryRow(context.Background(), sql, args...).Scan(&v) })
	return v
}

func (f *fixture) liveSessions(tenant, user uuid.UUID) int64 {
	return f.scalar(tenant, `SELECT count(*) FROM sessions WHERE tenant_id=$1 AND user_id=$2 AND revoked_at IS NULL`, tenant, user)
}

func (f *fixture) receipts() int64 {
	return f.scalar(uuid.Nil(), `SELECT count(*) FROM ecopa_webhook_receipts`)
}

func envelope(event, id string, at time.Time, subject string) []byte {
	return fmt.Appendf(nil, `{"event":%q,"event_id":%q,"occurred_at":%q,"subject":%s}`, event, id, at.UTC().Format(time.RFC3339), subject)
}

func (f *fixture) send(event string, body []byte, secret string) webhook.Response {
	f.t.Helper()
	resp, err := f.svc.Handle(context.Background(), webhook.Request{Event: event, Delivery: "d-" + uuid.NewV7().String(),
		Signature: webhook.Sign([]byte(secret), body), Body: body})
	if err != nil {
		f.t.Fatalf("handle: %v", err)
	}
	return resp
}

func TestSignatureAndSecretSeparation(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	must(t, f.store.SetSecret(ctx, nil, config.KeyRegistrationVerification, []byte(regCode)))
	tA := f.tenant("org-a")
	u := f.user(tA, "100", "staff")
	body := envelope(webhook.EventUserDisabled, "ev-1", time.Now(), `{"id":"100"}`)
	good := webhook.Sign([]byte(keyIntegration), body)
	cases := []struct {
		name string
		req  webhook.Request
		want int
	}{
		{"wrong secret", webhook.Request{Event: webhook.EventUserDisabled, Delivery: "d", Signature: webhook.Sign([]byte("nope"), body), Body: body}, 401},
		{"body changed one byte", webhook.Request{Event: webhook.EventUserDisabled, Delivery: "d", Signature: good, Body: bytes.Replace(body, []byte("100"), []byte("101"), 1)}, 401},
		{"missing signature", webhook.Request{Event: webhook.EventUserDisabled, Delivery: "d", Body: body}, 401},
		{"operational signed with registration code", webhook.Request{Event: webhook.EventUserDisabled, Delivery: "d", Signature: webhook.Sign([]byte(regCode), body), Body: body}, 401},
	}
	regBody := envelope(webhook.EventRegistrationRejected, "ev-r", time.Now(), `{"registration_request_id":"1","app_slug":"palemo"}`)
	cases = append(cases, struct {
		name string
		req  webhook.Request
		want int
	}{"registration signed with key_integration", webhook.Request{Event: webhook.EventRegistrationRejected, Delivery: "d", Signature: webhook.Sign([]byte(keyIntegration), regBody), Body: regBody}, 401})
	for _, c := range cases {
		resp, err := f.svc.Handle(ctx, c.req)
		if err != nil || resp.HTTPStatus != c.want {
			t.Errorf("%s: got %d %v, want %d", c.name, resp.HTTPStatus, err, c.want)
		}
	}
	if n := f.receipts(); n != 0 {
		t.Fatalf("receipts after rejected deliveries = %d", n)
	}
	if n := f.liveSessions(tA, u); n != 1 {
		t.Fatalf("sessions revoked by a rejected delivery")
	}
	must(t, f.store.SetSecret(ctx, nil, config.KeyIntegration, nil))
	if r := f.send(webhook.EventUserDisabled, body, keyIntegration); r.HTTPStatus != 401 {
		t.Fatalf("missing key_integration: %d", r.HTTPStatus)
	}
}

func TestMismatchesDuplicatesAndConcurrency(t *testing.T) {
	f := newFixture(t)
	tA := f.tenant("org-a")
	u := f.user(tA, "100", "staff")
	now := time.Now()

	body := envelope(webhook.EventUserDisabled, "ev-1", now, `{"id":"100"}`)
	if r := f.send(webhook.EventUserEnabled, body, keyIntegration); r.HTTPStatus != 422 || r.Body.Code != webhook.CodeEventMismatch {
		t.Fatalf("event mismatch: %+v", r)
	}
	other := envelope(webhook.EventAccessRevoked, "ev-2", now, `{"user_id":"100","app":{"slug":"other"}}`)
	if r := f.send(webhook.EventAccessRevoked, other, keyIntegration); r.HTTPStatus != 422 || r.Body.Code != webhook.CodeAppSlugMismatch {
		t.Fatalf("slug mismatch: %+v", r)
	}
	if f.liveSessions(tA, u) != 1 {
		t.Fatal("rejected event had an effect")
	}

	var wg sync.WaitGroup
	results := make([]webhook.Response, 4)
	for i := range results {
		wg.Go(func() { results[i] = f.send(webhook.EventUserDisabled, body, keyIntegration) })
	}
	wg.Wait()
	applied := 0
	for _, r := range results {
		if r.HTTPStatus != 200 {
			t.Fatalf("concurrent: %+v", r)
		}
		if r.Body.Status == webhook.StatusApplied {
			applied++
		}
	}
	if applied != 1 {
		t.Fatalf("applied %d times, want 1", applied)
	}
	audits := f.scalar(tA, `SELECT count(*) FROM audit_events WHERE tenant_id=$1`, tA)
	if r := f.send(webhook.EventUserDisabled, body, keyIntegration); r.Body.Status != webhook.StatusDuplicate {
		t.Fatalf("duplicate: %+v", r)
	}
	if a := f.scalar(tA, `SELECT count(*) FROM audit_events WHERE tenant_id=$1`, tA); a != audits || a != 1 {
		t.Fatalf("audit rows = %d (before duplicate %d), want 1", a, audits)
	}
	if f.liveSessions(tA, u) != 0 || f.text(tA, `SELECT identity_status FROM users WHERE tenant_id=$1 AND id=$2`, tA, u) != "disabled" {
		t.Fatal("user.disabled not applied")
	}
}

func TestStaleGrantAfterRevokeAndRevocations(t *testing.T) {
	f := newFixture(t)
	tA, tB := f.tenant("org-a"), f.tenant("org-b")
	uA, uB := f.user(tA, "100", "staff"), f.user(tB, "100", "staff")
	t0 := time.Now().Add(-time.Hour)

	r := f.send(webhook.EventAccessRevoked, envelope(webhook.EventAccessRevoked, "ev-rev", t0.Add(time.Minute), `{"user_id":"100","hard_deleted":true}`), keyIntegration)
	if r.Body.Status != webhook.StatusApplied || r.Receipt != "applied" {
		t.Fatalf("revoked: %+v", r)
	}
	for _, x := range [][2]uuid.UUID{{tA, uA}, {tB, uB}} {
		if f.liveSessions(x[0], x[1]) != 0 || f.text(x[0], `SELECT app_access_status FROM users WHERE tenant_id=$1 AND id=$2`, x[0], x[1]) != "revoked" {
			t.Fatalf("revocation not applied in tenant %v", x[0])
		}
	}
	r = f.send(webhook.EventAccessGranted, envelope(webhook.EventAccessGranted, "ev-old", t0, `{"user_id":"100","organization":{"id":"org-a"},"user":{"id":100,"name":"X","email":"x@example.com"}}`), keyIntegration)
	if r.HTTPStatus != 200 || r.Receipt != "stale" {
		t.Fatalf("stale grant: %+v", r)
	}
	if f.text(tA, `SELECT app_access_status FROM users WHERE tenant_id=$1 AND id=$2`, tA, uA) != "revoked" {
		t.Fatal("stale grant restored access")
	}
	r = f.send(webhook.EventAccessRestored, envelope(webhook.EventAccessRestored, "ev-new", t0.Add(2*time.Minute), `{"user_id":"100","organization":{"id":"org-a"}}`), keyIntegration)
	if r.Receipt != "applied" || f.text(tA, `SELECT app_access_status FROM users WHERE tenant_id=$1 AND id=$2`, tA, uA) != "active" ||
		f.text(tB, `SELECT app_access_status FROM users WHERE tenant_id=$1 AND id=$2`, tB, uB) != "revoked" {
		t.Fatalf("restore: %+v", r)
	}

	uC := f.user(tA, "200", "staff")
	r = f.send(webhook.EventUserUpdated, envelope(webhook.EventUserUpdated, "ev-upd", time.Now(), `{"id":"200","email":"New@Example.com","name":"New","platform_admin":true}`), keyIntegration)
	if r.Receipt != "applied" || f.liveSessions(tA, uC) != 0 ||
		f.text(tA, `SELECT email||'|'||platform_admin FROM users WHERE tenant_id=$1 AND id=$2`, tA, uC) != "new@example.com|true" {
		t.Fatalf("user.updated: %+v", r)
	}
	uD := f.user(tA, "300", "staff")
	r = f.send(webhook.EventUserDeleted, envelope(webhook.EventUserDeleted, "ev-del", time.Now(), `{"id":300}`), keyIntegration)
	if r.Receipt != "applied" || f.liveSessions(tA, uD) != 0 || f.text(tA, `SELECT identity_status FROM users WHERE tenant_id=$1 AND id=$2`, tA, uD) != "deleted" {
		t.Fatalf("user.deleted: %+v", r)
	}
	r = f.send("app.future_thing", envelope("app.future_thing", "ev-x", time.Now(), `{}`), keyIntegration)
	if r.HTTPStatus != 200 || r.Body.Status != webhook.StatusApplied || r.Receipt != "ignored" {
		t.Fatalf("unknown: %+v", r)
	}
}

func TestAdminBootstrapStaysInItsTenant(t *testing.T) {
	f := newFixture(t)
	tA, tB := f.tenant("org-a"), f.tenant("org-b")
	existing := f.user(tA, "100", "staff")
	inB := f.user(tB, "100", "staff")
	body := envelope(webhook.EventAdminBootstrap, "ev-b", time.Now(), `{"app":{"slug":"palemo"},"admins":[
		{"id":"100","name":"A","email":"a@example.com","organization":{"id":"org-a"}},
		{"id":"101","name":"New Admin","email":"NEW@example.com","organization":{"id":"org-a"}},
		{"id":"102","name":"Nowhere","email":"n@example.com","organization":{"id":"org-none"}}]}`)
	if r := f.send(webhook.EventAdminBootstrap, body, keyIntegration); r.Receipt != "applied" {
		t.Fatalf("bootstrap: %+v", r)
	}
	if f.text(tA, `SELECT coalesce(tenant_role,'staff') FROM users WHERE tenant_id=$1 AND id=$2`, tA, existing) != "admin" ||
		f.text(tA, `SELECT coalesce(tenant_role,'staff')||'|'||email FROM users WHERE tenant_id=$1 AND ecopa_sub='101'`, tA) != "admin|new@example.com" {
		t.Fatal("bootstrap did not promote/create in tenant A")
	}
	if f.text(tB, `SELECT coalesce(tenant_role,'staff') FROM users WHERE tenant_id=$1 AND id=$2`, tB, inB) != "staff" ||
		f.scalar(tB, `SELECT count(*) FROM users WHERE tenant_id=$1`, tB) != 1 {
		t.Fatal("bootstrap for org A changed tenant B")
	}
	if f.scalar(tA, `SELECT count(*) FROM divisions WHERE tenant_id=$1`, tA)+f.scalar(tA, `SELECT count(*) FROM teams WHERE tenant_id=$1`, tA) != 0 {
		t.Fatal("bootstrap created dummy entities")
	}
}

func TestRegistrationCallbacks(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	must(t, f.store.SetSecret(ctx, nil, config.KeyRegistrationVerification, []byte(regCode)))
	must(t, f.store.Set(ctx, nil, config.KeyRegistrationStatus, config.RegistrationPending))
	must(t, f.store.Set(ctx, nil, config.KeyRegistrationRequestID, "1234567890123"))
	must(t, f.store.Set(ctx, nil, config.KeyIntegrationStatus, config.StatusOff))
	approved := func(id, reqID, redirect string) []byte {
		return envelope(webhook.EventRegistrationApproved, id, time.Now(), fmt.Sprintf(
			`{"registration_request_id":%q,"app_slug":"palemo","client_id":"pct-client","client_secret":"very-secret-client-value","redirect_uri":%q}`, reqID, redirect))
	}
	if r := f.send(webhook.EventRegistrationApproved, approved("a1", "999", baseURL+"/auth/ecopa/callback"), regCode); r.HTTPStatus != 409 || r.Body.Code != webhook.CodeRegistrationMismatch {
		t.Fatalf("wrong request id: %+v", r)
	}
	if r := f.send(webhook.EventRegistrationApproved, approved("a2", "1234567890123", "https://evil.example/auth/ecopa/callback"), regCode); r.HTTPStatus != 422 || r.Body.Code != webhook.CodeRedirectURIMismatch {
		t.Fatalf("wrong redirect: %+v", r)
	}
	v, err := f.store.Load(ctx, nil)
	must(t, err)
	if v.Has[config.KeyClientSecret] || v.Has[config.KeyClientID] || v.On() {
		t.Fatal("credentials stored by a rejected callback")
	}
	r := f.send(webhook.EventRegistrationApproved, approved("a3", "1234567890123", baseURL+"/auth/ecopa/callback"), regCode)
	if r.HTTPStatus != 200 || r.Body.Code != webhook.CodeRegistrationActivated {
		t.Fatalf("approve: %+v", r)
	}
	v, err = f.store.Load(ctx, nil)
	must(t, err)
	if !v.On() || v.RegistrationStatus != config.RegistrationActive || v.RedirectURI != baseURL+"/auth/ecopa/callback" {
		t.Fatalf("state after approval: %+v", v)
	}
	if c, err := f.store.RegistrationMessageCode(ctx, nil); err != nil || c != "" || v.RegistrationMessage != "" {
		t.Fatalf("message after approval: %q code %q (%v)", v.RegistrationMessage, c, err)
	}
	sec, ok, err := f.store.Secret(ctx, nil, config.KeyClientSecret)
	must(t, err)
	if !ok || string(sec.Bytes()) != "very-secret-client-value" {
		t.Fatal("client_secret not stored")
	}
	if n := f.scalar(uuid.Nil(), `SELECT count(*) FROM ecopa_config_integration WHERE value LIKE '%very-secret%' OR value LIKE '%pct-client%'`); n != 0 {
		t.Fatal("plaintext credential in ecopa_config_integration")
	}
	if n := f.scalar(uuid.Nil(), `SELECT count(*) FROM platform_audit_events WHERE action='ecopa.registration_approved' AND after::text NOT LIKE '%very-secret%'`); n != 1 {
		t.Fatalf("platform audit rows = %d", n)
	}
	if r := f.send(webhook.EventRegistrationApproved, approved("a3", "1234567890123", baseURL+"/auth/ecopa/callback"), regCode); r.Body.Status != webhook.StatusDuplicate {
		t.Fatalf("approval retry: %+v", r)
	}
}

const callbackURL = baseURL + "/auth/ecopa/callback"

func lostResponseFixture(t *testing.T) *fixture {
	t.Helper()
	f := newFixture(t)
	must(t, f.store.Set(context.Background(), nil, config.KeyIntegrationStatus, config.StatusOff))
	must(t, f.store.SetSecret(context.Background(), nil, config.KeyRegistrationVerification, []byte(regCode)))
	return f
}

func registrationDecision(event, id, reqID, slug, redirect string) []byte {
	return envelope(event, id, time.Now(), fmt.Sprintf(
		`{"registration_request_id":%q,"app_slug":%q,"client_id":"pct-client","client_secret":"very-secret-client-value","redirect_uri":%q,"reason":"no"}`,
		reqID, slug, redirect))
}

func (f *fixture) config() config.Values {
	f.t.Helper()
	v, err := f.store.Load(context.Background(), nil)
	must(f.t, err)
	return v
}

func TestApprovalAfterLostRegistrationResponse(t *testing.T) {
	f := lostResponseFixture(t)
	for _, c := range []struct {
		name, reqID, slug, redirect, secret string
		status                              int
		code                                string
	}{
		{"wrong slug", "77", "other", callbackURL, regCode, 409, webhook.CodeRegistrationMismatch},
		{"no request id", "", "palemo", callbackURL, regCode, 409, webhook.CodeRegistrationMismatch},
		{"oversized request id", strings.Repeat("7", 129), "palemo", callbackURL, regCode, 409, webhook.CodeRegistrationMismatch},
		{"wrong redirect", "77", "palemo", "https://evil.example/auth/ecopa/callback", regCode, 422, webhook.CodeRedirectURIMismatch},
		{"signed with key_integration", "77", "palemo", callbackURL, keyIntegration, 401, webhook.CodeInvalidSignature},
		{"signed with another code", "77", "palemo", callbackURL, strings.Repeat("A", 32), 401, webhook.CodeInvalidSignature},
	} {
		body := registrationDecision(webhook.EventRegistrationApproved, "x-"+c.name, c.reqID, c.slug, c.redirect)
		if r := f.send(webhook.EventRegistrationApproved, body, c.secret); r.HTTPStatus != c.status || r.Body.Code != c.code {
			t.Fatalf("%s: %+v", c.name, r)
		}
	}
	if v := f.config(); v.On() || v.Has[config.KeyClientSecret] || v.RegistrationRequestID != "" {
		t.Fatalf("a rejected callback changed the state: %+v", v)
	}
	body := registrationDecision(webhook.EventRegistrationApproved, "ok", "77", "palemo", callbackURL)
	if r := f.send(webhook.EventRegistrationApproved, body, regCode); r.HTTPStatus != 200 || r.Body.Code != webhook.CodeRegistrationActivated {
		t.Fatalf("approval: %+v", r)
	}
	if v := f.config(); !v.On() || v.RedirectURI != callbackURL || !v.Has[config.KeyClientID] || !v.Has[config.KeyClientSecret] ||
		v.RegistrationRequestID != "77" || v.RegistrationStatus != config.RegistrationActive {
		t.Fatalf("state after approval: %+v", v)
	}
	if n := f.scalar(uuid.Nil(), `SELECT count(*) FROM platform_audit_events WHERE action='ecopa.registration_approved'
		AND after->>'registration_request_id' = '77' AND (after->>'registration_response_lost')::boolean`); n != 1 {
		t.Fatalf("audit rows = %d", n)
	}
	body = registrationDecision(webhook.EventRegistrationApproved, "second", "78", "palemo", callbackURL)
	if r := f.send(webhook.EventRegistrationApproved, body, regCode); r.HTTPStatus != 409 {
		t.Fatalf("a second request was adopted: %+v", r)
	}
}

func TestRejectionAfterLostRegistrationResponse(t *testing.T) {
	f := lostResponseFixture(t)
	body := registrationDecision(webhook.EventRegistrationRejected, "no", "77", "palemo", callbackURL)
	if r := f.send(webhook.EventRegistrationRejected, body, regCode); r.HTTPStatus != 200 || r.Body.Code != webhook.CodeRegistrationRejected {
		t.Fatalf("rejection: %+v", r)
	}
	if v := f.config(); v.On() || v.RegistrationStatus != config.RegistrationRejected || v.RegistrationRequestID != "77" {
		t.Fatalf("state after rejection: %+v", v)
	}
}

func TestUnknownRequestIsNotAdoptedWhileIntegrationIsOn(t *testing.T) {
	f := lostResponseFixture(t)
	must(t, f.store.Set(context.Background(), nil, config.KeyIntegrationStatus, config.StatusOn))
	body := registrationDecision(webhook.EventRegistrationApproved, "on", "77", "palemo", callbackURL)
	if r := f.send(webhook.EventRegistrationApproved, body, regCode); r.HTTPStatus != 409 {
		t.Fatalf("adopted while the integration is on: %+v", r)
	}
}

func TestHandlerDBFailureIs503OversizedBodyIs413AndLogsNoBodyOrSecret(t *testing.T) {
	f := newFixture(t)
	var logs bytes.Buffer
	closed, err := pgxpool.New(context.Background(), f.db.AppURL())
	must(t, err)
	closed.Close()
	h := handlers.NewEcopaRoot(&handlers.Deps{Pool: closed, Logger: slog.New(slog.NewTextHandler(&logs, nil)),
		Ecopa: &handlers.EcopaDeps{Config: f.store}})
	body := envelope(webhook.EventUserDisabled, "ev-t", time.Now(), `{"id":"100"}`)
	req := httptest.NewRequest(http.MethodPost, "/webhooks/ecopa", bytes.NewReader(body))
	req.Header.Set("X-Ecopa-Event", webhook.EventUserDisabled)
	req.Header.Set("X-Ecopa-Delivery", "d1")
	req.Header.Set("X-Ecopa-Signature", webhook.Sign([]byte(keyIntegration), body))
	w := httptest.NewRecorder()
	h.EcopaWebhook(w, req)
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("db down: %d %s", w.Code, w.Body)
	}

	big := bytes.Repeat([]byte("x"), 2<<20)
	req = httptest.NewRequest(http.MethodPost, "/webhooks/ecopa", bytes.NewReader(big))
	w = httptest.NewRecorder()
	req.Body = http.MaxBytesReader(w, req.Body, 1<<20)
	h.EcopaWebhook(w, req)
	if w.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized: %d", w.Code)
	}
	if s := logs.String(); strings.Contains(s, keyIntegration) || strings.Contains(s, "sha256=") || strings.Contains(s, `"subject"`) {
		t.Fatalf("log leaks: %s", s)
	}
}

func TestUserUpdatedStatusFalseDisablesAndProfileAppliesOnlyInPayloadOrgTenant(t *testing.T) {
	f := newFixture(t)
	tA, tB := f.tenant("org-a"), f.tenant("org-b")
	uA, uB := f.user(tA, "500", "staff"), f.user(tB, "500", "staff")
	before := f.text(tB, `SELECT email FROM users WHERE tenant_id=$1 AND id=$2`, tB, uB)
	t0 := time.Now().Add(-time.Hour)
	r := f.send(webhook.EventUserUpdated, envelope(webhook.EventUserUpdated, "ev-u2", t0.Add(2*time.Minute),
		`{"id":"500","email":"Moved@Example.com","name":"Moved","status":false,"platform_admin":true,"organization":{"id":"org-a"}}`), keyIntegration)
	if r.Receipt != "applied" {
		t.Fatalf("user.updated: %+v", r)
	}
	for _, x := range [][2]uuid.UUID{{tA, uA}, {tB, uB}} {
		if f.liveSessions(x[0], x[1]) != 0 || f.text(x[0], `SELECT identity_status FROM users WHERE tenant_id=$1 AND id=$2`, x[0], x[1]) != "disabled" {
			t.Fatalf("status:false not applied in tenant %v", x[0])
		}
	}
	if got := f.text(tA, `SELECT email||'|'||platform_admin FROM users WHERE tenant_id=$1 AND id=$2`, tA, uA); got != "moved@example.com|true" {
		t.Fatalf("org tenant profile = %q", got)
	}
	if got := f.text(tB, `SELECT email||'|'||platform_admin FROM users WHERE tenant_id=$1 AND id=$2`, tB, uB); got != before+"|false" {
		t.Fatalf("other tenant received org-a profile/flags: %q", got)
	}
	r = f.send(webhook.EventUserDisabled, envelope(webhook.EventUserDisabled, "ev-u1", t0.Add(time.Minute), `{"id":"500"}`), keyIntegration)
	if r.HTTPStatus != 200 || f.text(tA, `SELECT identity_status FROM users WHERE tenant_id=$1 AND id=$2`, tA, uA) != "disabled" {
		t.Fatalf("stale user.disabled: %+v", r)
	}
}

func TestRevokeDisableOrDemotionClosesPendingOnboardingOfSubjectWithoutUserRow(t *testing.T) {
	f := newFixture(t)
	pending := func(sub string, platformAdmin bool) []byte {
		h := sha256.Sum256([]byte("tok-" + sub))
		f.db.Seed(t, uuid.Nil(), func(tx pgx.Tx) error {
			_, err := tx.Exec(context.Background(), `INSERT INTO oidc_pending_onboardings (token_hash, ecopa_sub,
				ecopa_organization_id, organization_name, email, display_name, platform_admin, can_create_workspace, expires_at)
				VALUES ($1,$2,'org-new','New Org','owner@example.com','Owner',$3,true, now()+interval '15 minutes')`, h[:], sub, platformAdmin)
			return err
		})
		return h[:]
	}
	open := func(h []byte) bool {
		return f.scalar(uuid.Nil(), `SELECT count(*) FROM oidc_pending_onboardings WHERE token_hash=$1 AND used_at IS NULL`, h) == 1
	}
	disabled, revoked, demoted, sameFlag, other := pending("200", false), pending("201", false), pending("202", true), pending("203", true), pending("204", false)
	for i, c := range []struct{ event, subject string }{
		{webhook.EventUserDisabled, `{"id":"200"}`},
		{webhook.EventAccessRevoked, `{"app":{"slug":"palemo"},"user_id":"201"}`},
		{webhook.EventUserUpdated, `{"id":"202","platform_admin":false}`},
		{webhook.EventUserUpdated, `{"id":"203","platform_admin":true}`},
	} {
		if r := f.send(c.event, envelope(c.event, fmt.Sprintf("ev-p%d", i), time.Now(), c.subject), keyIntegration); r.HTTPStatus != http.StatusOK {
			t.Fatalf("%s: %+v", c.event, r)
		}
	}
	if open(disabled) || open(revoked) || open(demoted) {
		t.Fatal("pending onboarding survived disable/revoke/platform_admin change")
	}
	if !open(sameFlag) || !open(other) {
		t.Fatal("unrelated pending onboarding invalidated")
	}
}

func TestAdminBootstrapOutsideFreshnessBoundIsStaleAndPromotesNobody(t *testing.T) {
	f := newFixture(t)
	tA := f.tenant("org-a")
	u := f.user(tA, "100", "staff")
	subject := `{"app":{"slug":"palemo"},"admins":[{"id":"100","name":"A","email":"a@example.com","organization":{"id":"org-a"}}]}`
	for i, at := range []time.Time{time.Now().Add(-61 * 24 * time.Hour), time.Now().Add(10 * time.Minute)} {
		r := f.send(webhook.EventAdminBootstrap, envelope(webhook.EventAdminBootstrap, fmt.Sprintf("ev-f%d", i), at, subject), keyIntegration)
		if r.HTTPStatus != http.StatusOK || r.Receipt != "stale" {
			t.Fatalf("out-of-bound bootstrap %d: %+v", i, r)
		}
	}
	if f.text(tA, `SELECT coalesce(tenant_role,'staff') FROM users WHERE tenant_id=$1 AND id=$2`, tA, u) != "staff" {
		t.Fatal("stale bootstrap promoted the user")
	}
	if r := f.send(webhook.EventAdminBootstrap, envelope(webhook.EventAdminBootstrap, "ev-f-now", time.Now(), subject), keyIntegration); r.Receipt != "applied" {
		t.Fatalf("fresh bootstrap: %+v", r)
	}
}

func TestAdminBootstrapLocksActiveAdminsFirstLikeUsersUpdateSoConcurrentDemotionDoesNotDeadlock(t *testing.T) {
	f := newFixture(t)
	ctx := context.Background()
	tA := f.tenant("org-a")
	a1 := f.user(tA, "lo-1", "admin")
	a2 := f.user(tA, "lo-2", "admin")
	staff := f.user(tA, "lo-3", "staff")

	tx, err := f.db.Owner.Begin(ctx)
	must(t, err)
	defer func() { _ = tx.Rollback(ctx) }()
	_, err = tx.Exec(ctx, `SELECT set_config('app.tenant_id', $1, true)`, tA.String())
	must(t, err)
	lock := func(id uuid.UUID) error {
		_, err := tx.Exec(ctx, `SELECT id FROM users WHERE tenant_id=$1 AND id=$2 FOR NO KEY UPDATE`, tA, id)
		return err
	}
	must(t, lock(a1))

	body := envelope(webhook.EventAdminBootstrap, "ev-lo", time.Now(), `{"app":{"slug":"palemo"},"admins":[
		{"id":"lo-3","name":"S","email":"s@example.com","organization":{"id":"org-a"}},
		{"id":"lo-2","name":"B","email":"b@example.com","organization":{"id":"org-a"}},
		{"id":"lo-1","name":"A","email":"a@example.com","organization":{"id":"org-a"}}]}`)
	type result struct {
		r   webhook.Response
		err error
	}
	done := make(chan result, 1)
	go func() {
		r, err := f.svc.Handle(ctx, webhook.Request{Event: webhook.EventAdminBootstrap, Delivery: "d-lo",
			Signature: webhook.Sign([]byte(keyIntegration), body), Body: body})
		done <- result{r, err}
	}()
	for deadline := time.Now().Add(5 * time.Second); ; {
		select {
		case res := <-done:
			t.Fatalf("bootstrap finished while an admin lock was held: %+v %v", res.r, res.err)
		default:
		}
		var tupleLockWaitersOnUsers int64
		must(t, f.db.Owner.QueryRow(ctx, `SELECT count(*) FROM pg_locks l JOIN pg_database d ON d.oid = l.database
			WHERE d.datname = current_database() AND l.locktype = 'tuple' AND l.relation = 'users'::regclass`).Scan(&tupleLockWaitersOnUsers))
		if tupleLockWaitersOnUsers > 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("bootstrap never blocked on the held admin lock")
		}
		time.Sleep(10 * time.Millisecond)
	}
	_, err = tx.Exec(ctx, `SET LOCAL lock_timeout = '5s'`)
	must(t, err)
	if err := lock(a2); err != nil {
		t.Fatalf("admin sweep after bootstrap started: %v (lock-order deadlock)", err)
	}
	must(t, tx.Commit(ctx))
	res := <-done
	if res.err != nil || res.r.Receipt != "applied" {
		t.Fatalf("bootstrap: %+v %v", res.r, res.err)
	}
	if f.text(tA, `SELECT coalesce(tenant_role,'staff') FROM users WHERE tenant_id=$1 AND id=$2`, tA, staff) != "admin" {
		t.Fatal("bootstrap did not promote the staff subject")
	}
}
