package auth

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/jackc/pgx/v5"

	"github.com/palemo/palemo/v2/api/internal/authz"
	"github.com/palemo/palemo/v2/api/internal/platform/apperr"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/platform/tz"
)

// Principal loading (PLAN §2c: role, status and division assignments are read
// from the DB on every request). After the session lookup (sessions has no
// RLS) the tenant-scoped reads run as ONE pipelined batch: Postgres executes
// the statements before the single Sync in one implicit transaction, so
// set_config(..., true) is transaction-local exactly as in db.InTenantTx and
// cannot leak to the next borrower of the connection. The queries keep the
// explicit tenant_id filter and RLS applies as a second layer.
const (
	sqlSetTenant = `SELECT set_config('app.tenant_id', $1, true)`

	sqlPrincipal = `SELECT u.role, u.email, u.display_name, u.locale, u.locale_follow_browser, u.theme,
       (u.deactivated_at IS NOT NULL OR u.identity_status <> 'active' OR u.app_access_status <> 'active') AS blocked,
       u.platform_admin, u.ecopa_sub IS NOT NULL AS ecopa_linked,
       ARRAY(SELECT ds.division_id
             FROM division_supervisors ds
             JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL
             WHERE ds.tenant_id = $1 AND ds.user_id = $2 AND u.role = 'supervisor'
             ORDER BY ds.division_id LIMIT 1000) AS supervised,
       ARRAY(SELECT DISTINCT t.division_id
             FROM team_members tm
             JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
             JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
             WHERE tm.tenant_id = $1 AND tm.user_id = $2
             ORDER BY t.division_id LIMIT 1000) AS member,
       ARRAY(SELECT d.id
             FROM divisions d
             WHERE d.tenant_id = $1 AND d.archived_at IS NOT NULL AND d.deleted_at IS NULL
             ORDER BY d.id LIMIT 1000) AS archived,
       (SELECT tn.timezone FROM tenants tn WHERE tn.id = $1) AS timezone
FROM users u
WHERE u.tenant_id = $1 AND u.id = $2`

	// Sliding idle expiry, throttled in SQL to once per minute and capped at
	// the absolute expiry.
	sqlTouch = `UPDATE sessions
SET last_seen_at = now(), idle_expires_at = least(expires_at, now() + make_interval(secs => $3))
WHERE tenant_id = $1 AND id = $2 AND revoked_at IS NULL AND last_seen_at < now() - make_interval(secs => $4)`
)

// ErrNoSession is 401 unauthenticated: no valid session.
var ErrNoSession = apperr.New(apperr.ErrUnauthenticated, httpx.CodeUnauthenticated, "Sign in to continue.")

// Resolve returns the identity for the session cookie on r, or ErrNoSession.
func (s *Service) Resolve(ctx context.Context, r *http.Request) (Identity, error) {
	hash, ok := s.hashCookie(r)
	if !ok {
		return Identity{}, ErrNoSession
	}
	sess, err := q.New(s.pool).GlobalGetActiveSessionByTokenHash(ctx, hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return Identity{}, ErrNoSession
	}
	if err != nil {
		return Identity{}, fmt.Errorf("session lookup: %w", err)
	}

	id, err := s.load(ctx, sess.TenantID, sess.UserID, sess.ID, true)
	if err != nil {
		return Identity{}, err
	}
	id.Provider = Provider(sess.IdentityProvider)
	id.BrowserLocale = NegotiateLocale(r.Header.Get("Accept-Language"))
	return id, nil
}

// LoadIdentity loads the identity of (tenantID, userID) after a login that
// created a session in a transaction that has COMMITTED (e.g. the Ecopa
// workspace onboarding answering 201 with Me). Provider is set to provider;
// SessionID stays zero. A blocked user (deactivated, identity not active,
// App Access revoked) → ErrNoSession.
func (s *Service) LoadIdentity(ctx context.Context, tenantID, userID uuid.UUID, provider Provider) (Identity, error) {
	id, err := s.load(ctx, tenantID, userID, uuid.Nil(), false)
	if err != nil {
		return Identity{}, err
	}
	id.Provider = provider
	return id, nil
}

// load reads the principal of userID in one pipelined batch (see above) and
// optionally slides the session's idle expiry.
func (s *Service) load(ctx context.Context, tenantID, userID, sessionID uuid.UUID, touch bool) (Identity, error) {
	b := &pgx.Batch{}
	b.Queue(sqlSetTenant, tenantID.String())
	b.Queue(sqlPrincipal, tenantID, userID)
	if touch {
		b.Queue(sqlTouch, tenantID, sessionID, s.cfg.IdleTimeout.Seconds(), touchEvery.Seconds())
	}
	br := s.pool.SendBatch(ctx, b)
	id := Identity{SessionID: sessionID}
	var (
		role        string
		deactivated bool
		timezone    *string
	)
	_, err := br.Exec()
	if err == nil {
		err = br.QueryRow().Scan(&role, &id.Email, &id.Name, &id.Locale, &id.LocaleFollowBrowser, &id.Theme, &deactivated,
			&id.Principal.PlatformAdmin, &id.EcopaLinked, &id.Principal.SupervisedDivisionIDs, &id.Principal.MemberDivisionIDs, &id.Principal.ArchivedDivisionIDs, &timezone)
	}
	if err == nil && touch {
		_, err = br.Exec()
	}
	if cerr := br.Close(); err == nil {
		err = cerr
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return Identity{}, ErrNoSession // user row gone (cannot happen with the FK, fail closed)
	}
	if err != nil {
		return Identity{}, fmt.Errorf("load principal: %w", err)
	}
	// Deactivated locally, or disabled/deleted in Ecopa, or App Access revoked
	// (ECOPA.md §7): second layer behind session revocation.
	if deactivated {
		return Identity{}, ErrNoSession
	}
	id.Principal.TenantID = tenantID
	id.Principal.UserID = userID
	id.Principal.Role = authz.Role(role)
	id.Principal.TimeZone = tz.Default
	if timezone != nil {
		id.Principal.TimeZone = *timezone
	}
	id.Principal.Location = tz.LoadOrDefault(id.Principal.TimeZone)
	if !id.Principal.Role.Valid() {
		return Identity{}, ErrNoSession
	}
	return id, nil
}

