package config

import (
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/palemo/palemo/api/internal/platform/intconv"
	"github.com/palemo/palemo/api/internal/platform/logx"
	"github.com/palemo/palemo/api/internal/platform/secretbox"
)

type Env string

const (
	EnvDevelopment Env = "development"
	EnvTest        Env = "test"
	EnvProduction  Env = "production"
)

type Config struct {
	Env      Env
	HTTPAddr string
	LogLevel slog.Level

	DatabaseURL        string
	DBMaxConns         int32
	DBStatementTO      time.Duration
	DBLockTO           time.Duration
	DBTransactionTO    time.Duration
	DBIdleInTxTO       time.Duration
	DBConnectTO        time.Duration
	TrustedOrigins     []string
	TrustedProxyCIDRs  []netip.Prefix
	MaxBodyBytes       int64
	ReadHeaderTO       time.Duration
	ReadTO             time.Duration
	WriteTO            time.Duration
	IdleTO             time.Duration
	HandlerTimeout     time.Duration
	ShutdownDrainDelay time.Duration
	ShutdownTimeout    time.Duration

	PublicOrigin           string
	SecretKeys             *secretbox.Keyring
	EcopaAllowInsecureHTTP bool
	OIDCPKCE               PKCEMode
	JobsEnabled            bool
	LocalInsecureCookies   bool
	ObjectStore            ObjectStore
	Upload                 Upload
}

type PKCEMode string

const (
	PKCEAuto PKCEMode = "auto"
	PKCEOff  PKCEMode = "off"
)

func OwnerDatabaseURL(getenv func(string) string) (string, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	v := strings.TrimSpace(getenv("PALEMO_DB_OWNER_URL"))
	if v == "" {
		v = strings.TrimSpace(getenv("MIGRATE_DATABASE_URL"))
	}
	if v == "" {
		return "", errors.New("PALEMO_DB_OWNER_URL (or MIGRATE_DATABASE_URL) is required for this command")
	}
	if u, err := url.Parse(v); err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Host == "" {
		return "", errors.New("PALEMO_DB_OWNER_URL must be a postgres:// URL")
	}
	return v, nil
}

func ValidOrigin(s string, allowHTTP bool) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(s))
	if err != nil || u.Host == "" || u.User != nil || (u.Path != "" && u.Path != "/") ||
		u.RawQuery != "" || u.Fragment != "" || u.Opaque != "" {
		return "", false
	}
	switch u.Scheme {
	case "https":
	case "http":
		if !allowHTTP {
			return "", false
		}
	default:
		return "", false
	}
	return u.Scheme + "://" + strings.ToLower(u.Host), true
}

func ValidDevIssuerURL(s string) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(s))
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		u.Opaque != "" || (u.Scheme != "https" && u.Scheme != "http") || strings.Contains(u.Path, "..") {
		return "", false
	}
	return u.Scheme + "://" + strings.ToLower(u.Host) + strings.TrimSuffix(u.EscapedPath(), "/"), true
}

