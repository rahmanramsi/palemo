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
	"github.com/palemo/palemo/v2/api/internal/platform/db"
	"github.com/palemo/palemo/v2/api/internal/platform/db/q"
	"github.com/palemo/palemo/v2/api/internal/platform/httpx"
	"github.com/palemo/palemo/v2/api/internal/platform/reqctx"
	"github.com/palemo/palemo/v2/api/internal/platform/tz"
)

const (
	sqlSetTenantTransactionLocal = `SELECT set_config('app.tenant_id', $1, true)`

	sqlPrincipal = `SELECT u.tenant_role, u.email, u.display_name, u.locale, u.locale_follow_browser, u.theme,
       (u.deactivated_at IS NOT NULL OR u.identity_status <> 'active' OR u.app_access_status <> 'active') AS blocked,
       u.platform_admin, u.ecopa_sub IS NOT NULL AS ecopa_linked,
       coalesce(m.division_ids, '{}'::uuid[]) AS membership_division_ids,
       coalesce(m.roles, '{}'::text[]) AS membership_roles,
       ARRAY(SELECT d.id
             FROM divisions d
             WHERE d.tenant_id = $1 AND d.archived_at IS NOT NULL AND d.deleted_at IS NULL
             ORDER BY d.id LIMIT 1000) AS archived,
       (SELECT tn.timezone FROM tenants tn WHERE tn.id = $1) AS timezone
FROM users u
LEFT JOIN LATERAL (
    SELECT array_agg(x.division_id ORDER BY x.division_id) AS division_ids,
           array_agg(x.role ORDER BY x.division_id) AS roles
    FROM (SELECT dm.division_id, dm.role
          FROM division_members dm
          JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL
          WHERE dm.tenant_id = $1 AND dm.user_id = $2
          ORDER BY dm.division_id LIMIT 1000) x
) m ON true
WHERE u.tenant_id = $1 AND u.id = $2`

	sqlTouch = `UPDATE sessions
SET last_seen_at = now(), idle_expires_at = least(expires_at, now() + make_interval(secs => $3))
WHERE tenant_id = $1 AND id = $2 AND revoked_at IS NULL AND last_seen_at < now() - make_interval(secs => $4)`
)

var ErrNoSession = apperr.New(apperr.ErrUnauthenticated, httpx.CodeUnauthenticated, "Sign in to continue.")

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

func (s *Service) LoadIdentity(ctx context.Context, tenantID, userID uuid.UUID, provider Provider) (Identity, error) {
	id, err := s.load(ctx, tenantID, userID, uuid.Nil(), false)
	if err != nil {
		return Identity{}, err
	}
	id.Provider = provider
	return id, nil
}

func (s *Service) load(ctx context.Context, tenantID, userID, sessionID uuid.UUID, touch bool) (Identity, error) {
	b := &pgx.Batch{}
	b.Queue(sqlSetTenantTransactionLocal, tenantID.String())
	b.Queue(sqlPrincipal, tenantID, userID)
	if touch {
		b.Queue(sqlTouch, tenantID, sessionID, s.cfg.IdleTimeout.Seconds(), touchEvery.Seconds())
	}
	br := s.pool.SendBatch(ctx, b)
	id := Identity{SessionID: sessionID}
	var (
		tenantRole      *string
		signInBlocked   bool
		timezone        *string
		membershipDivs  []uuid.UUID
		membershipRoles []string
	)
	_, err := br.Exec()
	if err == nil {
		err = br.QueryRow().Scan(&tenantRole, &id.Email, &id.Name, &id.Locale, &id.LocaleFollowBrowser, &id.Theme, &signInBlocked,
			&id.Principal.PlatformAdmin, &id.EcopaLinked, &membershipDivs, &membershipRoles, &id.Principal.ArchivedDivisionIDs, &timezone)
	}
	if err == nil && touch {
		_, err = br.Exec()
	}
	if cerr := br.Close(); err == nil {
		err = cerr
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return Identity{}, ErrNoSession
	}
	if err != nil {
		return Identity{}, fmt.Errorf("load principal: %w", err)
	}
	if signInBlocked {
		return Identity{}, ErrNoSession
	}
	id.Principal.TenantID = tenantID
	id.Principal.UserID = userID
	if tenantRole != nil {
		id.Principal.TenantRole = authz.TenantRole(*tenantRole)
	}
	if len(membershipDivs) != len(membershipRoles) {
		return Identity{}, fmt.Errorf("load principal: %d membership divisions, %d roles", len(membershipDivs), len(membershipRoles))
	}
	id.Principal.Memberships = make([]authz.Membership, 0, len(membershipDivs))
	for i, d := range membershipDivs {
		r := authz.DivisionRole(membershipRoles[i])
		if !r.Valid() {
			return Identity{}, fmt.Errorf("load principal: invalid division role %q", membershipRoles[i])
		}
		id.Principal.Memberships = append(id.Principal.Memberships, authz.Membership{DivisionID: d, Role: r})
	}
	id.Principal.TimeZone = tz.Default
	if timezone != nil {
		id.Principal.TimeZone = *timezone
	}
	id.Principal.Location = tz.LoadOrDefault(id.Principal.TimeZone)
	if !id.Principal.TenantRole.Valid() {
		return Identity{}, ErrNoSession
	}
	return id, nil
}

