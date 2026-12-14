// Package auth owns server-side sessions (PLAN K4, §2c): opaque 32-byte
// random tokens in the __Host-palemo_session cookie, only the SHA-256 hash
// stored; idle (60 min) and absolute (12 h) expiry; rotation on login;
// logout / logout-all / admin revoke; revocation on deactivation in the
// caller's transaction; and the per-request principal loaded from the DB.
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/cookies"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
)

// CookieName is the secure session cookie name. The __Host- prefix forces
// Secure, Path=/ and no Domain in browsers. The name actually used comes
// from Config.Cookies (cookies.Policy): it differs only in the local
// insecure development mode.
const CookieName = cookies.SessionName

// DevLoginGrantSQL lets the runtime role execute the dev login lookup. It is
// revoked after migrations (000007) so no migrated database, production
// included, exposes the cross-tenant lookup; only the dev seed (owner role,
// never with APP_ENV=production) and tests of the tagged build run it.
const DevLoginGrantSQL = `GRANT EXECUTE ON FUNCTION auth_dev_login_lookup(text) TO palemo_app`

const (
	tokenBytes  = 32
	tokenLength = 43 // base64url without padding of 32 bytes
	// touchEvery throttles last_seen_at / idle expiry updates.
	touchEvery = time.Minute
)

// Config holds session lifetimes.
type Config struct {
	IdleTimeout     time.Duration // default 60 min
	AbsoluteTimeout time.Duration // default 12 h
	// Cookies names the session cookie and sets its attributes. The zero
	// value is the secure policy; main sets it from config.
	Cookies cookies.Policy
}

// DefaultConfig is PLAN §2c: idle 60 min, absolute 12 h.
var DefaultConfig = Config{IdleTimeout: 60 * time.Minute, AbsoluteTimeout: 12 * time.Hour}

// LoadConfig reads SESSION_IDLE_TIMEOUT and SESSION_ABSOLUTE_TIMEOUT
// (Go durations). Empty values use DefaultConfig.
func LoadConfig(getenv func(string) string) (Config, error) {
	c := DefaultConfig
	for _, v := range []struct {
		name string
		dst  *time.Duration
		min  time.Duration
		max  time.Duration
	}{
		{"SESSION_IDLE_TIMEOUT", &c.IdleTimeout, time.Minute, 24 * time.Hour},
		{"SESSION_ABSOLUTE_TIMEOUT", &c.AbsoluteTimeout, time.Minute, 30 * 24 * time.Hour},
	} {
		s := strings.TrimSpace(getenv(v.name))
		if s == "" {
			continue
		}
		d, err := time.ParseDuration(s)
		if err != nil || d < v.min || d > v.max {
			return Config{}, fmt.Errorf("%s must be a duration between %s and %s", v.name, v.min, v.max)
		}
		*v.dst = d
	}
	if c.IdleTimeout > c.AbsoluteTimeout {
		return Config{}, errors.New("SESSION_IDLE_TIMEOUT must not exceed SESSION_ABSOLUTE_TIMEOUT")
	}
	return c, nil
}

// Identity is the authenticated caller of one request: the session and the
// principal plus profile fields, all loaded from the DB on every request.
type Identity struct {
	SessionID uuid.UUID
	Principal authz.Principal
	Email     string
	Name      string
	// Locale is the stored locale (users.locale: the last explicit choice,
	// default "en"). Use ResolvedLocale for the UI language.
	Locale string
	// LocaleFollowBrowser: the user cleared the choice (Me.locale_preference
	// null); the UI language follows BrowserLocale.
	LocaleFollowBrowser bool
	// BrowserLocale is the best supported match of the request's
	// Accept-Language ("" when absent or nothing matches; set by Resolve).
	BrowserLocale string
	Theme         string
	// Provider is how the session was authenticated (Me.identity_provider).
	Provider Provider
	// EcopaLinked: the user row has an Ecopa subject (users.ecopa_sub).
	EcopaLinked bool
}

// Provider is sessions.identity_provider.
type Provider string

const (
	ProviderDev   Provider = "dev"
	ProviderEcopa Provider = "ecopa"
)

// LoginParams describes a session to create.
type LoginParams struct {
	TenantID uuid.UUID
	UserID   uuid.UUID
	Provider Provider // ProviderDev when empty
	// OIDCSid is the IdP session id ("" when the IdP sends none, e.g. Ecopa).
	OIDCSid string
}

type identityKey struct{}

// IdentityFrom returns the identity set by the session middleware.
func IdentityFrom(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(identityKey{}).(Identity)
	return id, ok
}

// Service manages sessions.
type Service struct {
	pool   *pgxpool.Pool
	cfg    Config
	logger *slog.Logger
	now    func() time.Time
}

// NewService returns a session service.
func NewService(pool *pgxpool.Pool, cfg Config, logger *slog.Logger) *Service {
	if logger == nil {
		logger = slog.Default()
	}
	return &Service{pool: pool, cfg: cfg, logger: logger, now: time.Now}
}

