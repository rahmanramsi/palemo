package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"os"
	"regexp"
	"strings"
)

type ObjectStore struct {
	Endpoint      string
	Secure        bool
	Region        string
	Bucket        string
	AccessKey     string
	SecretKey     string
	Prefix        string
	CreateBucket  bool
	OrphanCleanup bool
}

var (
	bucketName   = regexp.MustCompile(`^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$`)
	regionName   = regexp.MustCompile(`^[a-z0-9-]{1,32}$`)
	keyPrefix    = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}(/[a-z0-9][a-z0-9-]{0,62}){0,3}/?$`)
	credentialRe = regexp.MustCompile(`^[\x21-\x7e]{3,512}$`)
)

const minProductionSecret = 20

var devObjectStoreCredentials = map[string]bool{
	"palemo_s3_dev":        true,
	"palemo_s3_dev_secret": true,
	"change-me-dev-only":   true,
}

func LoadObjectStore(getenv func(string) string, env Env) (ObjectStore, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	p := parser{getenv: getenv}
	c := ObjectStore{
		Region:    p.str("PALEMO_OBJECT_STORE_REGION", "us-east-1"),
		Bucket:    strings.TrimSpace(getenv("PALEMO_OBJECT_STORE_BUCKET")),
		AccessKey: strings.TrimSpace(getenv("PALEMO_OBJECT_STORE_ACCESS_KEY")),
		SecretKey: strings.TrimSpace(getenv("PALEMO_OBJECT_STORE_SECRET_KEY")),
	}
	raw := strings.TrimSpace(getenv("PALEMO_OBJECT_STORE_ENDPOINT"))
	switch u, err := url.Parse(raw); {
	case raw == "":
		p.fail("PALEMO_OBJECT_STORE_ENDPOINT is required (e.g. http://127.0.0.1:58333 in development)")
	case err != nil || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") || u.RawQuery != "" ||
		u.Fragment != "" || (u.Scheme != "http" && u.Scheme != "https"):
		p.fail("PALEMO_OBJECT_STORE_ENDPOINT must be scheme://host[:port] without credentials, path or query")
	case u.Scheme == "http" && env != EnvDevelopment && env != EnvTest:
		p.fail("PALEMO_OBJECT_STORE_ENDPOINT must use https outside development and test")
	default:
		c.Endpoint, c.Secure = strings.ToLower(u.Host), u.Scheme == "https"
	}
	if !regionName.MatchString(c.Region) {
		p.fail("PALEMO_OBJECT_STORE_REGION must be a region name such as us-east-1")
	}
	if !bucketName.MatchString(c.Bucket) || strings.Contains(c.Bucket, "..") {
		p.fail("PALEMO_OBJECT_STORE_BUCKET is required and must be a valid S3 bucket name (3-63 lowercase letters, digits, dots, hyphens)")
	}
	if !credentialRe.MatchString(c.AccessKey) {
		p.fail("PALEMO_OBJECT_STORE_ACCESS_KEY is required (3-512 printable characters, no spaces)")
	}
	if !credentialRe.MatchString(c.SecretKey) || len(c.SecretKey) < 8 {
		p.fail("PALEMO_OBJECT_STORE_SECRET_KEY is required (8-512 printable characters, no spaces)")
	}
	if env != EnvDevelopment && env != EnvTest {
		if devObjectStoreCredentials[c.AccessKey] || devObjectStoreCredentials[c.SecretKey] {
			p.fail("PALEMO_OBJECT_STORE_ACCESS_KEY/SECRET_KEY use a development placeholder; set real credentials outside development and test")
		}
		if len(c.SecretKey) < minProductionSecret {
			p.fail("PALEMO_OBJECT_STORE_SECRET_KEY must be at least 20 characters outside development and test")
		}
	}
	if v := strings.TrimSpace(getenv("PALEMO_OBJECT_STORE_PREFIX")); v != "" {
		if !keyPrefix.MatchString(v) {
			p.fail("PALEMO_OBJECT_STORE_PREFIX must be up to 4 lowercase path segments (letters, digits, hyphens)")
		} else {
			c.Prefix = strings.TrimSuffix(v, "/") + "/"
		}
	}
	c.CreateBucket = p.boolean("PALEMO_OBJECT_STORE_CREATE_BUCKET", true)
	c.OrphanCleanup = p.boolean("PALEMO_OBJECT_STORE_ORPHAN_CLEANUP", true)
	if err := errors.Join(p.errs...); err != nil {
		return ObjectStore{}, fmt.Errorf("invalid object store configuration: %w", err)
	}
	return c, nil
}

func (p *parser) boolean(key string, def bool) bool {
	switch v := strings.ToLower(strings.TrimSpace(p.getenv(key))); v {
	case "":
		return def
	case "true", "1", "on":
		return true
	case "false", "0", "off":
		return false
	}
	p.fail(key + " must be true or false")
	return def
}

func (c ObjectStore) LogValue() slog.Value {
	scheme := "http"
	if c.Secure {
		scheme = "https"
	}
	return slog.GroupValue(
		slog.String("endpoint", scheme+"://"+c.Endpoint),
		slog.String("region", c.Region),
		slog.String("bucket", c.Bucket),
		slog.String("prefix", c.Prefix),
		slog.Bool("credentials_set", c.AccessKey != "" && c.SecretKey != ""),
		slog.Bool("create_bucket", c.CreateBucket),
		slog.Bool("orphan_cleanup", c.OrphanCleanup),
	)
}
