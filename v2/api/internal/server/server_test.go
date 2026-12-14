package server_test

import (
	"context"
	"encoding/json/v2"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/auth"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/health"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/testdb"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// stubAPI implements only CreateDivision; any other operation panics (the
// embedded interface is nil), which these tests never reach.
type stubAPI struct {
	gen.StrictServerInterface
	called atomic.Bool
}

func (s *stubAPI) CreateDivision(context.Context, gen.CreateDivisionRequestObject) (gen.CreateDivisionResponseObject, error) {
	s.called.Store(true)
	return nil, apperr.ErrForbidden
}

const maxBody = 4 << 10

// fixture is a test database with one tenant and an admin with a live session.
type fixture struct {
	db     *testdb.DB
	tenant uuid.UUID
	admin  uuid.UUID
	sess   *auth.Service
	cookie string // "name=value" for the admin's session
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	d := testdb.New(t)
	f := &fixture{db: d, tenant: d.SeedTenant(t, "Acme"), admin: uuid.NewV7()}
	d.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, 'admin@example.test', 'Admin', 'admin')`, f.admin, f.tenant)
		return err
	})
	f.sess = auth.NewService(d.App, auth.DefaultConfig, slog.New(slog.DiscardHandler))
	f.cookie = f.login(t, f.admin)
	return f
}

// login creates a session for user and returns the request Cookie value.
func (f *fixture) login(t *testing.T, user uuid.UUID) string {
	t.Helper()
	setCookie, err := f.sess.Login(context.Background(), httptest.NewRequest(http.MethodPost, "/", nil), f.tenant, user)
	if err != nil {
		t.Fatal(err)
	}
	c, err := http.ParseSetCookie(setCookie)
	if err != nil {
		t.Fatal(err)
	}
	return c.Name + "=" + c.Value
}

func (f *fixture) handler(t *testing.T, api gen.StrictServerInterface, o server.Options) http.Handler {
	t.Helper()
	o.Logger = slog.New(slog.DiscardHandler)
	o.DB = f.db.App
	o.MaxBodyBytes = maxBody
	o.API = api
	o.Sessions = f.sess
	o.Idempotency = &idempotency.Service{Pool: f.db.App}
	h, err := server.NewHandler(o)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func newHandler(t *testing.T) (http.Handler, *stubAPI, *health.Readiness, *fixture) {
	t.Helper()
	f := newFixture(t)
	api := &stubAPI{}
	ready := &health.Readiness{}
	h := f.handler(t, api, server.Options{Readiness: ready, TrustedOrigins: []string{"http://localhost:5173"}})
	return h, api, ready, f
}

func do(h http.Handler, r *http.Request) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

// problemOf asserts an RFC 9457 response whose request_id matches X-Request-Id.
func problemOf(t *testing.T, w *httptest.ResponseRecorder, status int, code string) httpx.Problem {
	t.Helper()
	if w.Code != status {
		t.Fatalf("status = %d, want %d; body %s", w.Code, status, w.Body)
	}
	if ct := w.Header().Get("Content-Type"); ct != httpx.ProblemContentType {
		t.Fatalf("Content-Type = %q, want %q", ct, httpx.ProblemContentType)
	}
	var p httpx.Problem
	if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
		t.Fatalf("problem body: %v (%s)", err, w.Body)
	}
	if p.Code != code {
		t.Fatalf("code = %q, want %q (%s)", p.Code, code, w.Body)
	}
	if cc := w.Header().Get("Cache-Control"); cc != "no-store" {
		t.Fatalf("Cache-Control = %q, want no-store", cc)
	}
	if rid := w.Header().Get("X-Request-Id"); rid == "" || p.RequestID != rid {
		t.Fatalf("request_id = %q, X-Request-Id = %q; want equal and non-empty", p.RequestID, rid)
	}
	return p
}

func createDivision(f *fixture, body string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "/api/v1/divisions", strings.NewReader(body))
	r.Header.Set("Cookie", f.cookie)
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Idempotency-Key", "0193f0d2-7a3c-7000-8000-000000000001")
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	return r
}

func TestProbesAndProblemResponses(t *testing.T) {
	t.Parallel()
	h, _, ready, f := newHandler(t)

	for _, path := range []string{server.LivezPath, server.ReadyzPath} {
		w := do(h, httptest.NewRequest(http.MethodGet, path, nil))
		if w.Code != http.StatusOK || strings.TrimSpace(w.Body.String()) != `{"status":"ok"}` {
			t.Fatalf("%s = %d %s", path, w.Code, w.Body)
		}
		if w.Header().Get("X-Request-Id") == "" || w.Header().Get("X-Content-Type-Options") != "nosniff" ||
			w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s headers: %v", path, w.Header())
		}
	}
	problemOf(t, do(h, httptest.NewRequest(http.MethodGet, "/health", nil)), http.StatusNotFound, httpx.CodeNotFound)

	// Shutdown begun: readyz 503, livez still 200.
	ready.SetShuttingDown()
	problemOf(t, do(h, httptest.NewRequest(http.MethodGet, server.ReadyzPath, nil)), http.StatusServiceUnavailable, health.CodeShuttingDown)
	if w := do(h, httptest.NewRequest(http.MethodGet, server.LivezPath, nil)); w.Code != http.StatusOK {
		t.Fatalf("livez during shutdown = %d", w.Code)
	}

	problemOf(t, do(h, httptest.NewRequest(http.MethodGet, "/nope", nil)), http.StatusNotFound, httpx.CodeNotFound)

	// Strict handler errors go through the single error mapping.
	problemOf(t, do(h, createDivision(f, `{"name":"Ops"}`)), http.StatusForbidden, httpx.CodeForbidden)

	// Missing required header → problem naming the parameter, no raw binder text.
	r := createDivision(f, `{"name":"Ops"}`)
	r.Header.Del("Idempotency-Key")
	p := problemOf(t, do(h, r), http.StatusBadRequest, "invalid_parameter")
	if len(p.Errors) != 1 || p.Errors[0].Field != "Idempotency-Key" {
		t.Fatalf("errors = %+v, want field Idempotency-Key", p.Errors)
	}
}

func TestOversizedBodyIs413(t *testing.T) {
	t.Parallel()
	h, api, _, f := newHandler(t)
	big := `{"name":"` + strings.Repeat("a", maxBody) + `"}`

	// Declared Content-Length over the cap: rejected before routing.
	problemOf(t, do(h, createDivision(f, big)), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)

	// Unknown length (chunked): MaxBytesReader trips while the generated handler decodes.
	r := createDivision(f, "")
	r.Body = io.NopCloser(strings.NewReader(big))
	r.ContentLength = -1
	problemOf(t, do(h, r), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)

	if api.called.Load() {
		t.Fatal("handler ran for an oversized body")
	}
}

// TestGeneratedRouteDefaultBodyLimit: generated operations without an
// explicit override are capped at httpx.DefaultMaxJSONBytes (64 KiB) even
// when the global body limit is larger (BODY-1).
func TestGeneratedRouteDefaultBodyLimit(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	api := &stubAPI{}
	o := server.Options{
		Logger: slog.New(slog.DiscardHandler), DB: f.db.App, MaxBodyBytes: 1 << 20, API: api,
		Sessions: f.sess, Idempotency: &idempotency.Service{Pool: f.db.App},
	}
	h, err := server.NewHandler(o)
	if err != nil {
		t.Fatal(err)
	}
	big := `{"name":"` + strings.Repeat("a", 70<<10) + `"}`

	problemOf(t, do(h, createDivision(f, big)), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	r := createDivision(f, "")
	r.Body = io.NopCloser(strings.NewReader(big))
	r.ContentLength = -1
	problemOf(t, do(h, r), http.StatusRequestEntityTooLarge, httpx.CodePayloadTooLarge)
	if api.called.Load() {
		t.Fatal("handler ran for a body over the 64 KiB default")
	}
	// Under the default: reaches the handler (stub answers 403).
	problemOf(t, do(h, createDivision(f, `{"name":"Ops"}`)), http.StatusForbidden, httpx.CodeForbidden)
}

func TestCrossOriginUnsafeRequestRejected(t *testing.T) {
	t.Parallel()
	h, api, _, f := newHandler(t)

	r := createDivision(f, `{"name":"Ops"}`)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	problemOf(t, do(h, r), http.StatusForbidden, httpx.CodeCrossOriginBlocked)

	r = createDivision(f, `{"name":"Ops"}`)
	r.Header.Del("Sec-Fetch-Site")
	r.Header.Set("Origin", "https://evil.example")
	problemOf(t, do(h, r), http.StatusForbidden, httpx.CodeCrossOriginBlocked)

	if api.called.Load() {
		t.Fatal("handler ran for a cross-origin request")
	}

	// Trusted dev origin passes CSRF protection and reaches the handler.
	r = createDivision(f, `{"name":"Ops"}`)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	r.Header.Set("Origin", "http://localhost:5173")
	problemOf(t, do(h, r), http.StatusForbidden, httpx.CodeForbidden)
	if !api.called.Load() {
		t.Fatal("trusted origin did not reach the handler")
	}
}

// Generated strict handlers reject mass-assignment and sloppy JSON (apicodec).
func TestGeneratedHandlerRejectsUnknownFields(t *testing.T) {
	t.Parallel()
	h, api, _, f := newHandler(t)

	p := problemOf(t, do(h, createDivision(f, `{"name":"Ops","tenant_id":"0193f0d2-7a3c-7000-8000-000000000002"}`)),
		http.StatusUnprocessableEntity, httpx.CodeValidation)
	if len(p.Errors) != 1 || p.Errors[0].Field != "tenant_id" || p.Errors[0].Code != "unknown_field" {
		t.Fatalf("errors = %+v, want tenant_id unknown_field", p.Errors)
	}
	problemOf(t, do(h, createDivision(f, `{"NAME":"Ops"}`)), http.StatusUnprocessableEntity, httpx.CodeValidation)
	problemOf(t, do(h, createDivision(f, `{"name":"a","name":"b"}`)), http.StatusBadRequest, httpx.CodeMalformedJSON)
	problemOf(t, do(h, createDivision(f, `{"name":"a"} {"name":"b"}`)), http.StatusBadRequest, httpx.CodeMalformedJSON)

	if api.called.Load() {
		t.Fatal("handler ran for a rejected body")
	}
}

// Every /api/v1 response is no-store (success too), and no CORS header is
// ever sent, even to a preflight from a trusted origin (same-origin only).
func TestAPINoStoreAndNoCORS(t *testing.T) {
	t.Parallel()
	h, _, _, f := newHandler(t)

	r := httptest.NewRequest(http.MethodOptions, "/api/v1/divisions", nil)
	r.Header.Set("Origin", "http://localhost:5173")
	r.Header.Set("Access-Control-Request-Method", "POST")
	for _, w := range []*httptest.ResponseRecorder{
		do(h, r),
		do(h, httptest.NewRequest(http.MethodGet, "/api/v1/nope", nil)),
		do(h, createDivision(f, `{"name":"Ops"}`)),
	} {
		if cc := w.Header().Get("Cache-Control"); cc != "no-store" {
			t.Errorf("status %d: Cache-Control = %q, want no-store", w.Code, cc)
		}
		for k := range w.Header() {
			if strings.HasPrefix(k, "Access-Control-") {
				t.Errorf("status %d: unexpected CORS header %s", w.Code, k)
			}
		}
	}
}

// A handler that outlives the request deadline gets a 503 timeout problem
// with Retry-After (context.DeadlineExceeded mapping).
func TestHandlerDeadline(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, &slowAPI{}, server.Options{HandlerTimeout: 200 * time.Millisecond})
	r := httptest.NewRequest(http.MethodGet, "/api/v1/divisions", nil)
	r.Header.Set("Cookie", f.cookie)
	w := do(h, r)
	problemOf(t, w, http.StatusServiceUnavailable, httpx.CodeTimeout)
	if w.Header().Get("Retry-After") == "" {
		t.Fatal("Retry-After missing")
	}
}

type slowAPI struct{ gen.StrictServerInterface }

func (slowAPI) ListDivisions(ctx context.Context, _ gen.ListDivisionsRequestObject) (gen.ListDivisionsResponseObject, error) {
	<-ctx.Done() // a DB call would return the context error the same way
	return nil, ctx.Err()
}