func WithIdentity(ctx context.Context, id Identity) context.Context {
	ctx = context.WithValue(ctx, identityKey{}, id)
	ctx = authz.WithPrincipal(ctx, id.Principal)
	ctx = reqctx.WithTenantID(ctx, id.Principal.TenantID)
	reqctx.InfoFrom(ctx).SetIdentity(id.Principal.TenantID, id.Principal.UserID)
	return reqctx.WithActorID(ctx, id.Principal.UserID)
}

type FailureLimit struct {
	Blocked func(http.ResponseWriter, *http.Request) bool
	Charge  func(http.ResponseWriter, *http.Request) bool
}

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
			if !ok {
				httpx.WriteError(w, r, logger, fmt.Errorf("auth: no policy for route %s", pat))
				return
			}
			if pol.Auth == authz.AuthNone {
				next.ServeHTTP(w, r)
				return
			}
			_, hasCookie := s.hashCookie(r)
			limited := pol.Auth == authz.AuthRequired || hasCookie
			onlyCookielessRefusedUpFront := limited && !hasCookie
			if onlyCookielessRefusedUpFront && fl.Blocked != nil && fl.Blocked(w, r) {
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

func (s *Service) RequireSession(next http.Handler, logger *slog.Logger, fl FailureLimit) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, hasCookie := s.hashCookie(r); !hasCookie && fl.Blocked != nil && fl.Blocked(w, r) {
			return
		}
		id, err := s.Resolve(r.Context(), r)
		if err != nil {
			if errors.Is(err, apperr.ErrUnauthenticated) && fl.Charge != nil && !fl.Charge(w, r) {
				return
			}
			w.Header().Set("Cache-Control", "no-store")
			httpx.WriteError(w, r, logger, err)
			return
		}
		next.ServeHTTP(w, r.WithContext(WithIdentity(r.Context(), id)))
	})
}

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

const maxCleanupBatchesPerRun = 100

func (s *Service) cleanupOnce(ctx context.Context, batch int32) {
	qq := q.New(s.pool)
	for range maxCleanupBatchesPerRun {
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
	for range maxCleanupBatchesPerRun {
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

func (s *Service) Recheck(ctx context.Context, tenantID, userID, sessionID uuid.UUID) (authz.Principal, error) {
	err := db.InTenantTx(ctx, s.pool, tenantID, func(tx pgx.Tx) error {
		_, err := q.New(tx).GetActiveSessionByID(ctx, q.GetActiveSessionByIDParams{TenantID: tenantID, ID: sessionID, UserID: userID})
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return authz.Principal{}, ErrNoSession
	}
	if err != nil {
		return authz.Principal{}, fmt.Errorf("session recheck: %w", err)
	}
	id, err := s.load(ctx, tenantID, userID, sessionID, false)
	if err != nil {
		return authz.Principal{}, err
	}
	return id.Principal, nil
}
