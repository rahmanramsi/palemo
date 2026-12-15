package objectstoretest

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/johannesboyne/gofakes3"
	"github.com/johannesboyne/gofakes3/backend/s3mem"

	"github.com/palemo/palemo/v2/api/internal/objectstore"
	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

const (
	FakeAccessKey = "fake-access-key"
	FakeSecretKey = "fake-secret-key"
	FakeBucket    = "palemo-test"
)

type Clock struct{ offset atomic.Int64 }

func (c *Clock) Now() time.Time { return time.Now().Add(time.Duration(c.offset.Load())) }

func (c *Clock) Since(t time.Time) time.Duration { return c.Now().Sub(t) }

func (c *Clock) Advance(d time.Duration) { c.offset.Add(int64(d)) }

type Fake struct {
	*objectstore.S3
	Clock *Clock
	URL   string
	Close func()
}

func New(t testing.TB) *Fake {
	t.Helper()
	clock := &Clock{}
	backend := s3mem.New(s3mem.WithTimeSource(clock))
	faker := gofakes3.New(backend, gofakes3.WithTimeSource(clock), gofakes3.WithTimeSkewLimit(0))
	srv := httptest.NewServer(faker.Server())
	t.Cleanup(srv.Close)
	u, err := url.Parse(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	s, err := objectstore.New(config.ObjectStore{Endpoint: u.Host, Region: "us-east-1", Bucket: FakeBucket,
		AccessKey: FakeAccessKey, SecretKey: FakeSecretKey})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := s.EnsureBucket(ctx, true); err != nil {
		t.Fatal(err)
	}
	return &Fake{S3: s, Clock: clock, URL: srv.URL, Close: srv.Close}
}

func Integration(t testing.TB) (*objectstore.S3, config.ObjectStore) {
	t.Helper()
	getenv := func(k string) string {
		if v := os.Getenv(strings.Replace(k, "PALEMO_OBJECT_STORE_", "PALEMO_TEST_OBJECT_STORE_", 1)); v != "" {
			return v
		}
		return ""
	}
	if getenv("PALEMO_OBJECT_STORE_ENDPOINT") == "" {
		t.Skip("PALEMO_TEST_OBJECT_STORE_ENDPOINT is not set; skipping the object store integration test")
	}
	b := make([]byte, 6)
	_, _ = rand.Read(b)
	cfg, err := config.LoadObjectStore(func(k string) string {
		if k == "PALEMO_OBJECT_STORE_PREFIX" {
			return "itest/" + hex.EncodeToString(b)
		}
		return getenv(k)
	}, config.EnvTest)
	if err != nil {
		t.Fatal(err)
	}
	s, err := objectstore.New(cfg)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := s.EnsureBucket(ctx, cfg.CreateBucket); err != nil {
		t.Fatal(err)
	}
	return s, cfg
}
