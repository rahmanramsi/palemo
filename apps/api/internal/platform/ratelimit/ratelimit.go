package ratelimit

import (
	"container/heap"
	"crypto/sha256"
	"math"
	"net/http"
	"strconv"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/platform/clientip"
	"github.com/palemo/palemo/api/internal/platform/httpx"
	"github.com/palemo/palemo/api/internal/platform/reqctx"
)

type Policy struct {
	Name   string
	Quota  int
	Window time.Duration
}

var (
	Login           = Policy{Name: "login", Quota: 10, Window: time.Minute}
	Telemetry       = Policy{Name: "telemetry", Quota: 60, Window: time.Minute}
	Default         = Policy{Name: "default", Quota: 600, Window: time.Minute}
	Expensive       = Policy{Name: "expensive", Quota: 30, Window: time.Minute}
	Search          = Policy{Name: "search", Quota: 120, Window: time.Minute}
	Unauthenticated = Policy{Name: "unauthenticated", Quota: 120, Window: time.Minute}
	SSO             = Policy{Name: "sso", Quota: 60, Window: time.Minute}
	SSORedirect     = Policy{Name: "sso_redirect", Quota: 300, Window: time.Minute}
	SSOCallback     = Policy{Name: "sso_callback", Quota: 300, Window: time.Minute}
	SSOFailure      = Policy{Name: "sso_failure", Quota: 60, Window: time.Minute}
	Webhook         = Policy{Name: "webhook", Quota: 6000, Window: time.Minute}
	OIDCLogout      = Policy{Name: "oidc_logout", Quota: 1200, Window: time.Minute}
	Comment         = Policy{Name: "comment", Quota: 30, Window: time.Minute}
	Upload          = Policy{Name: "upload", Quota: 30, Window: time.Minute}
	Stream          = Policy{Name: "stream", Quota: 30, Window: time.Minute}
)

const defaultMaxTrackedKeys = 100_000

type Options struct {
	MaxKeys int
	Now     func() time.Time
}

type Decision struct {
	Policy    Policy
	Allowed   bool
	Remaining int
	Reset     time.Duration
}

type window struct {
	key       string
	start     time.Time
	expires   time.Time
	count     int
	heapIndex int
}

type expiryHeap []*window

