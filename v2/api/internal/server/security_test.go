package server_test

import (
	"context"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/oapi-codegen/nullable"

	"github.com/palemo/palemo/v2/api/internal/api/gen"
	"github.com/palemo/palemo/v2/api/internal/api/handlers"
	"github.com/palemo/palemo/v2/api/internal/audit"
	"github.com/palemo/palemo/v2/api/internal/idempotency"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/server"
)

// Core security tests (PLAN §7) through the production composition
// (handlers.New + server.NewHandler) against Postgres as the runtime role.

func (f *fixture) addUser(t *testing.T, tenant uuid.UUID, email, role string) uuid.UUID {
	t.Helper()
	id := uuid.NewV7()
	f.db.Seed(t, tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `INSERT INTO users (id, tenant_id, email, display_name, role) VALUES ($1, $2, $3, 'U', $4)`, id, tenant, email, role)
		return err
	})
	return id
}

func (f *fixture) deps() *handlers.Deps {
	return &handlers.Deps{Pool: f.db.App, Config: &config.Config{Env: config.EnvTest}, Sessions: f.sess,
		Idempotency: &idempotency.Service{Pool: f.db.App}}
}

func req(method, path, cookie, body string) *http.Request {
	var r *http.Request
	if body == "" {
		r = httptest.NewRequest(method, path, nil)
	} else {
		r = httptest.NewRequest(method, path, strings.NewReader(body))
		r.Header.Set("Content-Type", "application/json")
	}
	r.Header.Set("Sec-Fetch-Site", "same-origin")
	if cookie != "" {
		r.Header.Set("Cookie", cookie)
	}
	return r
}

func TestSessionRequiredAndRevocation(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})

	// No session, malformed and unknown tokens → 401.
	for _, c := range []string{"", "__Host-palemo_session=garbage", "__Host-palemo_session=" + strings.Repeat("A", 43)} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", c, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
	}
	if w := do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")); w.Code != http.StatusOK {
		t.Fatalf("GET /me with session = %d %s", w.Code, w.Body)
	}

	// Logout revokes the current session only; logout-all revokes the rest.
	other := f.login(t, f.admin)
	if w := do(h, req(http.MethodPost, "/api/v1/auth/logout", f.cookie, "")); w.Code != http.StatusNoContent ||
		!strings.Contains(w.Header().Get("Set-Cookie"), "Max-Age=0") {
		t.Fatalf("logout = %d, Set-Cookie %q", w.Code, w.Header().Get("Set-Cookie"))
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
	if w := do(h, req(http.MethodGet, "/api/v1/me", other, "")); w.Code != http.StatusOK {
		t.Fatalf("other session after logout = %d", w.Code)
	}
	third := f.login(t, f.admin)
	if w := do(h, req(http.MethodPost, "/api/v1/auth/logout-all", other, "")); w.Code != http.StatusNoContent {
		t.Fatalf("logout-all = %d %s", w.Code, w.Body)
	}
	for _, c := range []string{other, third} {
		problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", c, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
	}

	// Idle-expired session → 401.
	idle := f.login(t, f.admin)
	if _, err := f.db.Owner.Exec(context.Background(), `UPDATE sessions SET idle_expires_at = now() - interval '1 second' WHERE revoked_at IS NULL`); err != nil {
		t.Fatal(err)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", idle, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)

	// Deactivated user → 401 immediately (status read from the DB per request).
	live := f.login(t, f.admin)
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		_, err := tx.Exec(context.Background(), `UPDATE users SET deactivated_at = now() WHERE id = $1`, f.admin)
		return err
	})
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", live, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
}

// Ecopa server-to-server routes answer an exhausted limit with 503 +
// Retry-After, never 429: Ecopa treats every 4xx as a permanent rejection
// and would drop the webhook or logout delivery (review w5).
func TestEcopaServerToServerLimitIsRetryable(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{Limiter: ratelimit.New(ratelimit.Options{})})
	for _, c := range []struct {
		path  string
		quota int
	}{{"/webhooks/ecopa", ratelimit.Webhook.Quota}, {"/oidc/backchannel-logout", ratelimit.OIDCLogout.Quota}} {
		post := func() *httptest.ResponseRecorder {
			r := req(http.MethodPost, c.path, "", "")
			r.RemoteAddr = "203.0.113.9:4000"
			return do(h, r)
		}
		for range c.quota {
			post()
		}
		w := post()
		if w.Code != http.StatusServiceUnavailable || w.Header().Get("Retry-After") == "" {
			t.Fatalf("%s over quota = %d (Retry-After %q), want 503", c.path, w.Code, w.Header().Get("Retry-After"))
		}
	}
}

