package objectstore_test

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"io"
	"testing"
	"time"

	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/objectstore/objectstoretest"
)

func exercise(t *testing.T, base *objectstore.S3) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	s := base.WithOwner("owner-a")
	data := make([]byte, 3<<20+17)
	if _, err := rand.Read(data); err != nil {
		t.Fatal(err)
	}
	const a, b = "tenants/t/knowledge/i/versions/a", "tenants/t/knowledge/i/versions/b"
	if err := s.Put(ctx, a, bytes.NewReader(data), int64(len(data)), "application/octet-stream"); err != nil {
		t.Fatalf("put: %v", err)
	}
	rc, err := s.Open(ctx, a, int64(len(data)))
	if err != nil {
		t.Fatalf("open: %v", err)
	}
	got, err := io.ReadAll(rc)
	_ = rc.Close()
	if err != nil || !bytes.Equal(got, data) {
		t.Fatalf("stream: %v, %d of %d bytes equal=%v", err, len(got), len(data), bytes.Equal(got, data))
	}
	if _, err := s.Open(ctx, a, int64(len(data))+1); err == nil {
		t.Fatal("open with a wrong recorded size succeeded")
	}
	part, err := s.ReadRange(ctx, a, 1<<20+5, 4096)
	if err != nil || !bytes.Equal(part, data[1<<20+5:1<<20+5+4096]) {
		t.Fatalf("range: %v", err)
	}
	if owner, err := s.OwnerOf(ctx, a); err != nil || owner != "owner-a" {
		t.Fatalf("owner after put: %q %v", owner, err)
	}
	if err := base.WithOwner("owner-b").Copy(ctx, a, b, "application/octet-stream"); err != nil {
		t.Fatalf("copy: %v", err)
	}
	if owner, err := s.OwnerOf(ctx, b); err != nil || owner != "owner-b" {
		t.Fatalf("owner after copy: %q %v", owner, err)
	}
	if _, err := s.OwnerOf(ctx, "tenants/t/missing"); !errors.Is(err, objectstore.ErrNotFound) {
		t.Fatalf("owner of a missing object: %v", err)
	}
	if part, err := s.ReadRange(ctx, b, int64(len(data))-10, 10); err != nil || !bytes.Equal(part, data[len(data)-10:]) {
		t.Fatalf("copied range: %v", err)
	}
	list, err := s.List(ctx, "tenants/t/", "", 10)
	if err != nil || len(list) != 2 || list[0].Key != a || list[1].Key != b || list[0].Size != int64(len(data)) || list[0].LastModified.IsZero() {
		t.Fatalf("list: %v %+v", err, list)
	}
	if after, err := s.List(ctx, "tenants/t/", a, 10); err != nil || len(after) != 1 || after[0].Key != b {
		t.Fatalf("list after: %v %+v", err, after)
	}
	if err := s.Delete(ctx, a); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if err := s.Delete(ctx, a); err != nil {
		t.Fatalf("delete twice: %v", err)
	}
	if _, err := s.Open(ctx, a, int64(len(data))); !errors.Is(err, objectstore.ErrNotFound) {
		t.Fatalf("open deleted: %v", err)
	}
	if _, err := s.ReadRange(ctx, a, 0, 10); !errors.Is(err, objectstore.ErrNotFound) {
		t.Fatalf("range deleted: %v", err)
	}
	if err := s.Delete(ctx, b); err != nil {
		t.Fatal(err)
	}
	if list, err := s.List(ctx, "tenants/t/", "", 10); err != nil || len(list) != 0 {
		t.Fatalf("list after delete: %v %+v", err, list)
	}
}

func TestS3ClientAgainstInProcessS3(t *testing.T) {
	t.Parallel()
	exercise(t, objectstoretest.New(t).S3)
}

func TestS3ClientAgainstSeaweedFS(t *testing.T) {
	t.Parallel()
	s, _ := objectstoretest.Integration(t)
	exercise(t, s)
}

func TestUnreachableStoreIsUnavailable(t *testing.T) {
	t.Parallel()
	f := objectstoretest.New(t)
	f.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	if err := f.EnsureBucket(ctx, true); !errors.Is(err, objectstore.ErrUnavailable) {
		t.Fatalf("bucket check against a closed endpoint: %v", err)
	}
}
