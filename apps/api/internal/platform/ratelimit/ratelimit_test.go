package ratelimit_test

import (
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/palemo/palemo/api/internal/platform/clientip"
	"github.com/palemo/palemo/api/internal/platform/ratelimit"
)

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time      { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) add(d time.Duration) { c.mu.Lock(); c.t = c.t.Add(d); c.mu.Unlock() }

func TestLoginEleventhAttemptPerIPGets429OtherIPsAndNextWindowUnaffected(t *testing.T) {
	t.Parallel()
	clk := &clock{t: time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)}
	lim := ratelimit.New(ratelimit.Options{Now: clk.now})
	h := ratelimit.Middleware(lim, ratelimit.Login, ratelimit.ByIP(clientip.New(nil)))(
		http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) }))
	do := func(ip string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/v1/auth/dev-login", nil)
		r.RemoteAddr = ip + ":5000"
		untrustedPeerForwardedFor := "192.0.2.99"
		r.Header.Set("X-Forwarded-For", untrustedPeerForwardedFor)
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

func TestKeyFloodCannotGrowPastMaxKeys(t *testing.T) {
	t.Parallel()
	lim := ratelimit.New(ratelimit.Options{MaxKeys: 100})
	for i := range 10_000 {
		lim.Allow(ratelimit.Login, strconv.Itoa(i))
	}
	if n := lim.Len(); n > 100 {
		t.Fatalf("Len = %d, want <= 100", n)
	}
}

func TestExpiryPerPolicyWindowAndAtCapSoonestExpiringIsEvicted(t *testing.T) {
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
	clk.add(11 * time.Second)
	lim.Allow(short, "d")
	victimAndD := 2
	if lim.Len() != victimAndD {
		t.Fatalf("Len = %d after short windows expired, want 2", lim.Len())
	}
	if lim.Allow(long, "victim").Allowed {
		t.Fatal("long counter reset early")
	}
}

func BenchmarkAllowAtCapStaysLogarithmic(b *testing.B) {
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

func TestARepeatedRequestIsChargedToTheWiderPolicy(t *testing.T) {
	t.Parallel()
	clk := &clock{t: time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)}
	lim := ratelimit.New(ratelimit.Options{Now: clk.now})
	narrow := ratelimit.Policy{Name: "narrow", Quota: 2, Window: time.Minute}
	wide := ratelimit.Policy{Name: "wide", Quota: 3, Window: time.Minute}
	ask := func(actor, text string) string {
		d := lim.AllowFirst(narrow, wide, actor, text)
		if !d.Allowed {
			return d.Policy.Name + " refused"
		}
		return d.Policy.Name
	}
	for i, step := range []struct{ actor, text, want string }{
		{"a", "x", "narrow"}, {"a", "x", "wide"}, {"a", "y", "narrow"}, {"b", "x", "narrow"},
		{"a", "z", "narrow refused"}, {"a", "z", "narrow refused"}, {"a", "y", "wide"}, {"a", "x", "wide"}, {"a", "x", "wide refused"},
	} {
		if got := ask(step.actor, step.text); got != step.want {
			t.Errorf("step %d: %s asks %s = %s, want %s", i+1, step.actor, step.text, got, step.want)
		}
	}
	tracked := lim.Len()
	for i := range 50 {
		ask("a", "flood "+strconv.Itoa(i))
	}
	if lim.Len() != tracked {
		t.Errorf("refused requests are remembered: %d keys, had %d", lim.Len(), tracked)
	}
	clk.add(time.Minute)
	if got := ask("a", "x"); got != "narrow" {
		t.Errorf("next window = %s, want narrow", got)
	}
}
