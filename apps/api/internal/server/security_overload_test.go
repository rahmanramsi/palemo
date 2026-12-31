package server_test

import (
	"context"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/api/internal/api/handlers"
	"github.com/palemo/palemo/api/internal/auth"
	"github.com/palemo/palemo/api/internal/idempotency"
	"github.com/palemo/palemo/api/internal/platform/db"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
	"github.com/palemo/palemo/api/internal/server"
)

func (f *fixture) handlerOnPool(t *testing.T, pool *pgxpool.Pool) http.Handler {
	t.Helper()
	quiet := slog.New(slog.DiscardHandler)
	sessions := auth.NewService(pool, auth.DefaultConfig, quiet)
	h, err := server.NewHandler(server.Options{Logger: quiet, DB: pool, MaxBodyBytes: maxBody, Sessions: sessions,
		Idempotency: &idempotency.Service{Pool: pool}, API: handlers.New(&handlers.Deps{Pool: pool, Logger: quiet, Sessions: sessions})})
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func wantRetryLater(t *testing.T, what string, w *httptest.ResponseRecorder) httpx.Problem {
	t.Helper()
	if w.Header().Get("Retry-After") == "" {
		t.Errorf("%s: no Retry-After on %d %s", what, w.Code, w.Body)
	}
	return problemOf(t, w, http.StatusServiceUnavailable, httpx.CodeUnavailable)
}

func TestRequestsAreRefusedSoonWhenTheDatabasePoolIsBusy(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	pool, err := db.NewPool(t.Context(), db.PoolConfig{URL: f.db.AppURL(), MaxConns: 1})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	h := f.handlerOnPool(t, pool)
	mustStatus(t, do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")), http.StatusOK)
	busy, err := pool.Acquire(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	const crowd, mayWait = 120, 50
	var atOnce atomic.Int32
	var all sync.WaitGroup
	for range crowd {
		all.Go(func() {
			began := time.Now()
			w := do(h, req(http.MethodGet, "/api/v1/me", f.cookie, ""))
			took := time.Since(began)
			wantRetryLater(t, "busy pool", w)
			if took > 4*time.Second {
				t.Errorf("a refused request waited %v", took)
			}
			if took < time.Second {
				atOnce.Add(1)
			}
		})
	}
	all.Wait()
	if n := atOnce.Load(); n < crowd-mayWait {
		t.Errorf("%d of %d requests were refused at once, want at least %d", n, crowd, crowd-mayWait)
	}
	busy.Release()
	mustStatus(t, do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")), http.StatusOK)
}

func TestARequestWritesTheSessionOnlyWhenItsLastUseIsOld(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	config, err := pgxpool.ParseConfig(f.db.AppURL())
	if err != nil {
		t.Fatal(err)
	}
	statements := &statementRecorder{}
	config.ConnConfig.Tracer = statements
	pool, err := pgxpool.NewWithConfig(t.Context(), config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	h := f.handlerOnPool(t, pool)
	writes := func() int {
		before := statements.count("UPDATE sessions")
		mustStatus(t, do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")), http.StatusOK)
		return statements.count("UPDATE sessions") - before
	}
	if n := writes(); n != 0 {
		t.Errorf("a session used just now was written %d times", n)
	}
	f.exec(t, f.tenant, `UPDATE sessions SET last_seen_at = now() - interval '2 minutes', idle_expires_at = now() + interval '1 minute'`)
	if n := writes(); n != 1 {
		t.Errorf("a session last used two minutes ago was written %d times, want 1", n)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM sessions WHERE last_seen_at > now() - interval '30 seconds' AND idle_expires_at > now() + interval '30 minutes'`); n != 1 {
		t.Error("using the session did not extend it")
	}
}

type statementRecorder struct {
	mu   sync.Mutex
	seen []string
}

func (s *statementRecorder) add(sql string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.seen = append(s.seen, sql)
}

func (s *statementRecorder) count(part string) (n int) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, sql := range s.seen {
		if strings.Contains(sql, part) {
			n++
		}
	}
	return n
}

func (s *statementRecorder) TraceQueryStart(ctx context.Context, _ *pgx.Conn, d pgx.TraceQueryStartData) context.Context {
	s.add(d.SQL)
	return ctx
}
func (*statementRecorder) TraceQueryEnd(context.Context, *pgx.Conn, pgx.TraceQueryEndData) {}
func (s *statementRecorder) TraceBatchStart(ctx context.Context, _ *pgx.Conn, _ pgx.TraceBatchStartData) context.Context {
	return ctx
}
func (s *statementRecorder) TraceBatchQuery(_ context.Context, _ *pgx.Conn, d pgx.TraceBatchQueryData) {
	s.add(d.SQL)
}
func (*statementRecorder) TraceBatchEnd(context.Context, *pgx.Conn, pgx.TraceBatchEndData) {}

type cuttableDatabase struct {
	listener net.Listener
	target   string
	mu       sync.Mutex
	open     []net.Conn
	refuse   bool
	cutOn    string
}

func newCuttableDatabase(t *testing.T, appURL string) (*cuttableDatabase, string) {
	t.Helper()
	u, err := url.Parse(appURL)
	if err != nil {
		t.Fatal(err)
	}
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	c := &cuttableDatabase{listener: l, target: u.Host}
	t.Cleanup(func() { _ = l.Close(); c.cut() })
	go c.serve()
	u.Host = l.Addr().String()
	return c, u.String()
}

func (c *cuttableDatabase) serve() {
	for {
		client, err := c.listener.Accept()
		if err != nil {
			return
		}
		c.mu.Lock()
		refused := c.refuse
		c.mu.Unlock()
		if refused {
			_ = client.Close()
			continue
		}
		upstream, err := net.Dial("tcp", c.target)
		if err != nil {
			_ = client.Close()
			continue
		}
		c.mu.Lock()
		c.open = append(c.open, client, upstream)
		c.mu.Unlock()
		go func() { _, _ = io.Copy(client, upstream); _ = client.Close() }()
		go c.forward(client, upstream)
	}
}

func (c *cuttableDatabase) forward(client, upstream net.Conn) {
	defer func() { _ = upstream.Close() }()
	buffer := make([]byte, 64<<10)
	for {
		n, err := client.Read(buffer)
		if err != nil {
			return
		}
		c.mu.Lock()
		cutNow := c.cutOn != "" && strings.Contains(strings.ToLower(string(buffer[:n])), c.cutOn)
		c.mu.Unlock()
		if cutNow {
			_ = client.Close()
			return
		}
		if _, err := upstream.Write(buffer[:n]); err != nil {
			return
		}
	}
}

func (c *cuttableDatabase) cut() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.refuse = true
	for _, x := range c.open {
		_ = x.Close()
	}
	c.open = nil
}

func (c *cuttableDatabase) set(change func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	change()
}

func TestALostDatabaseAnswersServiceUnavailable(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	proxy, through := newCuttableDatabase(t, f.db.AppURL())
	pool, err := db.NewPool(t.Context(), db.PoolConfig{URL: through, MaxConns: 2})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	h := f.handlerOnPool(t, pool)
	create := func(key, name string) *http.Request {
		r := req(http.MethodPost, "/api/v1/divisions", f.cookie, `{"name":"`+name+`"}`)
		r.Header.Set("Idempotency-Key", key)
		return r
	}
	mustStatus(t, do(h, create("before-outage", "Before")), http.StatusCreated)

	proxy.set(func() { proxy.cutOn = "insert into divisions" })
	wantRetryLater(t, "connection lost in a statement", do(h, create("in-statement", "Statement")))
	proxy.set(func() { proxy.cutOn = "commit" })
	unsure := wantRetryLater(t, "connection lost in COMMIT", do(h, create("while-saving", "Second")))
	if !strings.Contains(unsure.Detail, "Idempotency-Key") {
		t.Errorf("an unknown result does not say how to repeat safely: %q", unsure.Detail)
	}
	proxy.set(func() { proxy.cutOn = "" })
	for range 2 {
		mustStatus(t, do(h, create("while-saving", "Second")), http.StatusCreated)
	}
	if n := f.countRows(t, f.tenant, `SELECT count(*) FROM divisions WHERE name = 'Second'`); n != 1 {
		t.Errorf("divisions after repeating with the same key = %d, want 1", n)
	}

	proxy.cut()
	for _, r := range []*http.Request{req(http.MethodGet, "/api/v1/me", f.cookie, ""), create("in-outage", "Outage")} {
		wantRetryLater(t, "database gone", do(h, r))
	}
	proxy.set(func() { proxy.refuse = false })
	mustStatus(t, do(h, req(http.MethodGet, "/api/v1/me", f.cookie, "")), http.StatusOK)
}

type loginRoutes struct {
	server.EcopaRoutes
	fail bool
}

func (l *loginRoutes) EcopaLoginRedirect(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Location", "https://sso.example.test/authorize")
	w.WriteHeader(http.StatusFound)
}

func (l *loginRoutes) EcopaLoginCallback(w http.ResponseWriter, _ *http.Request) {
	w.Header().Set("Location", "/")
	if l.fail {
		w.Header().Set("Location", handlers.LoginErrorLocation+"ecopa_state_invalid")
	}
	w.WriteHeader(http.StatusFound)
}

func TestAWholeOfficeCanSignInFromOneAddressButFailuresStayLimited(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	routes := &loginRoutes{}
	h := f.handler(t, handlers.New(f.deps()), server.Options{Limiter: ratelimit.New(ratelimit.Options{}), EcopaRoot: routes})
	visit := func(path, ip string) *httptest.ResponseRecorder {
		r := req(http.MethodGet, path, "", "")
		r.RemoteAddr = ip + ":4000"
		return do(h, r)
	}
	const office = "203.0.113.40"
	for i := range 200 {
		for _, path := range []string{server.EcopaRedirectPath, server.EcopaCallbackPath} {
			if w := visit(path, office); w.Code != http.StatusFound {
				t.Fatalf("sign-in %d at %s = %d %s", i+1, path, w.Code, w.Body)
			}
		}
	}
	routes.fail = true
	for i := range ratelimit.SSOFailure.Quota {
		if w := visit(server.EcopaCallbackPath, "203.0.113.41"); w.Code != http.StatusFound {
			t.Fatalf("failed sign-in %d = %d", i+1, w.Code)
		}
	}
	refused := visit(server.EcopaCallbackPath, "203.0.113.41")
	problemOf(t, refused, http.StatusTooManyRequests, httpx.CodeRateLimited)
	if refused.Header().Get("Retry-After") == "" {
		t.Error("the refusal has no Retry-After")
	}
	routes.fail = false
	if w := visit(server.EcopaCallbackPath, "203.0.113.42"); w.Code != http.StatusFound {
		t.Errorf("another address = %d", w.Code)
	}
}

func TestOneSearchOnTheBoardCountsOnce(t *testing.T) {
	t.Parallel()
	f := newFixture(t)
	h := f.handler(t, handlers.New(f.deps()), server.Options{Limiter: ratelimit.New(ratelimit.Options{})})
	div := f.seedDivision(t, f.tenant, "A").String()
	lanes := []string{"backlog", "todo", "in_progress", "blocked", "review", "done"}
	policy := func(q, lane string) (int, string) {
		w := do(h, req(http.MethodGet, "/api/v1/tasks?division_id="+div+"&status="+lane+"&q="+url.QueryEscape(q), f.cookie, ""))
		name, _, _ := strings.Cut(w.Header().Get("RateLimit-Policy"), ";")
		return w.Code, name
	}
	for i := range 40 {
		q := "find " + strings.Repeat("x", i+1)
		for lane, status := range lanes {
			code, name := policy(q, status)
			want := "default"
			if lane == 0 {
				want = "search"
			}
			if code != http.StatusOK || name != want {
				t.Fatalf("search %d, lane %s = %d in class %q, want 200 in %q", i+1, status, code, name, want)
			}
		}
	}
	if _, name := policy("  FIND   x ", "todo"); name != "default" {
		t.Errorf("the same text in other case and spacing is limited as %q", name)
	}
	refused := 0
	for i := range ratelimit.Search.Quota {
		if code, _ := policy("other "+strings.Repeat("y", i%90+1)+strings.Repeat("z", i/90), "todo"); code == http.StatusTooManyRequests {
			refused++
		}
	}
	if refused != 40 {
		t.Errorf("%d different texts were refused, want 40: 40 of %d were already used", refused, ratelimit.Search.Quota)
	}
}