func Load(getenv func(string) string) (*Config, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	p := parser{getenv: getenv}

	c := &Config{
		Env:             Env(strings.TrimSpace(getenv("APP_ENV"))),
		HTTPAddr:        p.str("HTTP_ADDR", "127.0.0.1:8081"),
		DatabaseURL:     strings.TrimSpace(getenv("DATABASE_URL")),
		DBMaxConns:      intconv.SaturateInt32(p.intRange("DB_MAX_CONNS", 10, 1, 200)),
		DBStatementTO:   p.dur("DB_STATEMENT_TIMEOUT", 5*time.Second),
		DBLockTO:        p.dur("DB_LOCK_TIMEOUT", 2*time.Second),
		DBTransactionTO: p.dur("DB_TRANSACTION_TIMEOUT", 15*time.Second),
		DBIdleInTxTO:    p.dur("DB_IDLE_IN_TX_TIMEOUT", 30*time.Second),
		DBConnectTO:     p.dur("DB_CONNECT_TIMEOUT", 5*time.Second),
		MaxBodyBytes:    int64(p.intRange("HTTP_MAX_BODY_BYTES", 1<<20, 1024, 64<<20)),
		ReadHeaderTO:    p.dur("HTTP_READ_HEADER_TIMEOUT", 5*time.Second),
		ReadTO:          p.dur("HTTP_READ_TIMEOUT", 15*time.Second),
		WriteTO:         p.dur("HTTP_WRITE_TIMEOUT", 30*time.Second),
		IdleTO:          p.dur("HTTP_IDLE_TIMEOUT", 60*time.Second),
		HandlerTimeout:  p.dur("HTTP_HANDLER_TIMEOUT", 10*time.Second),
		ShutdownTimeout: p.dur("HTTP_SHUTDOWN_TIMEOUT", 20*time.Second),
	}
	c.ShutdownDrainDelay = p.durAllowZero("SHUTDOWN_DRAIN_DELAY", 5*time.Second)

	if c.HandlerTimeout >= c.WriteTO {
		p.fail("HTTP_HANDLER_TIMEOUT must be shorter than HTTP_WRITE_TIMEOUT")
	}
	if c.DBLockTO >= c.DBStatementTO {
		p.fail("DB_LOCK_TIMEOUT must be shorter than DB_STATEMENT_TIMEOUT")
	}
	if c.DBStatementTO > c.DBTransactionTO {
		p.fail("DB_STATEMENT_TIMEOUT must not exceed DB_TRANSACTION_TIMEOUT")
	}

	switch c.Env {
	case EnvDevelopment, EnvTest, EnvProduction:
	case "":
		p.fail("APP_ENV is required (development|test|production)")
	default:
		p.fail("APP_ENV must be development, test or production")
	}

	lvl, ok := logx.ParseLevel(p.str("LOG_LEVEL", "info"))
	if !ok {
		p.fail("LOG_LEVEL must be debug, info, warn or error")
	}
	c.LogLevel = lvl

	if _, _, err := net.SplitHostPort(c.HTTPAddr); err != nil {
		p.fail("HTTP_ADDR must be host:port")
	}

	if c.DatabaseURL == "" {
		p.fail("DATABASE_URL is required")
	} else if u, err := url.Parse(c.DatabaseURL); err != nil || (u.Scheme != "postgres" && u.Scheme != "postgresql") || u.Host == "" {
		p.fail(invalidDatabaseURLWithoutEchoingValueOrParseError)
	}

	for _, o := range strings.Split(getenv("TRUSTED_ORIGINS"), ",") {
		o = strings.TrimSpace(o)
		if o == "" {
			continue
		}
		u, err := url.Parse(o)
		if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" ||
			(u.Path != "" && u.Path != "/") || u.RawQuery != "" || u.Fragment != "" || u.User != nil {
			p.fail(fmt.Sprintf("TRUSTED_ORIGINS entry %q must be scheme://host[:port]", o))
			continue
		}
		if c.Env == EnvProduction && u.Scheme != "https" {
			p.fail(fmt.Sprintf("TRUSTED_ORIGINS entry %q must use https in production", o))
			continue
		}
		c.TrustedOrigins = append(c.TrustedOrigins, u.Scheme+"://"+u.Host)
	}

	for _, cidr := range strings.Split(getenv("TRUSTED_PROXY_CIDRS"), ",") {
		cidr = strings.TrimSpace(cidr)
		if cidr == "" {
			continue
		}
		pfx, err := netip.ParsePrefix(cidr)
		if err != nil {
			if singleHost, aerr := netip.ParseAddr(cidr); aerr == nil {
				pfx, err = singleHost.Unmap().Prefix(singleHost.Unmap().BitLen())
			}
		}
		if err != nil {
			p.fail(fmt.Sprintf("TRUSTED_PROXY_CIDRS entry %q must be a CIDR (e.g. 10.0.0.0/8) or an IP address", cidr))
			continue
		}
		if pfx.Bits() == 0 {
			p.fail(fmt.Sprintf("TRUSTED_PROXY_CIDRS entry %q trusts every address; list only the proxy", cidr))
			continue
		}
		c.TrustedProxyCIDRs = append(c.TrustedProxyCIDRs, pfx.Masked())
	}

	switch v := strings.ToLower(p.str("PALEMO_ECOPA_ALLOW_INSECURE_HTTP", "false")); v {
	case "true", "1":
		c.EcopaAllowInsecureHTTP = true
	case "false", "0":
	default:
		p.fail("PALEMO_ECOPA_ALLOW_INSECURE_HTTP must be true or false")
	}
	if c.EcopaAllowInsecureHTTP && c.Env != EnvDevelopment {
		p.fail("PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true is only allowed with APP_ENV=development")
	}
	if v := strings.TrimSpace(getenv("PALEMO_PUBLIC_ORIGIN")); v != "" {
		o, ok := ValidOrigin(v, c.EcopaAllowInsecureHTTP)
		if !ok {
			p.fail("PALEMO_PUBLIC_ORIGIN must be an https origin (scheme://host[:port], no path; http only with PALEMO_ECOPA_ALLOW_INSECURE_HTTP in development)")
		}
		c.PublicOrigin = o
	}
	c.LocalInsecureCookies = localInsecureCookies(c.Env, c.PublicOrigin)
	kr, err := secretbox.ParseKeyring(getenv("PALEMO_SECRET_KEYS"))
	if err != nil {
		p.fail("PALEMO_SECRET_KEYS: " + err.Error())
	}
	c.SecretKeys = kr
	if c.Env == EnvProduction {
		if strings.TrimSpace(getenv("PALEMO_PUBLIC_ORIGIN")) == "" {
			p.fail("PALEMO_PUBLIC_ORIGIN is required in production")
		}
		if strings.TrimSpace(getenv("PALEMO_SECRET_KEYS")) == "" {
			p.fail("PALEMO_SECRET_KEYS is required in production")
		}
		if id, guessable := kr.GuessableID(); guessable {
			p.fail(fmt.Sprintf("PALEMO_SECRET_KEYS key %q is not random; generate it with: openssl rand -base64 32", id))
		}
	}
	switch m := PKCEMode(strings.ToLower(p.str("PALEMO_OIDC_PKCE", string(PKCEAuto)))); m {
	case PKCEAuto, PKCEOff:
		c.OIDCPKCE = m
	default:
		p.fail("PALEMO_OIDC_PKCE must be auto or off")
	}
	switch v := strings.ToLower(p.str("PALEMO_JOBS", "on")); v {
	case "on", "true", "1":
		c.JobsEnabled = true
	case "off", "false", "0":
	default:
		p.fail("PALEMO_JOBS must be on or off")
	}

	if err := errors.Join(p.errs...); err != nil {
		return nil, fmt.Errorf("invalid configuration: %w", err)
	}
	return c, nil
}

