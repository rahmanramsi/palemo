package objectstore

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"github.com/palemo/palemo/v2/api/internal/platform/config"
)

var (
	ErrNotFound    = errors.New("objectstore: object not found")
	ErrUnavailable = errors.New("objectstore: unreachable")
)

const ownerHeader = "X-Amz-Meta-Palemo-Owner"

type Info struct {
	Key          string
	Size         int64
	LastModified time.Time
}

type Store interface {
	Put(ctx context.Context, key string, body io.Reader, size int64, contentType string) error
	Open(ctx context.Context, key string, size int64) (io.ReadCloser, error)
	ReadRange(ctx context.Context, key string, off, length int64) ([]byte, error)
	Copy(ctx context.Context, src, dst, contentType string) error
	OwnerOf(ctx context.Context, key string) (string, error)
	Delete(ctx context.Context, key string) error
	List(ctx context.Context, prefix, startAfter string, limit int) ([]Info, error)
	EnsureBucket(ctx context.Context, create bool) error
}

const (
	OpTimeout       = 30 * time.Second
	PutTimeout      = 3 * time.Minute
	dialTimeout     = 5 * time.Second
	headerTimeout   = 30 * time.Second
	maxRetries      = 3
	singlePartLimit = 64 << 20
	maxListPage     = 1000
)

type S3 struct {
	client *minio.Client
	bucket string
	prefix string
	region string
	owner  string
}

func (s *S3) SetOwner(owner string) { s.owner = owner }

func (s *S3) WithOwner(owner string) *S3 {
	c := *s
	c.owner = owner
	return &c
}

func (s *S3) ownerMeta() map[string]string {
	if s.owner == "" {
		return nil
	}
	return map[string]string{ownerHeader: s.owner}
}

func New(c config.ObjectStore) (*S3, error) {
	if c.Endpoint == "" || c.Bucket == "" || c.AccessKey == "" || c.SecretKey == "" {
		return nil, errors.New("objectstore: endpoint, bucket and credentials are required")
	}
	tr, err := minio.DefaultTransport(c.Secure)
	if err != nil {
		return nil, fmt.Errorf("objectstore: transport: %w", err)
	}
	tr.Proxy = nil
	tr.DialContext = (&net.Dialer{Timeout: dialTimeout, KeepAlive: 30 * time.Second}).DialContext
	tr.ResponseHeaderTimeout = headerTimeout
	tr.TLSHandshakeTimeout = dialTimeout
	tr.MaxIdleConnsPerHost = 16
	cl, err := minio.New(c.Endpoint, &minio.Options{
		Creds:        credentials.NewStaticV4(c.AccessKey, c.SecretKey, ""),
		Secure:       c.Secure,
		Region:       c.Region,
		BucketLookup: minio.BucketLookupPath,
		Transport:    tr,
		MaxRetries:   maxRetries,
	})
	if err != nil {
		return nil, errors.New("objectstore: invalid client configuration")
	}
	return &S3{client: cl, bucket: c.Bucket, prefix: c.Prefix, region: c.Region}, nil
}

func (s *S3) full(key string) string { return s.prefix + key }

func notFound(err error) bool {
	switch minio.ToErrorResponse(err).Code {
	case minio.NoSuchKey, "NotFound", minio.NoSuchBucket:
		return true
	}
	return false
}

func wrap(op string, err error) error {
	if err == nil {
		return nil
	}
	if notFound(err) {
		return ErrNotFound
	}
	if code := minio.ToErrorResponse(err).Code; code != "" {
		return fmt.Errorf("objectstore: %s: %s", op, code)
	}
	if errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded) {
		return fmt.Errorf("objectstore: %s: %w", op, err)
	}
	return fmt.Errorf("%w: %s failed", ErrUnavailable, op)
}

func (s *S3) Put(ctx context.Context, key string, body io.Reader, size int64, contentType string) error {
	if size <= 0 || size > singlePartLimit {
		return errors.New("objectstore: put: size out of range")
	}
	ctx, cancel := context.WithTimeout(ctx, PutTimeout)
	defer cancel()
	_, err := s.client.PutObject(ctx, s.bucket, s.full(key), body, size, minio.PutObjectOptions{
		ContentType: contentType, PartSize: singlePartLimit, DisableMultipart: true, UserMetadata: s.ownerMeta(),
	})
	return wrap("put", err)
}

type stream struct {
	obj    *minio.Object
	cancel context.CancelFunc
	left   int64
}