// Failed session resolutions are rate limited per IP (no unlimited token
// probing); a valid session is unaffected, from another IP or the same one.
func TestUnauthenticatedRateLimit(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{Limiter: ratelimit.New(ratelimit.Options{})})
	probe := func(cookie, ip string) *httptest.ResponseRecorder {
		r := req(http.MethodGet, "/api/v1/me", cookie, "")
		r.RemoteAddr = ip + ":4000"
		return do(h, r)
	}
	bad := "__Host-palemo_session=" + strings.Repeat("B", 43)
	for i := range ratelimit.Unauthenticated.Quota {
		if w := probe(bad, "198.51.100.7"); w.Code != http.StatusUnauthorized {
			t.Fatalf("probe %d = %d", i+1, w.Code)
		}
	}
	problemOf(t, probe(bad, "198.51.100.7"), http.StatusTooManyRequests, httpx.CodeRateLimited)
	problemOf(t, probe("", "198.51.100.7"), http.StatusTooManyRequests, httpx.CodeRateLimited) // no cookie: refused before lookup
	if r := probe(f.cookie, "198.51.100.8"); r.Code != http.StatusOK {
		t.Fatalf("other IP with a session = %d", r.Code)
	}
	// Same IP (office NAT): a valid session is never throttled by other
	// clients' failures.
	if r := probe(f.cookie, "198.51.100.7"); r.Code != http.StatusOK {
		t.Fatalf("valid session behind the exhausted IP = %d", r.Code)
	}
}

func TestAdminOnlyAndCrossTenant(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{})
	staff := f.addUser(t, f.tenant, "staff@example.test", "staff")
	staffCookie := f.login(t, staff)
	otherTenant := f.db.SeedTenant(t, "Other")
	foreign := f.addUser(t, otherTenant, "x@example.test", "admin")

	// Role not entitled → 403 (decided before the handler).
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/users", staffCookie, "")), http.StatusForbidden, httpx.CodeForbidden)
	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/users/"+f.admin.String()+"/sessions", staffCookie, "")), http.StatusForbidden, httpx.CodeForbidden)
	r := req(http.MethodPatch, "/api/v1/tenant", staffCookie, `{"name":"X"}`)
	r.Header.Set("If-Match", `"1"`)
	problemOf(t, do(h, r), http.StatusForbidden, httpx.CodeForbidden)
	if w := do(h, req(http.MethodGet, "/api/v1/users", f.cookie, "")); w.Code == http.StatusForbidden || w.Code == http.StatusUnauthorized {
		t.Fatalf("admin GET /users = %d", w.Code)
	}

	// Another tenant's user → 404.
	problemOf(t, do(h, req(http.MethodDelete, "/api/v1/users/"+foreign.String()+"/sessions", f.cookie, "")), http.StatusNotFound, httpx.CodeNotFound)

	// Admin revokes the staff user's sessions: 204, staff signed out, audited.
	w := do(h, req(http.MethodDelete, "/api/v1/users/"+staff.String()+"/sessions", f.cookie, ""))
	if w.Code != http.StatusNoContent {
		t.Fatalf("revoke = %d %s", w.Code, w.Body)
	}
	problemOf(t, do(h, req(http.MethodGet, "/api/v1/me", staffCookie, "")), http.StatusUnauthorized, httpx.CodeUnauthenticated)
	var actor uuid.UUID
	var rid string
	f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
		return tx.QueryRow(context.Background(),
			`SELECT actor_id, request_id FROM audit_events WHERE action = 'user.sessions_revoked' AND entity_id = $1`, staff).Scan(&actor, &rid)
	})
	if actor != f.admin || rid == "" || rid != w.Header().Get("X-Request-Id") {
		t.Fatalf("audit actor %s request_id %q, want %s / %q", actor, rid, f.admin, w.Header().Get("X-Request-Id"))
	}
}

// idemAPI implements CreateDivision with a real mutation + audit through
// Deps.InTx, so the idempotency middleware's transaction is exercised.
type idemAPI struct {
	*handlers.API
	deps  *handlers.Deps
	calls atomic.Int32
	gate  chan struct{} // when non-nil, the handler waits on it after inserting
}

func (a *idemAPI) CreateDivision(ctx context.Context, r gen.CreateDivisionRequestObject) (gen.CreateDivisionResponseObject, error) {
	a.calls.Add(1)
	tenant, _ := reqctx.TenantID(ctx)
	var row q.CreateDivisionRow
	err := a.deps.InTx(ctx, func(tx pgx.Tx) (err error) {
		row, err = q.New(tx).CreateDivision(ctx, q.CreateDivisionParams{TenantID: tenant, Name: r.Body.Name, Vision: pgtype.Text{}})
		if err != nil {
			return err
		}
		if a.gate != nil {
			<-a.gate
		}
		return audit.Record(ctx, tx, audit.Event{Action: "division.create", EntityType: "division", EntityID: row.ID,
			After: audit.Fields{"name": row.Name}})
	})
	if err != nil {
		return nil, err
	}
	if r.Body.Name == "fail" {
		return nil, apperr.ErrConflict
	}
	return gen.CreateDivision201JSONResponse{
		Body: gen.Division{Id: row.ID, Name: row.Name, Version: row.Version, Supervisors: []gen.UserSummary{},
			Vision: nullable.NewNullNullable[string](), Mission: nullable.NewNullNullable[string](),
			CreatedAt: row.CreatedAt.Time, UpdatedAt: row.UpdatedAt.Time},
		Headers: gen.CreateDivision201ResponseHeaders{ETag: handlers.ETag(row.Version),
			Location: "/api/v1/divisions/" + row.ID.String(), XRequestId: reqctx.RequestID(ctx)},
	}, nil
}

