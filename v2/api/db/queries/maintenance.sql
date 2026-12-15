-- name: GlobalDeleteExpiredLoginStates :execrows
DELETE FROM oidc_login_states
WHERE state_hash IN (SELECT s.state_hash FROM oidc_login_states s
                     WHERE s.expires_at < now()
                     ORDER BY s.expires_at
                     LIMIT @batch_size::int);

-- name: GlobalDeleteExpiredPendingOnboardings :execrows
DELETE FROM oidc_pending_onboardings
WHERE token_hash IN (SELECT p.token_hash FROM oidc_pending_onboardings p
                     WHERE p.expires_at < now()
                     ORDER BY p.expires_at
                     LIMIT @batch_size::int);

-- name: GlobalDeleteExpiredLogoutTokens :execrows
DELETE FROM oidc_logout_tokens
WHERE (issuer, jti) IN (SELECT l.issuer, l.jti FROM oidc_logout_tokens l
                        WHERE l.expires_at < now() - interval '1 day'
                        ORDER BY l.expires_at
                        LIMIT @batch_size::int);

-- name: GlobalDeleteOldWebhookReceipts :execrows
DELETE FROM ecopa_webhook_receipts
WHERE id IN (SELECT r.id FROM ecopa_webhook_receipts r
             WHERE r.received_at < now() - interval '90 days'
             ORDER BY r.received_at
             LIMIT @batch_size::int);

-- name: GlobalLatestPlatformAuditAt :one
SELECT created_at
FROM platform_audit_events
WHERE action = ANY(@actions::text[])
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- name: GlobalMaintListTenants :many
SELECT maint_list_tenants(sqlc.narg(after_id)::uuid, @page_size::int, @linked_only::boolean)::uuid AS tenant_id;

-- name: GlobalAuditPurgeExpired :one
SELECT audit_purge_expired(@tenant_id::uuid, @batch_size::int)::int AS deleted;
