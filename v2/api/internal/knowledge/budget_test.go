package knowledge

import (
	"context"
	"errors"
	"io"
	"testing"
	"testing/synctest"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/docx"
)

func ended() context.Context {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	return ctx
}

func mustReserve(t *testing.T, b *sharedBudget, tenant uuid.UUID, size int64) *reservation {
	t.Helper()
	r, err := b.acquire(context.Background(), tenant, size)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestSharedBudgetGivesEveryTenantRoom(t *testing.T) {
	t.Parallel()
	synctest.Test(t, func(t *testing.T) {
		b := newSharedBudget(10, 6)
		one, two := uuid.NewV7(), uuid.NewV7()
		first := mustReserve(t, b, one, 6)
		waiting := make(chan *reservation, 1)
		go func() { waiting <- mustReserve(t, b, one, 6) }()
		synctest.Wait()
		small := mustReserve(t, b, two, 4)
		select {
		case <-waiting:
			t.Fatal("a tenant took more than its share")
		default:
		}
		first.shrink(1)
		synctest.Wait()
		select {
		case <-waiting:
			t.Fatal("a tenant took more than its share")
		default:
		}
		small.release()
		first.release()
		first.release()
		last := <-waiting
		last.release()
		if b.used != 0 || len(b.tenants) != 0 || len(b.waiting) != 0 {
			t.Fatalf("left over: %d bytes, %v, %d waiting", b.used, b.tenants, len(b.waiting))
		}
	})
}

func TestSharedBudgetWaitsInOrderAndNotForever(t *testing.T) {
	t.Parallel()
	synctest.Test(t, func(t *testing.T) {
		b := newSharedBudget(10, 10)
		held := mustReserve(t, b, uuid.NewV7(), 5)
		large := make(chan error, 1)
		go func() {
			_, err := b.acquire(context.Background(), uuid.NewV7(), 10)
			large <- err
		}()
		synctest.Wait()
		time.Sleep(time.Second)
		later := make(chan *reservation, 1)
		go func() { later <- mustReserve(t, b, uuid.NewV7(), 1) }()
		synctest.Wait()
		select {
		case <-later:
			t.Fatal("a later request passed the one that waits")
		default:
		}
		if err := <-large; !errors.Is(err, context.DeadlineExceeded) {
			t.Fatalf("waiting without an end: %v", err)
		}
		(<-later).release()
		mustReserve(t, b, uuid.NewV7(), 5).release()
		held.release()
		if b.used != 0 || len(b.waiting) != 0 {
			t.Fatalf("left over: %d bytes, %d waiting", b.used, len(b.waiting))
		}
	})
}

func TestLargeSavesOfATenantLeaveRoomForOthers(t *testing.T) {
	busy, other := uuid.NewV7(), uuid.NewV7()
	reserve := func(tenant uuid.UUID, size int64) ContentSaveSlot {
		t.Helper()
		slot, err := ReserveContentSave(context.Background(), tenant, uuid.NewV7(), size)
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(slot.Release)
		return slot
	}
	large := reserve(busy, MaxCanvasBytes)
	if _, err := ReserveContentSave(ended(), busy, uuid.NewV7(), MaxCanvasBytes); !errors.Is(err, context.Canceled) {
		t.Fatalf("a second full save of the same tenant: %v", err)
	}
	small := reserve(busy, 1000)
	reserve(other, 1000)
	reserve(other, MaxCanvasBytes)
	if small.BodyTime > time.Minute || large.BodyTime < time.Minute || large.BodyTime > 3*time.Minute {
		t.Fatalf("time for the body: %s and %s", small.BodyTime, large.BodyTime)
	}
}

func TestDownloadsAreHeldUntilTheyAreRead(t *testing.T) {
	p := authz.Principal{TenantID: uuid.NewV7(), UserID: uuid.NewV7()}
	hold := func() io.ReadCloser {
		t.Helper()
		h, err := holdDownload(context.Background(), p, docx.MaxDocumentBytes)
		if err != nil {
			t.Fatal(err)
		}
		return h.body([]byte("file"))
	}
	bodies := []io.ReadCloser{hold(), hold()}
	if _, err := holdDownload(ended(), p, 1); !errors.Is(err, context.Canceled) {
		t.Fatalf("download %d of one user: %v", len(bodies)+1, err)
	}
	if got, err := io.ReadAll(bodies[0]); err != nil || string(got) != "file" {
		t.Fatalf("%q %v", got, err)
	}
	_, _ = bodies[0].Close(), bodies[0].Close()
	next := hold()
	if _, err := bodies[0].Read(make([]byte, 1)); err == nil {
		t.Fatal("a closed download can be read")
	}
	_, _ = bodies[1].Close(), next.Close()
	if heldBytes.tenants[p.TenantID] != 0 {
		t.Fatalf("%d bytes still held", heldBytes.tenants[p.TenantID])
	}
}

func TestASlowDownloadLosesItsPlace(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		released := 0
		budget := newSharedBudget(100, 100)
		r := mustReserve(t, budget, uuid.NewV7(), 100)
		body := (&heldDownload{bytes: r, release: func() { r.release(); released++ }}).body([]byte("0123456789"))
		if budget.used != 10 {
			t.Fatalf("%d bytes reserved for a file of 10", budget.used)
		}
		if _, err := body.Read(make([]byte, 5)); err != nil {
			t.Fatal(err)
		}
		time.Sleep(readStartTime + time.Second)
		synctest.Wait()
		if _, err := body.Read(make([]byte, 5)); !errors.Is(err, errReadTooSlow) || budget.used != 0 || released == 0 {
			t.Fatalf("after the time is over: %v, %d bytes, released %d", err, budget.used, released)
		}
	})
}
