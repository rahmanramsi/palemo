package knowledge

import (
	"context"
	"errors"
	"testing"
	"time"
	"uuid"
)

// One upload at a time per user (review SEC-2/PERF-3): a second upload by
// the same user waits (bounded by its deadline), another user does not, and
// unused entries are dropped.
func TestUserLocks(t *testing.T) {
	t.Parallel()
	l := &userLocks{m: map[userKey]*userLock{}}
	a, b := userKey{uuid.NewV7(), uuid.NewV7()}, userKey{uuid.NewV7(), uuid.NewV7()}
	relA, err := l.acquire(context.Background(), a)
	if err != nil {
		t.Fatal(err)
	}
	relB, err := l.acquire(context.Background(), b)
	if err != nil {
		t.Fatalf("other user blocked: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := l.acquire(ctx, a); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("second upload by the same user: %v", err)
	}
	relA()
	relA2, err := l.acquire(context.Background(), a)
	if err != nil {
		t.Fatal(err)
	}
	relA2()
	relB()
	if len(l.m) != 0 {
		t.Fatalf("entries left: %d", len(l.m))
	}
}

// Pictures: at most mediaUserSlots in flight per user (review SEC-2), so
// one user cannot hold every global mediaSlots slot.
func TestMediaUserSlots(t *testing.T) {
	t.Parallel()
	l := &userLocks{m: map[userKey]*userLock{}, slots: mediaUserSlots}
	a, b := userKey{uuid.NewV7(), uuid.NewV7()}, userKey{uuid.NewV7(), uuid.NewV7()}
	var rels []func()
	for range mediaUserSlots {
		r, err := l.acquire(context.Background(), a)
		if err != nil {
			t.Fatal(err)
		}
		rels = append(rels, r)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	if _, err := l.acquire(ctx, a); !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("picture %d of the same user: %v", mediaUserSlots+1, err)
	}
	relB, err := l.acquire(context.Background(), b)
	if err != nil {
		t.Fatalf("other user blocked: %v", err)
	}
	relB()
	for _, r := range rels {
		r()
	}
	if mediaUserSlots >= mediaSlots || len(l.m) != 0 {
		t.Fatalf("slots %d/%d, entries left %d", mediaUserSlots, mediaSlots, len(l.m))
	}
}
