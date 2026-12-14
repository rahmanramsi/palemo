// Package config loads and validates process configuration from the
// environment. It is parsed exactly once in main and passed explicitly;
// there are no package-level globals. Loading fails fast on any invalid value.
//
// The runtime API deliberately does not read MIGRATE_DATABASE_URL: migrations
// run as the schema owner role through a separate tool, never from the API.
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

	"github.com/palemo/palemo/v2/api/internal/platform/logx"
	"github.com/palemo/palemo/v2/api/internal/platform/secretbox"
)

// Env is the deployment environment.
type Env string

const (
	EnvDevelopment Env = "development"
	EnvTest        Env = "test"
	EnvProduction  Env = "production"
)

// Config is the validated process configuration.
type Config struct {
	Env      Env
	HTTPAddr string
	LogLevel slog.Level

	// DatabaseURL is the runtime connection (non-owner role without BYPASSRLS).
	// Secret: never log it; use RedactedDatabaseURL.
	DatabaseURL     string
	DBMaxConns      int32
	DBStatementTO   time.Duration // statement_timeout (second layer to ALTER ROLE … SET)
	DBLockTO        time.Duration // lock_timeout
	DBTransactionTO time.Duration // transaction_timeout (PostgreSQL 17+)
	DBIdleInTxTO    time.Duration // idle_in_transaction_session_timeout
	DBConnectTO     time.Duration
	TrustedOrigins  []string // extra origins allowed by CrossOriginProtection
	// TrustedProxyCIDRs lists reverse proxies whose X-Forwarded-For and
	// X-Request-Id are honoured (TRUSTED_PROXY_CIDRS, comma-separated; default
	// empty = trust no proxy, use the TCP peer address).
	TrustedProxyCIDRs []netip.Prefix
	MaxBodyBytes      int64 // global request body cap (per-route limits may be lower)
	ReadHeaderTO      time.Duration
	ReadTO            time.Duration
	WriteTO           time.Duration
	IdleTO            time.Duration
	// HandlerTimeout is the default per-request context deadline (below WriteTO).
	HandlerTimeout time.Duration
	// ShutdownDrainDelay is how long /readyz reports 503 before Server.Shutdown
	// starts, so load balancers stop routing new requests first.
	ShutdownDrainDelay time.Duration
	ShutdownTimeout    time.Duration

	// --- Phase 8 (Ecopa) and background jobs (wave 5) ---

	// PublicOrigin is the public origin of this instance (PALEMO_PUBLIC_ORIGIN,
	// "https://host[:port]", no path). It is the Ecopa base_url, the OIDC
	// redirect URI origin and the expected ID/logout token audience. Empty:
	// Ecopa SSO cannot be started (auth config reports ecopa_enabled=false).
	PublicOrigin string
	// SecretKeys is the master keyring for encrypted instance secrets
	// (PALEMO_SECRET_KEYS="<key_id>:<base64 32 bytes>[,…]"; first key
	// encrypts). nil when unset. Never logged (only key ids).
	SecretKeys *secretbox.Keyring
	// EcopaAllowInsecureHTTP allows http:// Ecopa/base URLs (fake Ecopa,
	// local Keycloak). Only accepted with APP_ENV=development
	// (PALEMO_ECOPA_ALLOW_INSECURE_HTTP=true).
	EcopaAllowInsecureHTTP bool
	// OIDCPKCE is PALEMO_OIDC_PKCE: "auto" (default; PKCE S256 only when the
	// discovery document advertises it, ECOPA.md P1) or "off" (imitate Ecopa
	// against an IdP that supports PKCE, e.g. local Keycloak).
	OIDCPKCE PKCEMode
	// JobsEnabled runs the River client (periodic cleanup, audit retention,
	// Ecopa reconciliation) in this process (PALEMO_JOBS=on|off, default on).
	JobsEnabled bool
	// LocalInsecureCookies drops the "__Host-" prefix and the Secure
	// attribute from the session, OIDC binding and onboarding cookies
	// (internal/platform/cookies) because Safari/WebKit does not store
	// Secure cookies on http://localhost. Derived, never set directly: true
	// only with APP_ENV=development and an http PALEMO_PUBLIC_ORIGIN (which
	// itself requires PALEMO_ECOPA_ALLOW_INSECURE_HTTP, development only).
	LocalInsecureCookies bool
}