func localInsecureCookies(env Env, publicOrigin string) bool {
	return env == EnvDevelopment && strings.HasPrefix(publicOrigin, "http://")
}

func (c *Config) RedactedDatabaseURL() string { return RedactDatabaseURL(c.DatabaseURL) }

var secretQueryParams = map[string]bool{
	"password":    true,
	"sslpassword": true,
	"sslkey":      true,
}

func RedactDatabaseURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return logx.Redacted
	}
	if u.User != nil {
		if _, has := u.User.Password(); has {
			u.User = url.UserPassword(u.User.Username(), "xxxxx")
		}
	}
	if u.RawQuery != "" {
		q, err := url.ParseQuery(u.RawQuery)
		if err != nil {
			u.RawQuery = logx.Redacted
		} else {
			for k := range q {
				if secretQueryParams[strings.ToLower(k)] {
					q[k] = []string{"xxxxx"}
				}
			}
			u.RawQuery = q.Encode()
		}
	}
	u.Fragment, u.RawFragment = "", ""
	return u.String()
}

func (c *Config) LogValue() slog.Value {
	return slog.GroupValue(
		slog.String("env", string(c.Env)),
		slog.String("http_addr", c.HTTPAddr),
		slog.String("log_level", c.LogLevel.String()),
		slog.String("database", c.RedactedDatabaseURL()),
		slog.Int("db_max_conns", int(c.DBMaxConns)),
		slog.Duration("db_statement_timeout", c.DBStatementTO),
		slog.Duration("db_lock_timeout", c.DBLockTO),
		slog.Duration("db_transaction_timeout", c.DBTransactionTO),
		slog.Duration("handler_timeout", c.HandlerTimeout),
		slog.Duration("shutdown_drain_delay", c.ShutdownDrainDelay),
		slog.Any("trusted_origins", c.TrustedOrigins),
		slog.Any("trusted_proxy_cidrs", c.TrustedProxyCIDRs),
		slog.String("public_origin", c.PublicOrigin),
		slog.Any("secret_key_ids", c.SecretKeys.IDs()),
		slog.Bool("ecopa_allow_insecure_http", c.EcopaAllowInsecureHTTP),
		slog.String("oidc_pkce", string(c.OIDCPKCE)),
		slog.Bool("jobs_enabled", c.JobsEnabled),
		slog.Any("object_store", c.ObjectStore),
		slog.Any("upload", c.Upload),
	)
}

const invalidDatabaseURLWithoutEchoingValueOrParseError = "DATABASE_URL must be a postgres:// URL"

type parser struct {
	getenv func(string) string
	errs   []error
}

func (p *parser) fail(msg string) { p.errs = append(p.errs, errors.New(msg)) }

func (p *parser) str(key, def string) string {
	if v := strings.TrimSpace(p.getenv(key)); v != "" {
		return v
	}
	return def
}

func (p *parser) dur(key string, def time.Duration) time.Duration {
	v := strings.TrimSpace(p.getenv(key))
	if v == "" {
		return def
	}
	d, err := time.ParseDuration(v)
	if err != nil || d <= 0 || d > time.Hour {
		p.fail(key + " must be a positive duration up to 1h (e.g. 15s)")
		return def
	}
	return d
}

func (p *parser) durAllowZero(key string, def time.Duration) time.Duration {
	v := strings.TrimSpace(p.getenv(key))
	if v == "" {
		return def
	}
	d, err := time.ParseDuration(v)
	if err != nil || d < 0 || d > time.Minute {
		p.fail(key + " must be a duration in [0, 1m] (e.g. 5s)")
		return def
	}
	return d
}

func (p *parser) intRange(key string, def, lo, hi int) int {
	v := strings.TrimSpace(p.getenv(key))
	if v == "" {
		return def
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < lo || n > hi {
		p.fail(fmt.Sprintf("%s must be an integer in [%d, %d]", key, lo, hi))
		return def
	}
	return n
}