func (r *stream) Read(b []byte) (int, error) {
	if r.left <= 0 {
		return 0, io.EOF
	}
	if int64(len(b)) > r.left {
		b = b[:r.left]
	}
	n, err := r.obj.Read(b)
	r.left -= int64(n)
	if errors.Is(err, io.EOF) && r.left > 0 {
		return n, io.ErrUnexpectedEOF
	}
	if err != nil && !errors.Is(err, io.EOF) {
		return n, wrap("read", err)
	}
	return n, err
}

func (r *stream) Close() error {
	err := r.obj.Close()
	r.cancel()
	return err
}

func (s *S3) Open(ctx context.Context, key string, size int64) (io.ReadCloser, error) {
	ctx, cancel := context.WithCancel(ctx)
	obj, err := s.client.GetObject(ctx, s.bucket, s.full(key), minio.GetObjectOptions{})
	if err != nil {
		cancel()
		return nil, wrap("get", err)
	}
	st, err := obj.Stat()
	if err != nil {
		_ = obj.Close()
		cancel()
		return nil, wrap("get", err)
	}
	if st.Size != size {
		_ = obj.Close()
		cancel()
		return nil, errors.New("objectstore: get: stored size differs from the recorded size")
	}
	return &stream{obj: obj, cancel: cancel, left: size}, nil
}

func (s *S3) ReadRange(ctx context.Context, key string, off, length int64) ([]byte, error) {
	if off < 0 || length <= 0 {
		return nil, errors.New("objectstore: range: invalid bounds")
	}
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	opts := minio.GetObjectOptions{}
	if err := opts.SetRange(off, off+length-1); err != nil {
		return nil, errors.New("objectstore: range: invalid bounds")
	}
	obj, err := s.client.GetObject(ctx, s.bucket, s.full(key), opts)
	if err != nil {
		return nil, wrap("range", err)
	}
	defer obj.Close()
	buf := make([]byte, length)
	n, err := io.ReadFull(obj, buf)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		return nil, wrap("range", err)
	}
	return buf[:n], nil
}

func (s *S3) Copy(ctx context.Context, src, dst, contentType string) error {
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	_, err := s.client.CopyObject(ctx,
		minio.CopyDestOptions{Bucket: s.bucket, Object: s.full(dst), ContentType: contentType,
			ReplaceMetadata: true, UserMetadata: s.ownerMeta()},
		minio.CopySrcOptions{Bucket: s.bucket, Object: s.full(src)})
	return wrap("copy", err)
}

func (s *S3) OwnerOf(ctx context.Context, key string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	info, err := s.client.StatObject(ctx, s.bucket, s.full(key), minio.StatObjectOptions{})
	if err != nil {
		return "", wrap("stat", err)
	}
	return info.Metadata.Get(ownerHeader), nil
}

func (s *S3) Delete(ctx context.Context, key string) error {
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	err := s.client.RemoveObject(ctx, s.bucket, s.full(key), minio.RemoveObjectOptions{})
	if notFound(err) {
		return nil
	}
	return wrap("delete", err)
}

func (s *S3) List(ctx context.Context, prefix, startAfter string, limit int) ([]Info, error) {
	if limit <= 0 || limit > maxListPage {
		limit = maxListPage
	}
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	opts := minio.ListObjectsOptions{Prefix: s.full(prefix), Recursive: true, MaxKeys: limit}
	if startAfter != "" {
		opts.StartAfter = s.full(startAfter)
	}
	out := make([]Info, 0, limit)
	for o := range s.client.ListObjects(ctx, s.bucket, opts) {
		if o.Err != nil {
			return nil, wrap("list", o.Err)
		}
		k, ok := strings.CutPrefix(o.Key, s.prefix)
		if !ok {
			continue
		}
		out = append(out, Info{Key: k, Size: o.Size, LastModified: o.LastModified})
		if len(out) >= limit {
			break
		}
	}
	return out, nil
}

func (s *S3) EnsureBucket(ctx context.Context, create bool) error {
	ctx, cancel := context.WithTimeout(ctx, OpTimeout)
	defer cancel()
	ok, err := s.client.BucketExists(ctx, s.bucket)
	if err != nil {
		return wrap("bucket check", err)
	}
	if ok {
		return nil
	}
	if !create {
		return errors.New("objectstore: bucket does not exist and PALEMO_OBJECT_STORE_CREATE_BUCKET is false")
	}
	if err := s.client.MakeBucket(ctx, s.bucket, minio.MakeBucketOptions{Region: s.region}); err != nil {
		if c := minio.ToErrorResponse(err).Code; c == "BucketAlreadyOwnedByYou" || c == "BucketAlreadyExists" {
			return nil
		}
		return wrap("bucket create", err)
	}
	return nil
}

var _ Store = (*S3)(nil)