// Config returns the session lifetimes.
func (s *Service) Config() Config { return s.cfg }

// Cookies returns the cookie policy shared by every cookie writer/reader.
func (s *Service) Cookies() cookies.Policy { return s.cfg.Cookies }

// newToken returns a random token and its SHA-256 hash.
func newToken() (string, []byte, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", nil, err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	h := sha256.Sum256([]byte(tok))
	return tok, h[:], nil
}

// hashCookie validates the cookie format and returns its hash.
func (s *Service) hashCookie(r *http.Request) ([]byte, bool) {
	v, ok := s.cfg.Cookies.Read(r, cookies.Session)
	if !ok || len(v) != tokenLength {
		return nil, false
	}
	if _, err := base64.RawURLEncoding.DecodeString(v); err != nil {
		return nil, false
	}
	h := sha256.Sum256([]byte(v))
	return h[:], true
}

// Create starts a session for user (tenant from the trusted lookup) and
// returns the raw token for the cookie. It must be called with the old
// session (if any) already revoked: see Login.
func (s *Service) create(ctx context.Context, tx pgx.Tx, lp LoginParams) (string, time.Time, error) {
	tok, hash, err := newToken()
	if err != nil {
		return "", time.Time{}, fmt.Errorf("session token: %w", err)
	}
	now := s.now()
	abs := now.Add(s.cfg.AbsoluteTimeout)
	idle := now.Add(s.cfg.IdleTimeout)
	if idle.After(abs) {
		idle = abs
	}
	provider := lp.Provider
	if provider == "" {
		provider = ProviderDev
	}
	sid := pgtype.Text{String: lp.OIDCSid, Valid: lp.OIDCSid != ""}
	row, err := q.New(tx).CreateSession(ctx, q.CreateSessionParams{
		TenantID: lp.TenantID, UserID: lp.UserID, TokenHash: hash,
		OidcSid: sid, IdentityProvider: string(provider),
		IdleExpiresAt: pgtype.Timestamptz{Time: idle, Valid: true},
		ExpiresAt:     pgtype.Timestamptz{Time: abs, Valid: true},
	})
	if err != nil {
		return "", time.Time{}, fmt.Errorf("create session: %w", err)
	}
	return tok, row.ExpiresAt.Time, nil
}

// Login rotates the session: the presented session (if any, any user) is
// revoked and a new one is created for (tenantID, userID). Returns the
// Set-Cookie value.
func (s *Service) Login(ctx context.Context, r *http.Request, tenantID, userID uuid.UUID) (string, error) {
	var cookie string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		cookie, err = s.CreateSession(ctx, tx, r, LoginParams{TenantID: tenantID, UserID: userID, Provider: ProviderDev})
		return err
	})
	return cookie, err
}

// CreateSession rotates and creates a session inside the caller's
// transaction tx (e.g. the Ecopa callback/onboarding transaction that just
// upserted the user, so the user change, its audit event and the session
// commit together): the session presented on r (if any, any user) is
// revoked, a new one is created for lp, and the Set-Cookie value of the new
// session cookie is returned. The caller must already have verified the
// user is allowed to sign in (identity_status, app_access_status,
// deactivated_at); the session middleware re-checks on every request.
// sessions has no RLS, so tx may be a tenant transaction or a plain one.
func (s *Service) CreateSession(ctx context.Context, tx pgx.Tx, r *http.Request, lp LoginParams) (string, error) {
	if lp.TenantID == uuid.Nil() || lp.UserID == uuid.Nil() {
		return "", errors.New("auth: CreateSession needs tenant and user")
	}
	switch lp.Provider {
	case "", ProviderDev, ProviderEcopa:
	default:
		return "", fmt.Errorf("auth: unknown identity provider %q", lp.Provider)
	}
	if r != nil {
		if hash, ok := s.hashCookie(r); ok {
			if old, err := q.New(tx).GlobalGetActiveSessionByTokenHash(ctx, hash); err == nil {
				if _, err := q.New(tx).RevokeSession(ctx, q.RevokeSessionParams{TenantID: old.TenantID, ID: old.ID}); err != nil {
					return "", fmt.Errorf("revoke previous session: %w", err)
				}
			} else if !errors.Is(err, pgx.ErrNoRows) {
				return "", fmt.Errorf("lookup previous session: %w", err)
			}
		}
	}
	tok, exp, err := s.create(ctx, tx, lp)
	if err != nil {
		return "", err
	}
	return s.setCookie(tok, exp, s.now()), nil
}

// Logout revokes the current session (idempotent) and returns the clearing cookie.
func (s *Service) Logout(ctx context.Context) (string, error) {
	id, ok := IdentityFrom(ctx)
	if !ok {
		return "", apperr.ErrUnauthenticated
	}
	_, err := q.New(s.pool).RevokeSession(ctx, q.RevokeSessionParams{TenantID: id.Principal.TenantID, ID: id.SessionID})
	if err != nil {
		return "", fmt.Errorf("revoke session: %w", err)
	}
	return s.ClearCookie(), nil
}

