-- sessions has no RLS (PLAN K2'): the tenant is unknown until the session is
-- resolved. Global* queries are reviewed pre-tenant lookups; they filter by the
-- unique token hash (or the IdP session id) and never return another tenant's
-- data to a caller that does not hold the raw token. Every other query filters
-- by tenant_id explicitly.
--
-- Expiry: expires_at = absolute (12 h), idle_expires_at = idle (60 min),
-- always <= expires_at (CHECK). Both are computed by the caller from config.
-- User role/status is NOT joined here: users has RLS and the tenant is not
-- set yet. Load the principal with GetPrincipal inside the tenant transaction
-- and treat a disabled or missing user as 401.

-- identity_provider: 'dev' (dev login) or 'ecopa' (Ecopa SSO); oidc_sid only
-- when the IdP sends a sid (Ecopa does not; Keycloak may).
-- name: CreateSession :one
INSERT INTO sessions (tenant_id, user_id, token_hash, oidc_sid, identity_provider, idle_expires_at, expires_at)
VALUES (@tenant_id, @user_id, @token_hash, sqlc.narg(oidc_sid)::text, @identity_provider, @idle_expires_at, @expires_at)
RETURNING id, created_at, idle_expires_at, expires_at;

-- name: GlobalGetActiveSessionByTokenHash :one
SELECT id, tenant_id, user_id, oidc_sid, identity_provider, created_at, last_seen_at, idle_expires_at, expires_at
FROM sessions
WHERE token_hash = @token_hash
  AND revoked_at IS NULL
  AND idle_expires_at > now()
  AND expires_at > now();

-- Sliding idle expiry; the caller throttles (e.g. only when last_seen_at is
-- older than a minute). Never extends past the absolute expiry.
-- name: TouchSession :exec
UPDATE sessions
SET last_seen_at = now(),
    idle_expires_at = least(expires_at, @idle_expires_at::timestamptz)
WHERE tenant_id = @tenant_id AND id = @id AND revoked_at IS NULL;

-- Logout (current session).
-- name: RevokeSession :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id AND id = @id AND revoked_at IS NULL;

-- Logout-all, admin revoke (DELETE /users/{id}/sessions), deactivation and
-- role change (token rotation): every live session of the user.
-- name: RevokeUserSessions :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id AND user_id = @user_id AND revoked_at IS NULL;

-- Back-channel logout (phase 8) with an IdP session id: returns the revoked
-- sessions' tenant/user so the caller can audit per tenant. Bounded by the
-- partial index on oidc_sid (one IdP session maps to few Palemo sessions).
-- name: GlobalRevokeSessionsByOIDCSid :many
UPDATE sessions
SET revoked_at = now()
WHERE oidc_sid = @oidc_sid::text AND revoked_at IS NULL
RETURNING tenant_id, user_id;

-- Cleanup job: deletes at most batch_size sessions past their absolute expiry
-- (revoked and idle-expired sessions included); call repeatedly until 0.
-- name: GlobalDeleteExpiredSessions :execrows
DELETE FROM sessions
WHERE id IN (
    SELECT s.id FROM sessions s
    WHERE s.expires_at < now()
    ORDER BY s.expires_at
    LIMIT @batch_size);
