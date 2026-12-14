// Package ratelimit is an in-memory, per-instance rate limiter with one
// fixed-window counter per (policy, key) (PLAN §2a/§2c).
//
// The stable contract is 429 + Retry-After with problem code rate_limited.
// RateLimit / RateLimit-Policy headers are informative; their syntax follows
// openapi.yaml components/headers: `RateLimit: <policy>;a=<available>;w=<window s>`
// and `RateLimit-Policy: <policy>;q=<quota>;w=<window s>`.
//
// Memory is bounded: every entry stores its expiry (start + policy window)
// in a min-heap, expired windows are dropped incrementally, and the number of
// tracked keys is capped (Options.MaxKeys); at the cap the entry closest to
// expiry is evicted in O(log n), so a key flood degrades limiting for some
// keys but cannot grow memory, serialize requests, or lock anyone out. Limits are per process; with several API
// instances the effective quota is multiplied by the instance count.
//
// Wiring (server stage):
//
//	lim := ratelimit.New(ratelimit.Options{})
//	ips := clientip.New(cfg.TrustedProxyCIDRs)
//	// login (per IP):
//	ratelimit.Middleware(lim, ratelimit.Login, ratelimit.ByIP(ips))
//	// telemetry (per session actor, else IP):
//	ratelimit.Middleware(lim, ratelimit.Telemetry, ratelimit.ByActorOrIP(ips))
//	// or inside a strict middleware keyed by operationID:
//	if !ratelimit.Check(w, r, lim, ratelimit.Login, ratelimit.ByIP(ips)(r)) { return }
package ratelimit

import (
	"container/heap"
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/palemo/palemo/v2/api/internal/platform/clientip"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
)

// Policy is a quota per window for one class of endpoints. Name must be a
// short lowercase token (it appears in headers).
type Policy struct {
	Name   string
	Quota  int
	Window time.Duration
}

// Policy classes (PLAN §2c: per endpoint class).
var (
	// Login: POST /auth/dev-login (and later OIDC callbacks), per client IP.
	Login = Policy{Name: "login", Quota: 10, Window: time.Minute}
	// Telemetry: POST /client-errors and /events, per session actor or IP.
	Telemetry = Policy{Name: "telemetry", Quota: 60, Window: time.Minute}
	// Default: authenticated API, per actor; generous, only stops runaway clients.
	Default = Policy{Name: "default", Quota: 600, Window: time.Minute}
	// Expensive: dashboards/aggregates (phase 5), per actor.
	Expensive = Policy{Name: "expensive", Quota: 30, Window: time.Minute}
	// Search: list endpoints with a free-text q (people, users), per actor.
	Search = Policy{Name: "search", Quota: 120, Window: time.Minute}
	// Unauthenticated: failed session resolutions (missing/invalid/expired
	// session cookie) per client IP. Checked before the session lookup, so
	// a client without a valid session cannot drive unlimited DB lookups
	// or probe tokens; charged only on failure, so signed-in users behind
	// the same NAT are unaffected until the budget is spent.
	Unauthenticated = Policy{Name: "unauthenticated", Quota: 120, Window: time.Minute}
	// SSO: Ecopa login redirect/callback and the onboarding operations, per
	// client IP (one login = redirect + callback; offices share NAT IPs).
	SSO = Policy{Name: "sso", Quota: 60, Window: time.Minute}
	// Webhook: POST /webhooks/ecopa per client IP; very generous because
	// Ecopa fans out events per member and every delivery is HMAC-verified —
	// the limit only stops floods of unsigned requests. Exceeding it answers
	// 503 + Retry-After (never 429) so Ecopa retries (ECOPA.md §7).
	Webhook = Policy{Name: "webhook", Quota: 6000, Window: time.Minute}
	// OIDCLogout: POST /oidc/backchannel-logout per client IP (ECOPA.md §8);
	// fan-outs per assigned user; exceeded → 503 + Retry-After.
	OIDCLogout = Policy{Name: "oidc_logout", Quota: 1200, Window: time.Minute}
)

// Options configures a Limiter.
type Options struct {
	// MaxKeys caps tracked (policy, key) pairs; default 100 000.
	MaxKeys int
	// Now is the clock (tests); default time.Now.
	Now func() time.Time
}

// Decision is the outcome of one Allow call.
type Decision struct {
	Policy    Policy
	Allowed   bool
	Remaining int           // units left in the current window
	Reset     time.Duration // time until the window resets
}

type window struct {
	key     string
	start   time.Time
	expires time.Time // start + policy window
	count   int
	idx     int // position in the expiry heap
}

// expiryHeap is a min-heap of entries ordered by expiry, so expired windows
// are dropped and the soonest-expiring entry is found in O(log n) without
// scanning the map.
type expiryHeap []*window

func (h expiryHeap) Len() int           { return len(h) }
func (h expiryHeap) Less(i, j int) bool { return h[i].expires.Before(h[j].expires) }
func (h expiryHeap) Swap(i, j int) {
	h[i], h[j] = h[j], h[i]
	h[i].idx = i
	h[j].idx = j
}
func (h *expiryHeap) Push(x any) {
	e, ok := x.(*window)
	if !ok {
		return // only *window is ever pushed
	}
	e.idx = len(*h)
	*h = append(*h, e)
}
func (h *expiryHeap) Pop() any {
	old := *h
	n := len(old)
	e := old[n-1]
	old[n-1] = nil
	*h = old[:n-1]
	return e
}

// Limiter is safe for concurrent use.
type Limiter struct {
	mu      sync.Mutex
	entries map[string]*window
	byExp   expiryHeap
	maxKeys int
	now     func() time.Time
}

