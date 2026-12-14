package health

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

// fakePool: Ping blocks until ctx is done while saturated (as an acquire
// would); otherwise it returns err.
type fakePool struct {
	saturated atomic.Bool
	acquires  atomic.Int64
	down      atomic.Bool
}

func (f *fakePool) Ping(ctx context.Context) error {
	if f.saturated.Load() {
		<-ctx.Done()
		return ctx.Err()
	}
	if f.down.Load() {
		return context.DeadlineExceeded
	}
	f.acquires.Add(1)
	return nil
}

func (f *fakePool) Saturated() (bool, int64) { return f.saturated.Load(), f.acquires.Load() }

// TestReadyzSaturatedPoolIsReady: a busy (saturated) pool with recent
// evidence of a working database is ready; a down or stuck database is not.
func TestReadyzSaturatedPoolIsReady(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }
	db := &fakePool{}
	h := readyz(db, &Readiness{}, nil, clock)
	probe := func() int {
		r := httptest.NewRequest(http.MethodGet, "/readyz", nil)
		ctx, cancel := context.WithTimeout(r.Context(), 50*time.Millisecond) // stands in for PingTimeout
		defer cancel()
		w := httptest.NewRecorder()
		h(w, r.WithContext(ctx))
		return w.Code
	}

	if c := probe(); c != http.StatusOK {
		t.Fatalf("healthy: %d", c)
	}
	db.saturated.Store(true)
	now = now.Add(10 * time.Second)
	if c := probe(); c != http.StatusOK {
		t.Fatalf("saturated with recent ping: %d, want 200", c)
	}
	now = now.Add(RecentPingWindow)
	db.acquires.Add(5) // requests keep completing
	if c := probe(); c != http.StatusOK {
		t.Fatalf("saturated with acquire progress: %d, want 200", c)
	}
	if c := probe(); c != http.StatusServiceUnavailable { // stale ping, no progress, ping cannot acquire
		t.Fatalf("saturated and stuck: %d, want 503", c)
	}
	db.saturated.Store(false)
	db.down.Store(true)
	if c := probe(); c != http.StatusServiceUnavailable {
		t.Fatalf("database down: %d, want 503", c)
	}
}