func TestIdempotency(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	// Short lock_timeout so the "still processing" case answers quickly.
	pc, err := pgxpool.ParseConfig(f.db.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	pc.ConnConfig.RuntimeParams["lock_timeout"] = "300"
	pool, err := pgxpool.NewWithConfig(context.Background(), pc)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	d := f.deps()
	d.Pool = pool
	d.Idempotency = &idempotency.Service{Pool: pool}
	api := &idemAPI{API: handlers.New(d), deps: d}
	h, err := server.NewHandler(server.Options{Logger: slog.New(slog.DiscardHandler), MaxBodyBytes: maxBody, DB: pool, API: api, Sessions: f.sess, Idempotency: d.Idempotency})
	if err != nil {
		t.Fatal(err)
	}
	create := func(key, body string) *httptest.ResponseRecorder {
		r := req(http.MethodPost, "/api/v1/divisions", f.cookie, body)
		r.Header.Set("Idempotency-Key", key)
		return do(h, r)
	}
	count := func() (n int) {
		f.db.Seed(t, f.tenant, func(tx pgx.Tx) error {
			return tx.QueryRow(context.Background(), `SELECT count(*) FROM divisions`).Scan(&n)
		})
		return n
	}

	// Replay → the stored response; the mutation ran once.
	first := create("key-00000001", `{"name":"Ops"}`)
	if first.Code != http.StatusCreated {
		t.Fatalf("create = %d %s", first.Code, first.Body)
	}
	again := create("key-00000001", `{"name":"Ops"}`)
	if again.Code != http.StatusCreated || again.Body.String() != first.Body.String() ||
		again.Header().Get("Location") != first.Header().Get("Location") || again.Header().Get("ETag") != first.Header().Get("ETag") {
		t.Fatalf("replay = %d %s %v, want %s", again.Code, again.Body, again.Header(), first.Body)
	}
	if api.calls.Load() != 1 || count() != 1 {
		t.Fatalf("handler calls = %d, divisions = %d; want 1, 1", api.calls.Load(), count())
	}

	// Keys outside the contract (8..255 printable ASCII) → 400
	// invalid_parameter naming the header, before any database work (no 500,
	// no handler call).
	for _, bad := range []string{"a", "short12", strings.Repeat("k", 256), "has space1", "nonascii\u00e9x"} {
		w := create(bad, `{"name":"Bad key"}`)
		problemOf(t, w, http.StatusBadRequest, httpx.CodeInvalidParameter)
		if !strings.Contains(w.Body.String(), `"field":"Idempotency-Key"`) {
			t.Fatalf("bad key %q: %s", bad, w.Body)
		}
	}
	if api.calls.Load() != 1 {
		t.Fatalf("handler ran for an invalid key: calls = %d", api.calls.Load())
	}

	// Same key, different payload → 422 idempotency_key_reused.
	problemOf(t, create("key-00000001", `{"name":"Other"}`), http.StatusUnprocessableEntity, idempotency.CodeKeyReused)

	// Keys are scoped per actor: another user may use the same key.
	other := f.addUser(t, f.tenant, "admin2@example.test", "admin")
	r := req(http.MethodPost, "/api/v1/divisions", f.login(t, other), `{"name":"Ops 2"}`)
	r.Header.Set("Idempotency-Key", "key-00000001")
	if w := do(h, r); w.Code != http.StatusCreated || w.Body.String() == first.Body.String() {
		t.Fatalf("other actor same key = %d %s", w.Code, w.Body)
	}

	// Handler error → rolled back, nothing stored: the key is reusable.
	problemOf(t, create("key-00000002", `{"name":"fail"}`), http.StatusConflict, httpx.CodeConflict)
	if n := count(); n != 2 {
		t.Fatalf("divisions after failed create = %d, want 2 (rolled back)", n)
	}

	// Still processing in another transaction → 409 idempotency_in_progress.
	api.gate = make(chan struct{})
	var wg sync.WaitGroup
	var slow *httptest.ResponseRecorder
	wg.Go(func() { slow = create("key-00000003", `{"name":"Slow"}`) })
	deadline := time.Now().Add(5 * time.Second)
	for api.calls.Load() < 5 && time.Now().Before(deadline) { // 3 above + other actor + this one
		time.Sleep(10 * time.Millisecond)
	}
	problemOf(t, create("key-00000003", `{"name":"Slow"}`), http.StatusConflict, idempotency.CodeInProgress)
	close(api.gate)
	wg.Wait()
	if slow.Code != http.StatusCreated {
		t.Fatalf("slow create = %d %s", slow.Code, slow.Body)
	}
}