// New returns a Limiter.
func New(o Options) *Limiter {
	if o.MaxKeys <= 0 {
		o.MaxKeys = 100_000
	}
	if o.Now == nil {
		o.Now = time.Now
	}
	return &Limiter{entries: make(map[string]*window), maxKeys: o.MaxKeys, now: o.Now}
}

// Allow consumes one unit of p for key.
//
// Cost is O(log n) per call, also at the MaxKeys cap: expired windows are
// popped from the expiry heap (each entry is removed at most once), and when
// a new key arrives while the limiter is still full, the entry closest to
// expiry is evicted (it carries the least remaining limiting information).
// Eviction never rejects a request, so a key flood cannot lock legitimate
// clients out; it can at worst reset counters that were about to reset
// anyway.
func (l *Limiter) Allow(p Policy, key string) Decision {
	now := l.now()
	k := p.Name + "\x00" + key

	l.mu.Lock()
	defer l.mu.Unlock()

	l.dropExpired(now)
	e, ok := l.entries[k]
	switch {
	case !ok:
		if len(l.entries) >= l.maxKeys {
			l.remove(l.byExp[0])
		}
		e = &window{key: k, start: now, expires: now.Add(p.Window)}
		l.entries[k] = e
		heap.Push(&l.byExp, e)
	case !now.Before(e.expires):
		e.start, e.expires, e.count = now, now.Add(p.Window), 0
		heap.Fix(&l.byExp, e.idx)
	}
	reset := max(e.expires.Sub(now), 0)
	if e.count >= p.Quota {
		return Decision{Policy: p, Allowed: false, Remaining: 0, Reset: reset}
	}
	e.count++
	return Decision{Policy: p, Allowed: true, Remaining: p.Quota - e.count, Reset: reset}
}

// Exhausted reports, without consuming, whether key has no budget left for
// p in the current window. The decision (Allowed = false when exhausted)
// can be used for headers and Retry-After.
func (l *Limiter) Exhausted(p Policy, key string) (Decision, bool) {
	now := l.now()
	k := p.Name + "\x00" + key
	l.mu.Lock()
	defer l.mu.Unlock()
	e, ok := l.entries[k]
	if !ok || !now.Before(e.expires) {
		return Decision{Policy: p, Allowed: true, Remaining: p.Quota, Reset: p.Window}, false
	}
	reset := max(e.expires.Sub(now), 0)
	if e.count >= p.Quota {
		return Decision{Policy: p, Allowed: false, Reset: reset}, true
	}
	return Decision{Policy: p, Allowed: true, Remaining: p.Quota - e.count, Reset: reset}, false
}

// dropExpired removes every entry whose window has ended (heap top first).
func (l *Limiter) dropExpired(now time.Time) {
	for len(l.byExp) > 0 && !now.Before(l.byExp[0].expires) {
		l.remove(l.byExp[0])
	}
}

func (l *Limiter) remove(e *window) {
	heap.Remove(&l.byExp, e.idx)
	delete(l.entries, e.key)
}

// Len returns the number of tracked keys (tests, metrics).
func (l *Limiter) Len() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.entries)
}

// SetHeaders writes the informative RateLimit and RateLimit-Policy headers.
func (d Decision) SetHeaders(h http.Header) {
	w := strconv.Itoa(int(d.Policy.Window / time.Second))
	h.Set("RateLimit", d.Policy.Name+";a="+strconv.Itoa(d.Remaining)+";w="+w)
	h.Set("RateLimit-Policy", d.Policy.Name+";q="+strconv.Itoa(d.Policy.Quota)+";w="+w)
}

// RetryAfter is the Retry-After value in whole seconds (at least 1).
func (d Decision) RetryAfter() int {
	return max(int(math.Ceil(d.Reset.Seconds())), 1)
}

// Check applies p to key: it sets the headers and, when the limit is
// exceeded, writes the 429 problem and returns false.
func Check(w http.ResponseWriter, r *http.Request, l *Limiter, p Policy, key string) bool {
	d := l.Allow(p, key)
	d.SetHeaders(w.Header())
	if d.Allowed {
		return true
	}
	WriteLimited(w, r, d)
	return false
}

// Blocked writes the 429 problem and returns true when key has no budget
// left for p (nothing is consumed).
func Blocked(w http.ResponseWriter, r *http.Request, l *Limiter, p Policy, key string) bool {
	d, exhausted := l.Exhausted(p, key)
	if !exhausted {
		return false
	}
	d.SetHeaders(w.Header())
	WriteLimited(w, r, d)
	return true
}

// WriteLimited writes the 429 rate_limited problem with Retry-After for d.
func WriteLimited(w http.ResponseWriter, r *http.Request, d Decision) {
	prob := httpx.NewProblem(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many requests. Try again later.")
	prob.RetryAfter = d.RetryAfter()
	httpx.WriteProblem(w, r, prob)
}

// KeyFunc derives the limiter key from a request.
type KeyFunc func(*http.Request) string

// ByIP keys by client IP (X-Forwarded-For only from trusted proxies).
func ByIP(ips *clientip.Resolver) KeyFunc {
	return func(r *http.Request) string { return "ip:" + ips.Key(r) }
}

// ByActorOrIP keys by the authenticated actor (set by the session
// middleware in reqctx) and falls back to the client IP.
func ByActorOrIP(ips *clientip.Resolver) KeyFunc {
	return func(r *http.Request) string {
		if id, ok := reqctx.ActorID(r.Context()); ok {
			return "actor:" + id.String()
		}
		return "ip:" + ips.Key(r)
	}
}

// Middleware limits every request it wraps with p, keyed by key.
func Middleware(l *Limiter, p Policy, key KeyFunc) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if Check(w, r, l, p, key(r)) {
				next.ServeHTTP(w, r)
			}
		})
	}
}
