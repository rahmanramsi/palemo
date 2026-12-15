package health

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

type fakePoolPingBlocksWhileSaturated struct {
	saturated atomic.Bool
	acquires  atomic.Int64
	down      atomic.Bool
}

func (f *fakePoolPingBlocksWhileSaturated) Ping(ctx context.Context) error {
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

func (f *fakePoolPingBlocksWhileSaturated) Saturated() (bool, int64) {
	return f.saturated.Load(), f.acquires.Load()
}

const (
	testPingTimeout            = 50 * time.Millisecond
	requestsCompletedMeanwhile = 5
)

func TestReadyzBusySaturatedPoolWithRecentEvidenceIsReadyButStuckOrDownIsNot(t *testing.T) {
	t.Parallel()
	now := time.Date(2026, 12, 11, 9, 0, 0, 0, time.UTC)
	clock := func() time.Time { return now }
	db := &fakePoolPingBlocksWhileSaturated{}
	h := readyz(db, &Readiness{}, nil, clock)
	probe := func() int {
		r := httptest.NewRequest(http.MethodGet, "/readyz", nil)
		ctx, cancel := context.WithTimeout(r.Context(), testPingTimeout)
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
	db.acquires.Add(requestsCompletedMeanwhile)
	if c := probe(); c != http.StatusOK {
		t.Fatalf("saturated with acquire progress: %d, want 200", c)
	}
	if c := probe(); c != http.StatusServiceUnavailable {
		t.Fatalf("saturated and stuck: %d, want 503", c)
	}
	db.saturated.Store(false)
	db.down.Store(true)
	if c := probe(); c != http.StatusServiceUnavailable {
		t.Fatalf("database down: %d, want 503", c)
	}
}
