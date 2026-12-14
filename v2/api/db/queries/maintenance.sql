-- Wave 5 queries owned by the 'ecopa-core' agent (internal/platform/db/q/maintenance.sql.go after make sqlc-generate).
-- Tenant rules: sqlc.yaml (tenant_id = $n first predicate; Global* only for reviewed instance/pre-tenant queries).
-- Periodic cleanup (ECOPA.md §11 / E9) and the per-organization audit retention purge (000017).
-- Every DELETE is bounded (batch of at most @batch_size rows through the expiry index); the job
-- repeats a statement until it deletes fewer rows than the batch.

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

-- Logout token jti rows are kept until one day after the token's exp (replay window + skew).
-- name: GlobalDeleteExpiredLogoutTokens :execrows
DELETE FROM oidc_logout_tokens
WHERE (issuer, jti) IN (SELECT l.issuer, l.jti FROM oidc_logout_tokens l
                        WHERE l.expires_at < now() - interval '1 day'
                        ORDER BY l.expires_at
                        LIMIT @batch_size::int);

-- Webhook receipts are kept 90 days (Ecopa retries end after ~10.5 hours).
-- name: GlobalDeleteOldWebhookReceipts :execrows
DELETE FROM ecopa_webhook_receipts
WHERE id IN (SELECT r.id FROM ecopa_webhook_receipts r
             WHERE r.received_at < now() - interval '90 days'
             ORDER BY r.received_at
             LIMIT @batch_size::int);

-- When did the registration reach its current final status? The newest platform audit event of
-- the given actions (approved/rejected callbacks, dev-configure). platform_audit_events is a small
-- instance table; the created_at index is walked newest first.
-- name: GlobalLatestPlatformAuditAt :one
SELECT created_at
FROM platform_audit_events
WHERE action = ANY(@actions::text[])
ORDER BY created_at DESC, id DESC
LIMIT 1;

-- Keyset page of tenant ids for the retention purge (SECURITY DEFINER, ≤ 1000 per call).
-- name: GlobalMaintListTenants :many
SELECT maint_list_tenants(sqlc.narg(after_id)::uuid, @page_size::int, @linked_only::boolean)::uuid AS tenant_id;

-- Deletes at most @batch_size (≤ 10000) expired audit events of one tenant; returns the count.
-- Runs in its own short transaction (the function sets tx-local flags).
-- name: GlobalAuditPurgeExpired :one
SELECT audit_purge_expired(@tenant_id::uuid, @batch_size::int)::int AS deleted;
