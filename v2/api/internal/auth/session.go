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

const CookieName = cookies.SessionName

const DevLoginGrantSQL = `GRANT EXECUTE ON FUNCTION auth_dev_login_lookup(text) TO palemo_app`

const (
	tokenBytes  = 32
	tokenLength = 43
	touchEvery  = time.Minute
)

type Config struct {
	IdleTimeout     time.Duration
	AbsoluteTimeout time.Duration
	Cookies         cookies.Policy
}

var DefaultConfig = Config{IdleTimeout: 60 * time.Minute, AbsoluteTimeout: 12 * time.Hour}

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

type Identity struct {
	SessionID           uuid.UUID
	Principal           authz.Principal
	Email               string
	Name                string
	Locale              string
	LocaleFollowBrowser bool
	BrowserLocale       string
	Theme               string
	WorkspaceTabs       bool
	Provider            Provider
	EcopaLinked         bool
}

type Provider string

const (
	ProviderDev   Provider = "dev"
	ProviderEcopa Provider = "ecopa"
)

type LoginParams struct {
	TenantID uuid.UUID
	UserID   uuid.UUID
	Provider Provider
	OIDCSid  string
}

type identityKey struct{}

func IdentityFrom(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(identityKey{}).(Identity)
	return id, ok
}

type Service struct {
	pool   *pgxpool.Pool
	cfg    Config
	logger *slog.Logger
	now    func() time.Time
}

func NewService(pool *pgxpool.Pool, cfg Config, logger *slog.Logger) *Service {
	if logger == nil {
		logger = slog.Default()
	}
	return &Service{pool: pool, cfg: cfg, logger: logger, now: time.Now}
}

func (s *Service) Config() Config { return s.cfg }

func (s *Service) Cookies() cookies.Policy { return s.cfg.Cookies }

func newToken() (string, []byte, error) {
	b := make([]byte, tokenBytes)
	if _, err := rand.Read(b); err != nil {
		return "", nil, err
	}
	tok := base64.RawURLEncoding.EncodeToString(b)
	h := sha256.Sum256([]byte(tok))
	return tok, h[:], nil
}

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

func (s *Service) Login(ctx context.Context, r *http.Request, tenantID, userID uuid.UUID) (string, error) {
	var cookie string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		cookie, err = s.CreateSession(ctx, tx, r, LoginParams{TenantID: tenantID, UserID: userID, Provider: ProviderDev})
		return err
	})
	return cookie, err
}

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

func RevokeUserSessions(ctx context.Context, tx pgx.Tx, tenantID, userID uuid.UUID) (int64, error) {
	n, err := q.New(tx).RevokeUserSessions(ctx, q.RevokeUserSessionsParams{TenantID: tenantID, UserID: userID})
	if err != nil {
		return 0, fmt.Errorf("revoke user sessions: %w", err)
	}
	return n, nil
}

func RevokeAllForUser(ctx context.Context, tx pgx.Tx, tenantID, userID uuid.UUID) (int64, error) {
	return RevokeUserSessions(ctx, tx, tenantID, userID)
}

type SessionRef struct {
	TenantID uuid.UUID
	UserID   uuid.UUID
}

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

func (s *Service) ClearCookie() string { return s.cfg.Cookies.Clear(cookies.Session) }

func (id Identity) ResolvedLocale() string {
	if !id.LocaleFollowBrowser {
		return id.Locale
	}
	if id.BrowserLocale != "" {
		return id.BrowserLocale
	}
	return "en"
}

var supportedLocales = []string{"en", "id"}

const maxAcceptLanguageEntries = 32

func NegotiateLocale(header string) string {
	best, bestQ := "", 0.0
	for i, part := range strings.SplitN(header, ",", maxAcceptLanguageEntries+1) {
		if i == maxAcceptLanguageEntries {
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