// PKCEMode is the PALEMO_OIDC_PKCE setting.
type PKCEMode string

const (
	PKCEAuto PKCEMode = "auto"
	PKCEOff  PKCEMode = "off"
)

// OwnerDatabaseURL returns the schema-owner DSN for CLI subcommands
// (`palemo-api ecopa …`): PALEMO_DB_OWNER_URL, falling back to
// MIGRATE_DATABASE_URL. The HTTP server never calls it. Secret: never log.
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

// ValidOrigin reports whether s is a bare origin "scheme://host[:port]"
// (no path except "/", query, fragment or userinfo) with an allowed scheme:
// https, or http when allowHTTP. It returns the normalized origin.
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

// ValidDevIssuerURL accepts an absolute http(s) URL with an optional path
// (e.g. a Keycloak realm http://localhost:8180/realms/palemo-dev) and
// returns it without a trailing slash. Only for development interop: callers
// use it only when PALEMO_ECOPA_ALLOW_INSECURE_HTTP is on (development only);
// Ecopa itself is always a plain origin (ValidOrigin).
func ValidDevIssuerURL(s string) (string, bool) {
	u, err := url.Parse(strings.TrimSpace(s))
	if err != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		u.Opaque != "" || (u.Scheme != "https" && u.Scheme != "http") || strings.Contains(u.Path, "..") {
		return "", false
	}
	return u.Scheme + "://" + strings.ToLower(u.Host) + strings.TrimSuffix(u.EscapedPath(), "/"), true
}

// Load reads configuration using getenv (os.Getenv when nil).
func Load(getenv func(string) string) (*Config, error) {
	if getenv == nil {
		getenv = os.Getenv
	}
	p := parser{getenv: getenv}

	c := &Config{
		Env:             Env(strings.TrimSpace(getenv("APP_ENV"))),
		HTTPAddr:        p.str("HTTP_ADDR", "127.0.0.1:8081"),
		DatabaseURL:     strings.TrimSpace(getenv("DATABASE_URL")),
		DBMaxConns:      int32(p.intRange("DB_MAX_CONNS", 10, 1, 200)), //nolint:gosec // bounded to [1, 200] by intRange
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

	// Inner limits must be shorter than outer ones so a controlled error
	// (problem+json) is produced before the connection is cut.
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
		// Do not include the value or the parse error: both may contain the password.
		p.fail("DATABASE_URL must be a postgres:// URL")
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
			// A bare address means a single host.
			if a, aerr := netip.ParseAddr(cidr); aerr == nil {
				pfx, err = a.Unmap().Prefix(a.Unmap().BitLen())
			}
		}
		if err != nil {
			p.fail(fmt.Sprintf("TRUSTED_PROXY_CIDRS entry %q must be a CIDR (e.g. 10.0.0.0/8) or an IP address", cidr))
			continue
		}
		c.TrustedProxyCIDRs = append(c.TrustedProxyCIDRs, pfx.Masked())
	}

	// Phase 8 (Ecopa) / jobs.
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
		p.fail("PALEMO_SECRET_KEYS: " + err.Error()) // never contains key material
	}
	c.SecretKeys = kr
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

// localInsecureCookies is the only place that decides the local insecure
// cookie mode: development and an http public origin, nothing else.
func localInsecureCookies(env Env, publicOrigin string) bool {
	return env == EnvDevelopment && strings.HasPrefix(publicOrigin, "http://")
}

// RedactedDatabaseURL returns DATABASE_URL with every password masked.
func (c *Config) RedactedDatabaseURL() string { return RedactDatabaseURL(c.DatabaseURL) }

// secretQueryParams are libpq/pgx connection parameters that carry secrets.
var secretQueryParams = map[string]bool{
	"password":    true,
	"sslpassword": true,
	"sslkey":      true, // a path, but may be an inline key in some drivers
}

// RedactDatabaseURL masks the password in a postgres URL, both in the
// userinfo (postgres://user:pw@host) and in query parameters
// (?password=pw, ?sslpassword=pw). Anything that does not parse as a URL is
// replaced entirely, so a malformed value can never leak.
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

// LogValue implements slog.LogValuer so a *Config can be logged without
// leaking secrets.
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
	)
}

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

// durAllowZero is dur but also accepts 0 (feature off).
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
