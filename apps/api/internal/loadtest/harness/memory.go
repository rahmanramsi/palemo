package harness

import (
	"bytes"
	"context"
	"errors"
	"io"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/palemo/palemo/api/internal/objectstore"
)

type MemoryStore struct {
	mu      sync.RWMutex
	objects map[string][]byte
}

func NewMemoryStore() *MemoryStore { return &MemoryStore{objects: map[string][]byte{}} }

var errRange = errors.New("harness: range outside the object")

func (m *MemoryStore) get(key string) ([]byte, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	b, ok := m.objects[key]
	if !ok {
		return nil, objectstore.ErrNotFound
	}
	return b, nil
}

func (m *MemoryStore) Put(_ context.Context, key string, body io.Reader, _ int64, _ string) error {
	b, err := io.ReadAll(body)
	if err != nil {
		return err
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.objects[key] = b
	return nil
}

func (m *MemoryStore) Open(_ context.Context, key string, _ int64) (io.ReadCloser, error) {
	b, err := m.get(key)
	if err != nil {
		return nil, err
	}
	return io.NopCloser(bytes.NewReader(b)), nil
}

func (m *MemoryStore) ReadRange(_ context.Context, key string, off, length int64) ([]byte, error) {
	b, err := m.get(key)
	if err != nil {
		return nil, err
	}
	if off < 0 || length < 0 || off+length > int64(len(b)) {
		return nil, errRange
	}
	return b[off : off+length], nil
}

func (m *MemoryStore) Copy(ctx context.Context, src, dst, contentType string) error {
	b, err := m.get(src)
	if err != nil {
		return err
	}
	return m.Put(ctx, dst, bytes.NewReader(b), int64(len(b)), contentType)
}

func (m *MemoryStore) OwnerOf(_ context.Context, key string) (string, error) {
	_, err := m.get(key)
	return "", err
}

func (m *MemoryStore) Delete(_ context.Context, key string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.objects, key)
	return nil
}

func (m *MemoryStore) List(_ context.Context, prefix, startAfter string, limit int) ([]objectstore.Info, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var out []objectstore.Info
	for key, b := range m.objects {
		if strings.HasPrefix(key, prefix) && key > startAfter {
			out = append(out, objectstore.Info{Key: key, Size: int64(len(b)), LastModified: time.Now()})
		}
	}
	slices.SortFunc(out, func(a, b objectstore.Info) int { return strings.Compare(a.Key, b.Key) })
	return out[:min(len(out), limit)], nil
}

func (m *MemoryStore) EnsureBucket(context.Context, bool) error { return nil }
