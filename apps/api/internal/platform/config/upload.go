package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"os"
	"strconv"
	"strings"
)

const (
	DefaultUploadMaxBytes    = 25 << 20
	DefaultUploadTenantQuota = 5 << 30
	maxUploadMaxBytes        = 64 << 20
	maxUploadTenantQuota     = 1 << 50
)

type Upload struct {
	MaxBytes    int64
	TenantQuota int64
	ClamdAddr   string
}

func DefaultUpload() Upload {
	return Upload{MaxBytes: DefaultUploadMaxBytes, TenantQuota: DefaultUploadTenantQuota}
}

func LoadUpload(getenv func(string) string) (Upload, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	p := parser{getenv: getenv}
	c := DefaultUpload()
	c.MaxBytes = p.int64Range("PALEMO_UPLOAD_MAX_BYTES", c.MaxBytes, 1024, maxUploadMaxBytes)
	c.TenantQuota = p.int64Range("PALEMO_UPLOAD_TENANT_QUOTA_BYTES", c.TenantQuota, 1024, maxUploadTenantQuota)
	if c.TenantQuota < c.MaxBytes {
		p.fail("PALEMO_UPLOAD_TENANT_QUOTA_BYTES must be at least PALEMO_UPLOAD_MAX_BYTES")
	}
	if v := strings.TrimSpace(getenv("PALEMO_UPLOAD_CLAMD_ADDR")); v != "" {
		if !validClamdAddr(v) {
			p.fail("PALEMO_UPLOAD_CLAMD_ADDR must be host:port or unix:/absolute/path/to/clamd.sock")
		} else {
			c.ClamdAddr = v
		}
	}
	if err := errors.Join(p.errs...); err != nil {
		return Upload{}, fmt.Errorf("invalid upload configuration: %w", err)
	}
	return c, nil
}

func validClamdAddr(v string) bool {
	if path, ok := strings.CutPrefix(v, "unix:"); ok {
		return strings.HasPrefix(path, "/") && len(path) <= 200
	}
	host, port, err := net.SplitHostPort(v)
	if err != nil || host == "" {
		return false
	}
	n, err := strconv.Atoi(port)
	return err == nil && n > 0 && n < 65536
}

func (p *parser) int64Range(key string, def, lo, hi int64) int64 {
	v := strings.TrimSpace(p.getenv(key))
	if v == "" {
		return def
	}
	n, err := strconv.ParseInt(v, 10, 64)
	if err != nil || n < lo || n > hi {
		p.fail(fmt.Sprintf("%s must be an integer in [%d, %d]", key, lo, hi))
		return def
	}
	return n
}

func (c Upload) LogValue() slog.Value {
	return slog.GroupValue(
		slog.Int64("max_bytes", c.MaxBytes),
		slog.Int64("tenant_quota_bytes", c.TenantQuota),
		slog.Bool("malware_scan", c.ClamdAddr != ""),
	)
}
