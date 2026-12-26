package knowledge

import (
	"bytes"
	"context"
	"errors"
	"io"
	"sync"
	"time"
	"uuid"

	"github.com/palemo/palemo/v2/api/internal/authz"
)

type sharedBudget struct {
	total int64
	share int64

	mu      sync.Mutex
	used    int64
	tenants map[uuid.UUID]int64
	waiting []*reservation
}

type reservation struct {
	budget  *sharedBudget
	tenant  uuid.UUID
	size    int64
	granted chan struct{}
}

func newSharedBudget(total, share int64) *sharedBudget {
	return &sharedBudget{total: total, share: share, tenants: map[uuid.UUID]int64{}}
}

func (b *sharedBudget) acquire(ctx context.Context, tenant uuid.UUID, size int64) (*reservation, error) {
	r := &reservation{budget: b, tenant: tenant, size: min(max(size, 1), b.share), granted: make(chan struct{})}
	b.mu.Lock()
	b.waiting = append(b.waiting, r)
	b.grant()
	b.mu.Unlock()
	ctx, cancel := context.WithTimeout(ctx, longestWait)
	defer cancel()
	select {
	case <-r.granted:
		return r, nil
	case <-ctx.Done():
		r.release()
		return nil, ctx.Err()
	}
}

func (b *sharedBudget) grant() {
	kept := b.waiting[:0]
	full := false
	for _, r := range b.waiting {
		waitsForItsOwnTenant := b.tenants[r.tenant]+r.size > b.share
		full = full || !waitsForItsOwnTenant && b.used+r.size > b.total
		if full || waitsForItsOwnTenant {
			kept = append(kept, r)
			continue
		}
		b.used += r.size
		b.tenants[r.tenant] += r.size
		close(r.granted)
	}
	clear(b.waiting[len(kept):])
	b.waiting = kept
}

func (r *reservation) shrink(size int64) {
	b := r.budget
	b.mu.Lock()
	defer b.mu.Unlock()
	if size = max(size, 0); size < r.size {
		b.giveBack(r.tenant, r.size-size)
		r.size = size
	}
}

func (r *reservation) release() {
	b := r.budget
	b.mu.Lock()
	defer b.mu.Unlock()
	select {
	case <-r.granted:
		b.giveBack(r.tenant, r.size)
		r.size = 0
	default:
		for i, w := range b.waiting {
			if w == r {
				b.waiting = append(b.waiting[:i], b.waiting[i+1:]...)
				break
			}
		}
		b.grant()
	}
}

func (b *sharedBudget) giveBack(tenant uuid.UUID, size int64) {
	b.used -= size
	if b.tenants[tenant] -= size; b.tenants[tenant] <= 0 {
		delete(b.tenants, tenant)
	}
	b.grant()
}

const (
	longestWait = time.Minute

	smallSaveBytes      = 1 << 20
	smallSavesAtATime   = 64
	smallSavesOfATenant = 32
	savedBytesAtATime   = 96 << 20
	savedBytesOfATenant = 40 << 20
	slowestSavePerSec   = 256 << 10
	saveStartTime       = 15 * time.Second

	heldBytesAtATime   = 192 << 20
	heldBytesOfATenant = 96 << 20
	downloadsOfAUser   = 2
	slowestReadPerSec  = 128 << 10
	readStartTime      = 30 * time.Second
)

var (
	smallSaves    = newSharedBudget(smallSavesAtATime, smallSavesOfATenant)
	savedBytes    = newSharedBudget(savedBytesAtATime, savedBytesOfATenant)
	contentSavers = &userLocks{m: map[userKey]*userLock{}}

	heldBytes   = newSharedBudget(heldBytesAtATime, heldBytesOfATenant)
	downloaders = &userLocks{m: map[userKey]*userLock{}, slots: downloadsOfAUser}
)

type ContentSaveSlot struct {
	BodyTime time.Duration
	release  func()
}

func (s ContentSaveSlot) Release() { s.release() }

func ReserveContentSave(ctx context.Context, tenant, user uuid.UUID, size int64) (ContentSaveSlot, error) {
	if size < 0 || size > MaxCanvasBytes {
		size = MaxCanvasBytes
	}
	releaseUser, err := contentSavers.acquire(ctx, userKey{tenant, user})
	if err != nil {
		return ContentSaveSlot{}, err
	}
	budget, amount := savedBytes, size
	if size <= smallSaveBytes {
		budget, amount = smallSaves, 1
	}
	r, err := budget.acquire(ctx, tenant, amount)
	if err != nil {
		releaseUser()
		return ContentSaveSlot{}, err
	}
	return ContentSaveSlot{BodyTime: saveStartTime + time.Duration(size/slowestSavePerSec)*time.Second,
		release: func() { r.release(); releaseUser() }}, nil
}

type heldDownload struct {
	bytes   *reservation
	release func()
}

func holdDownload(ctx context.Context, p authz.Principal, largest int64) (*heldDownload, error) {
	releaseUser, err := downloaders.acquire(ctx, userKey{p.TenantID, p.UserID})
	if err != nil {
		return nil, err
	}
	r, err := heldBytes.acquire(ctx, p.TenantID, largest)
	if err != nil {
		releaseUser()
		return nil, err
	}
	return &heldDownload{bytes: r, release: sync.OnceFunc(func() { r.release(); releaseUser() })}, nil
}

func (h *heldDownload) body(data []byte) io.ReadCloser {
	size := int64(len(data))
	h.bytes.shrink(size)
	b := &heldBody{data: bytes.NewReader(data), release: h.release}
	b.expiry = time.AfterFunc(readStartTime+time.Duration(size/slowestReadPerSec)*time.Second, func() { b.end(errReadTooSlow) })
	return b
}

var (
	errReadTooSlow  = errors.New("knowledge: the document was read too slowly")
	errDownloadDone = errors.New("knowledge: the download is closed")
)

type heldBody struct {
	mu      sync.Mutex
	data    *bytes.Reader
	err     error
	expiry  *time.Timer
	release func()
}

func (b *heldBody) Read(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.err != nil {
		return 0, b.err
	}
	return b.data.Read(p)
}

func (b *heldBody) end(err error) {
	b.mu.Lock()
	if b.err == nil {
		b.err, b.data = err, nil
	}
	b.mu.Unlock()
	b.release()
}

func (b *heldBody) Close() error {
	b.expiry.Stop()
	b.end(errDownloadDone)
	return nil
}
