package stack

import (
	"io"
	"net/http/httptest"
	"net/url"
	"strings"

	"github.com/johannesboyne/gofakes3"
	"github.com/johannesboyne/gofakes3/backend/s3mem"

	"github.com/palemo/palemo/api/internal/objectstore"
	"github.com/palemo/palemo/api/internal/platform/config"
)

const (
	bucket      = "palemo-load"
	accessKey   = "load-access"
	secretKey   = "load-secret"
	keepUpTo    = 8 << 20
	storeRegion = "us-east-1"
)

type discardLarge struct{ *s3mem.Backend }

func (d discardLarge) PutObject(bucketName, key string, meta map[string]string, input io.Reader, size int64,
	conditions *gofakes3.PutConditions) (gofakes3.PutObjectResult, error) {
	if size <= keepUpTo {
		return d.Backend.PutObject(bucketName, key, meta, input, size, conditions)
	}
	if _, err := io.Copy(io.Discard, input); err != nil {
		return gofakes3.PutObjectResult{}, err
	}
	return d.Backend.PutObject(bucketName, key, meta, strings.NewReader(""), 0, conditions)
}

type Objects struct {
	server *httptest.Server
	Store  *objectstore.S3
}

func NewObjects() (*Objects, error) {
	server := httptest.NewServer(gofakes3.New(discardLarge{s3mem.New()}, gofakes3.WithTimeSkewLimit(0)).Server())
	u, err := url.Parse(server.URL)
	if err != nil {
		return nil, err
	}
	store, err := objectstore.New(config.ObjectStore{Endpoint: u.Host, Region: storeRegion, Bucket: bucket, AccessKey: accessKey, SecretKey: secretKey})
	if err != nil {
		return nil, err
	}
	return &Objects{server: server, Store: store}, nil
}

func (o *Objects) Close() { o.server.Close() }

func (o *Objects) Environment() []string {
	return []string{"PALEMO_OBJECT_STORE_ENDPOINT=" + o.server.URL, "PALEMO_OBJECT_STORE_BUCKET=" + bucket,
		"PALEMO_OBJECT_STORE_ACCESS_KEY=" + accessKey, "PALEMO_OBJECT_STORE_SECRET_KEY=" + secretKey}
}
