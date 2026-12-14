package ratelimit_test

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/ratelimit"
)

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) add(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

// TestLoginRateLimit: the 11th login attempt per IP in a minute gets 429
// rate_limited + Retry-After; other IPs and the next window are unaffected.
func TestLoginRateLimit(t *testing.T) {
	t.Parallel()
	clk := &clock{t: time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)}
	lim := ratelimit.New(ratelimit.Options{Now: clk.now})
	h := ratelimit.Middleware(lim, ratelimit.Login, ratelimit.ByIP(clientip.New(nil)))(
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	do := func(ip string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/dev-login", nil)
		r.RemoteAddr = ip + ":5000"
		r.Header.Set("X-Forwarded-For", "192.0.2.99") // untrusted peer: ignored
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}

	for i := range 10 {
		w := do("203.0.113.1")
		if w.Code != http.StatusNoContent {
			t.Fatalf("attempt %d: status %d", i+1, w.Code)
		}
		if want := "login;a=" + strconv.Itoa(9-i) + ";w=60"; w.Header().Get("RateLimit") != want {
			t.Fatalf("RateLimit = %q, want %q", w.Header().Get("RateLimit"), want)
		}
		if w.Header().Get("RateLimit-Policy") != "login;q=10;w=60" {
			t.Fatalf("RateLimit-Policy = %q", w.Header().Get("RateLimit-Policy"))
		}
	}
	clk.add(15 * time.Second)
	w := do("203.0.113.1")
	if w.Code != http.StatusTooManyRequests || !strings.Contains(w.Body.String(), `"code":"rate_limited"`) ||
		w.Header().Get("Content-Type") != "application/problem+json" {
		t.Fatalf("11th attempt: %d %s", w.Code, w.Body)
	}
	if ra := w.Header().Get("Retry-After"); ra != "45" {
		t.Fatalf("Retry-After = %q, want 45", ra)
	}
	if do("203.0.113.2").Code != http.StatusNoContent {
		t.Fatal("other IP limited")
	}
	clk.add(45 * time.Second)
	if do("203.0.113.1").Code != http.StatusNoContent {
		t.Fatal("not reset after window")
	}
}

// TestBoundedMemory: a key flood cannot grow the limiter past MaxKeys.
func TestBoundedMemory(t *testing.T) {
	t.Parallel()
	lim := ratelimit.New(ratelimit.Options{MaxKeys: 100})
	for i := range 10_000 {
		lim.Allow(ratelimit.Login, strconv.Itoa(i))
	}
	if n := lim.Len(); n > 100 {
		t.Fatalf("Len = %d, want <= 100", n)
	}
}

// TestAtCapExpiryAndEviction: expired windows are dropped per their own
// policy window, and at the cap the soonest-expiring entry is evicted while
// live, longer counters keep their state.
func TestAtCapExpiryAndEviction(t *testing.T) {
	t.Parallel()
	clk := &clock{t: time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)}
	lim := ratelimit.New(ratelimit.Options{MaxKeys: 3, Now: clk.now})
	short := ratelimit.Policy{Name: "short", Quota: 1, Window: 10 * time.Second}
	long := ratelimit.Policy{Name: "long", Quota: 1, Window: time.Hour}

	if !lim.Allow(long, "victim").Allowed || lim.Allow(long, "victim").Allowed {
		t.Fatal("long policy: want 1 allowed then limited")
	}
	clk.add(time.Second)
	lim.Allow(short, "a")
	lim.Allow(short, "b")
	if lim.Len() != 3 {
		t.Fatalf("Len = %d, want 3", lim.Len())
	}
	// At the cap: a new key evicts the soonest-expiring entry ("a"), not the
	// long-lived exhausted counter.
	lim.Allow(short, "c")
	if lim.Len() != 3 {
		t.Fatalf("Len = %d, want 3 at cap", lim.Len())
	}
	if _, exhausted := lim.Exhausted(long, "victim"); !exhausted {
		t.Fatal("exhausted long counter was evicted at the cap")
	}
	if _, exhausted := lim.Exhausted(short, "a"); exhausted {
		t.Fatal("soonest-expiring entry was not evicted")
	}
	// Short windows expire on their own window, not a global bound.
	clk.add(11 * time.Second)
	lim.Allow(short, "d")
	if lim.Len() != 2 { // victim + d
		t.Fatalf("Len = %d after short windows expired, want 2", lim.Len())
	}
	if lim.Allow(long, "victim").Allowed {
		t.Fatal("long counter reset early")
	}
}

// BenchmarkAllowAtCap: a full limiter fed new keys must stay O(log n), not
// scan the map on every call (PERF-3).
func BenchmarkAllowAtCap(b *testing.B) {
	const capKeys = 100_000
	lim := ratelimit.New(ratelimit.Options{MaxKeys: capKeys})
	for i := range capKeys {
		lim.Allow(ratelimit.Unauthenticated, "seed"+strconv.Itoa(i))
	}
	for i := 0; b.Loop(); i++ {
		lim.Allow(ratelimit.Unauthenticated, "flood"+strconv.Itoa(i))
	}
}

func BenchmarkAllowBelowCap(b *testing.B) {
	lim := ratelimit.New(ratelimit.Options{})
	for i := 0; b.Loop(); i++ {
		lim.Allow(ratelimit.Default, "actor"+strconv.Itoa(i%1000))
	}
}