func (h expiryHeap) Len() int           { return len(h) }
func (h expiryHeap) Less(i, j int) bool { return h[i].expires.Before(h[j].expires) }
func (h expiryHeap) Swap(i, j int) {
	h[i], h[j] = h[j], h[i]
	h[i].heapIndex = i
	h[j].heapIndex = j
}
func (h *expiryHeap) Push(x any) {
	e, ok := x.(*window)
	if !ok {
		return
	}
	e.heapIndex = len(*h)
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

type Limiter struct {
	mu      sync.Mutex
	entries map[string]*window
	byExp   expiryHeap
	maxKeys int
	now     func() time.Time
}

func New(o Options) *Limiter {
	if o.MaxKeys <= 0 {
		o.MaxKeys = defaultMaxTrackedKeys
	}
	if o.Now == nil {
		o.Now = time.Now
	}
	return &Limiter{entries: make(map[string]*window), maxKeys: o.MaxKeys, now: o.Now}
}

func (l *Limiter) Allow(p Policy, key string) Decision {
	now := l.now()
	l.mu.Lock()
	defer l.mu.Unlock()
	l.dropExpired(now)
	return l.charge(p, key, now)
}

func (l *Limiter) AllowFirst(p, repeats Policy, key, request string) Decision {
	now := l.now()
	digest := sha256.Sum256([]byte(key + "\x00" + request))
	seen := p.Name + "\x00seen\x00" + string(digest[:])
	l.mu.Lock()
	defer l.mu.Unlock()
	l.dropExpired(now)
	if _, repeated := l.entries[seen]; repeated {
		return l.charge(repeats, key, now)
	}
	d := l.charge(p, key, now)
	if d.Allowed {
		l.track(seen, now, p.Window)
	}
	return d
}

func (l *Limiter) track(k string, now time.Time, lasts time.Duration) *window {
	if len(l.entries) >= l.maxKeys {
		l.evictSoonestExpiring()
	}
	e := &window{key: k, start: now, expires: now.Add(lasts)}
	l.entries[k] = e
	heap.Push(&l.byExp, e)
	return e
}

func (l *Limiter) charge(p Policy, key string, now time.Time) Decision {
	k := windowKey(p, key)
	e, ok := l.entries[k]
	switch {
	case !ok:
		e = l.track(k, now, p.Window)
	case !now.Before(e.expires):
		e.start, e.expires, e.count = now, now.Add(p.Window), 0
		heap.Fix(&l.byExp, e.heapIndex)
	}
	reset := max(e.expires.Sub(now), 0)
	if e.count >= p.Quota {
		return Decision{Policy: p, Allowed: false, Remaining: 0, Reset: reset}
	}
	e.count++
	return Decision{Policy: p, Allowed: true, Remaining: p.Quota - e.count, Reset: reset}
}

func (l *Limiter) Exhausted(p Policy, key string) (Decision, bool) {
	now := l.now()
	k := windowKey(p, key)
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

func windowKey(p Policy, key string) string {
	return p.Name + "\x00" + key
}

func (l *Limiter) dropExpired(now time.Time) {
	for len(l.byExp) > 0 && !now.Before(l.byExp[0].expires) {
		l.remove(l.byExp[0])
	}
}

func (l *Limiter) evictSoonestExpiring() {
	l.remove(l.byExp[0])
}

func (l *Limiter) remove(e *window) {
	heap.Remove(&l.byExp, e.heapIndex)
	delete(l.entries, e.key)
}

func (l *Limiter) Len() int {
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.entries)
}

func (d Decision) SetHeaders(h http.Header) {
	w := strconv.Itoa(int(d.Policy.Window / time.Second))
	h.Set("RateLimit", d.Policy.Name+";a="+strconv.Itoa(d.Remaining)+";w="+w)
	h.Set("RateLimit-Policy", d.Policy.Name+";q="+strconv.Itoa(d.Policy.Quota)+";w="+w)
}

func (d Decision) RetryAfter() int {
	return max(int(math.Ceil(d.Reset.Seconds())), 1)
}

func Check(w http.ResponseWriter, r *http.Request, l *Limiter, p Policy, key string) bool {
	return answer(w, r, l.Allow(p, key))
}

func CheckFirst(w http.ResponseWriter, r *http.Request, l *Limiter, p, repeats Policy, key, request string) bool {
	return answer(w, r, l.AllowFirst(p, repeats, key, request))
}

func answer(w http.ResponseWriter, r *http.Request, d Decision) bool {
	d.SetHeaders(w.Header())
	if d.Allowed {
		return true
	}
	WriteLimited(w, r, d)
	return false
}

func Blocked(w http.ResponseWriter, r *http.Request, l *Limiter, p Policy, key string) bool {
	d, exhausted := l.Exhausted(p, key)
	if !exhausted {
		return false
	}
	d.SetHeaders(w.Header())
	WriteLimited(w, r, d)
	return true
}

func WriteLimited(w http.ResponseWriter, r *http.Request, d Decision) {
	prob := httpx.NewProblem(http.StatusTooManyRequests, httpx.CodeRateLimited, "Too many requests. Try again later.")
	prob.RetryAfter = d.RetryAfter()
	httpx.WriteProblem(w, r, prob)
}

type KeyFunc func(*http.Request) string

func ByIP(ips *clientip.Resolver) KeyFunc {
	return func(r *http.Request) string { return "ip:" + ips.Key(r) }
}

func ByActorOrIP(ips *clientip.Resolver) KeyFunc {
	return func(r *http.Request) string {
		if id, ok := reqctx.ActorID(r.Context()); ok {
			return "actor:" + id.String()
		}
		return "ip:" + ips.Key(r)
	}
}

func Middleware(l *Limiter, p Policy, key KeyFunc) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if Check(w, r, l, p, key(r)) {
				next.ServeHTTP(w, r)
			}
		})
	}
}
