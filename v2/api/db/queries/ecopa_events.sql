-- Wave 5 queries owned by the 'ecopa-events' agent (internal/platform/db/q/ecopa_events.sql.go after make sqlc-generate).
-- Tenant rules: sqlc.yaml (tenant_id = $n first predicate; Global* only for reviewed instance/pre-tenant queries).
--
-- POST /webhooks/ecopa (ECOPA.md §7) and POST /oidc/backchannel-logout (§8).
-- Instance tables (ecopa_webhook_receipts, oidc_logout_tokens) have no tenant and no RLS
-- (documented exceptions, ECOPA §10); their queries are Global*. Every users query runs
-- after set_config('app.tenant_id', …, true) for that tenant AND filters tenant_id first.

-- Serializes concurrent deliveries of the same event_id inside the webhook transaction
-- (released at commit/rollback); the receipt check that follows then sees the winner.
-- name: GlobalEcopaEventLock :exec
SELECT pg_advisory_xact_lock(hashtextextended('ecopa_webhook:' || @event_id::text, 0));

-- name: GlobalEcopaReceiptExists :one
SELECT EXISTS (SELECT 1 FROM ecopa_webhook_receipts WHERE event_id = @event_id::text);

-- Receipt is written once with its final status (no UPDATE grant). ON CONFLICT is the
-- backstop for a concurrent duplicate: no row returned → the caller rolls back.
-- name: GlobalEcopaInsertReceipt :one
INSERT INTO ecopa_webhook_receipts (event_id, event, delivery_id, occurred_at, target_tenant_id, status, code)
VALUES (@event_id, @event, @delivery_id, @occurred_at, sqlc.narg(target_tenant_id)::uuid, @status, sqlc.narg(code)::text)
ON CONFLICT (event_id) DO NOTHING
RETURNING id;

-- Tenant linked to an Ecopa organization (SECURITY DEFINER, 000001); no row when none.
-- name: GlobalEcopaTenantByOrg :one
SELECT x.t::uuid AS tenant_id
FROM (SELECT auth_tenant_id_by_ecopa_org(@organization_id::text) AS t) AS x
WHERE x.t IS NOT NULL;

-- (tenant_id, user_id) of every users row with this Ecopa subject (SECURITY DEFINER, ≤ 100).
-- name: GlobalEcopaUserRefsBySub :many
SELECT r.tenant_id::uuid AS tenant_id, r.user_id::uuid AS user_id
FROM auth_ecopa_user_refs_by_sub(@ecopa_sub::text) AS r;

-- Sets the RLS tenant for the rest of the transaction (per affected tenant, §7 step 5).
-- name: GlobalEcopaSetTenant :exec
SELECT set_config('app.tenant_id', @tenant_id::text, true);

-- name: EcopaEventGetUserForUpdate :one
SELECT id, role, email, display_name, platform_admin, identity_status, app_access_status,
       ecopa_identity_event_at, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id AND ecopa_sub = @ecopa_sub::text
FOR UPDATE;

-- name: EcopaEventGetUserByIDForUpdate :one
SELECT id, role, email, display_name, platform_admin, identity_status, app_access_status,
       ecopa_identity_event_at, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- New Ecopa user created by app.access.granted/restored (role staff) or
-- app.admin_bootstrap (role admin). Conflict → no row (caller treats it as transient).
-- name: EcopaEventInsertUser :one
INSERT INTO users (tenant_id, email, display_name, role, ecopa_sub, app_access_status,
                   ecopa_access_event_at, ecopa_synced_at)
VALUES (@tenant_id, @email, @display_name, @role, @ecopa_sub, 'active', sqlc.narg(ecopa_access_event_at)::timestamptz, now())
ON CONFLICT (tenant_id, ecopa_sub) DO NOTHING
RETURNING id;

-- app.access.* state change (also advances the access clock).
-- name: EcopaEventSetAccess :exec
UPDATE users
SET app_access_status = @app_access_status,
    ecopa_access_event_at = @occurred_at,
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- Profile refresh from app.access.granted/restored (subject.user); empty → unchanged.
-- name: EcopaEventSetProfile :exec
UPDATE users
SET email = coalesce(sqlc.narg(email)::text, email),
    display_name = coalesce(sqlc.narg(display_name)::text, display_name),
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- user.* state change (also advances the identity clock).
-- name: EcopaEventSetIdentity :exec
UPDATE users
SET identity_status = @identity_status,
    email = coalesce(sqlc.narg(email)::text, email),
    display_name = coalesce(sqlc.narg(display_name)::text, display_name),
    platform_admin = coalesce(sqlc.narg(platform_admin)::boolean, platform_admin),
    ecopa_identity_event_at = @occurred_at,
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- app.admin_bootstrap: promote to admin (never demotes).
-- name: EcopaEventPromoteAdmin :exec
UPDATE users
SET role = 'admin',
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- Back-channel logout jti replay protection. No row returned → replay.
-- name: GlobalEcopaInsertLogoutToken :one
INSERT INTO oidc_logout_tokens (issuer, jti, expires_at)
VALUES (@issuer, @jti, @expires_at)
ON CONFLICT (issuer, jti) DO NOTHING
RETURNING received_at;