// WithIdentity returns ctx carrying id and its principal, tenant and actor
// (for authz, audit and logs).
func WithIdentity(ctx context.Context, id Identity) context.Context {
	ctx = context.WithValue(ctx, identityKey{}, id)
	ctx = authz.WithPrincipal(ctx, id.Principal)
	ctx = reqctx.WithTenantID(ctx, id.Principal.TenantID)
	// Also fill the per-request log holder so the access/panic log lines
	// (logged with the outer context) carry tenant_id/actor_id.
	reqctx.InfoFrom(ctx).SetIdentity(id.Principal.TenantID, id.Principal.UserID)
	return reqctx.WithActorID(ctx, id.Principal.UserID)
}

// FailureLimit throttles failed session resolutions (nil funcs = no limit).
// Blocked runs before the session lookup of a request without a session
// cookie and, when the client has no budget left, writes the response (429)
// and returns true. Charge runs after a
// failed resolution of a sent or required session and returns false when it
// wrote the response (429).
type FailureLimit struct {
	Blocked func(http.ResponseWriter, *http.Request) bool
	Charge  func(http.ResponseWriter, *http.Request) bool
}

// Middleware resolves the session for every route under basePath according
// to its policy (authz.Policies): AuthRequired → 401 problem without a valid
// session; AuthOptional → anonymous when absent/invalid; AuthNone → not
// resolved. Requests under basePath that match no route pass through to the
// router (404/405 problem). pattern returns the mux pattern for r.
func (s *Service) Middleware(basePath string, ix *authz.PolicyIndex, pattern func(*http.Request) string, logger *slog.Logger, fl FailureLimit) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if !strings.HasPrefix(r.URL.Path, basePath+"/") {
				next.ServeHTTP(w, r)
				return
			}
			pat := pattern(r)
			if pat == "" {
				next.ServeHTTP(w, r)
				return
			}
			pol, ok := ix.Lookup(pat)
			if !ok { // registered route without a policy: fail closed
				httpx.WriteError(w, r, logger, fmt.Errorf("auth: no policy for route %s", pat))
				return
			}
			if pol.Auth == authz.AuthNone {
				next.ServeHTTP(w, r)
				return
			}
			_, hasCookie := s.hashCookie(r)
			limited := pol.Auth == authz.AuthRequired || hasCookie
			// Only cookie-less requests are refused up front. A request that
			// carries a cookie is always resolved (one indexed hash lookup), so
			// a valid session is never throttled by failures of other clients
			// behind the same IP/NAT; an invalid one is charged and gets 429
			// once the IP's failure budget is spent.
			if limited && !hasCookie && fl.Blocked != nil && fl.Blocked(w, r) {
				return
			}
			id, err := s.Resolve(r.Context(), r)
			if errors.Is(err, apperr.ErrUnauthenticated) && limited && fl.Charge != nil && !fl.Charge(w, r) {
				return
			}
			switch {
			case err == nil:
				next.ServeHTTP(w, r.WithContext(WithIdentity(r.Context(), id)))
			case errors.Is(err, apperr.ErrUnauthenticated) && pol.Auth == authz.AuthOptional:
				next.ServeHTTP(w, r)
			default:
				httpx.WriteError(w, r, logger, err)
			}
		})
	}
}

// Cleanup deletes expired sessions and idempotency keys in small batches
// every interval until ctx is cancelled (PLAN §2c). Errors are logged.
func (s *Service) Cleanup(ctx context.Context, interval time.Duration) {
	const batch = 1000
	t := time.NewTicker(interval)
	defer t.Stop()
	for {
		s.cleanupOnce(ctx, batch)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}

func (s *Service) cleanupOnce(ctx context.Context, batch int32) {
	qq := q.New(s.pool)
	for range 100 { // at most 100 batches per run
		n, err := qq.GlobalDeleteExpiredSessions(ctx, batch)
		if err != nil {
			if ctx.Err() == nil {
				s.logger.WarnContext(ctx, "session cleanup failed", slog.String("error", err.Error()))
			}
			break
		}
		if n < int64(batch) {
			break
		}
	}
	for range 100 {
		n, err := qq.GlobalPurgeExpiredIdempotencyKeys(ctx, batch)
		if err != nil {
			if ctx.Err() == nil {
				s.logger.WarnContext(ctx, "idempotency key cleanup failed", slog.String("error", err.Error()))
			}
			break
		}
		if n < int64(batch) {
			break
		}
	}
}