// LogoutAll revokes every session of the caller and returns the clearing cookie.
func (s *Service) LogoutAll(ctx context.Context) (string, error) {
	id, ok := IdentityFrom(ctx)
	if !ok {
		return "", apperr.ErrUnauthenticated
	}
	if _, err := q.New(s.pool).RevokeUserSessions(ctx, q.RevokeUserSessionsParams{
		TenantID: id.Principal.TenantID, UserID: id.Principal.UserID,
	}); err != nil {
		return "", fmt.Errorf("revoke sessions: %w", err)
	}
	return s.ClearCookie(), nil
}

// RevokeUserSessions revokes every live session of userID in tx (the
// caller's tenant transaction). Call it from user deactivation and role
// changes in the same transaction as the user update and its audit event,
// and from DELETE /users/{id}/sessions. Returns the number revoked.
func RevokeUserSessions(ctx context.Context, tx pgx.Tx, tenantID, userID uuid.UUID) (int64, error) {
	n, err := q.New(tx).RevokeUserSessions(ctx, q.RevokeUserSessionsParams{TenantID: tenantID, UserID: userID})
	if err != nil {
		return 0, fmt.Errorf("revoke user sessions: %w", err)
	}
	return n, nil
}

// RevokeAllForUser revokes every live session of (tenantID, userID) in tx
// (Ecopa webhook user.disabled/deleted, app.access.revoked, platform_admin
// change, back-channel logout by sub, reconciliation). Same as
// RevokeUserSessions; named for the phase-8 callers. Returns the number
// revoked. Uses sessions_user_idx.
func RevokeAllForUser(ctx context.Context, tx pgx.Tx, tenantID, userID uuid.UUID) (int64, error) {
	return RevokeUserSessions(ctx, tx, tenantID, userID)
}

// SessionRef identifies the owner of a revoked session.
type SessionRef struct {
	TenantID uuid.UUID
	UserID   uuid.UUID
}

// RevokeByOIDCSid revokes every live session created with this IdP session
// id (back-channel logout tokens that carry sid; Ecopa never sends one) in
// tx, across tenants, and returns the owners of the revoked sessions (one
// entry per session) so the caller can audit per tenant. Empty sid → nil.
func RevokeByOIDCSid(ctx context.Context, tx pgx.Tx, sid string) ([]SessionRef, error) {
	if sid == "" {
		return nil, nil
	}
	rows, err := q.New(tx).GlobalRevokeSessionsByOIDCSid(ctx, sid)
	if err != nil {
		return nil, fmt.Errorf("revoke sessions by sid: %w", err)
	}
	out := make([]SessionRef, len(rows))
	for i, r := range rows {
		out[i] = SessionRef{TenantID: r.TenantID, UserID: r.UserID}
	}
	return out, nil
}

func (s *Service) setCookie(token string, expires, now time.Time) string {
	return s.cfg.Cookies.Set(cookies.Session, token, max(int(expires.Sub(now).Seconds()), 1))
}

// ClearCookie returns a Set-Cookie value that deletes the session cookie.
func (s *Service) ClearCookie() string { return s.cfg.Cookies.Clear(cookies.Session) }

// ResolvedLocale is Me.locale: the explicit choice, or (when following the
// browser) the Accept-Language match, falling back to "en".
func (id Identity) ResolvedLocale() string {
	if !id.LocaleFollowBrowser {
		return id.Locale
	}
	if id.BrowserLocale != "" {
		return id.BrowserLocale
	}
	return "en"
}

// supportedLocales are the Locale enum values.
var supportedLocales = []string{"en", "id"}

// NegotiateLocale returns the supported locale ("en" or "id") with the
// highest q-value in an Accept-Language header (primary subtag match,
// case-insensitive; earlier wins on ties), or "" when none matches. The
// header is bounded: at most the first 32 entries are read.
func NegotiateLocale(header string) string {
	best, bestQ := "", 0.0
	for i, part := range strings.SplitN(header, ",", 33) {
		if i == 32 {
			break
		}
		tag, params, _ := strings.Cut(strings.TrimSpace(part), ";")
		qv := 1.0
		if v, ok := strings.CutPrefix(strings.TrimSpace(params), "q="); ok {
			f, err := strconv.ParseFloat(strings.TrimSpace(v), 64)
			if err != nil || f < 0 || f > 1 {
				continue
			}
			qv = f
		}
		primary, _, _ := strings.Cut(strings.ToLower(strings.TrimSpace(tag)), "-")
		if qv > bestQ && slices.Contains(supportedLocales, primary) {
			best, bestQ = primary, qv
		}
	}
	return best
}
