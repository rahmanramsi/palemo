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

-- name: TouchSession :exec
UPDATE sessions
SET last_seen_at = now(),
    idle_expires_at = least(expires_at, @idle_expires_at::timestamptz)
WHERE tenant_id = @tenant_id AND id = @id AND revoked_at IS NULL;

-- name: RevokeSession :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id AND id = @id AND revoked_at IS NULL;

-- name: RevokeUserSessions :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id AND user_id = @user_id AND revoked_at IS NULL;

-- name: GlobalRevokeSessionsByOIDCSid :many
UPDATE sessions
SET revoked_at = now()
WHERE oidc_sid = @oidc_sid::text AND revoked_at IS NULL
RETURNING tenant_id, user_id;

-- name: GlobalDeleteExpiredSessions :execrows
DELETE FROM sessions
WHERE id IN (
    SELECT s.id FROM sessions s
    WHERE s.expires_at < now()
    ORDER BY s.expires_at
    LIMIT @batch_size);
