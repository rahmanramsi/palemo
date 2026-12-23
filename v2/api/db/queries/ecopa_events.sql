-- name: GlobalEcopaEventLock :exec
SELECT pg_advisory_xact_lock(hashtextextended('ecopa_webhook:' || @event_id::text, 0));

-- name: GlobalEcopaReceiptExists :one
SELECT EXISTS (SELECT 1 FROM ecopa_webhook_receipts WHERE event_id = @event_id::text);

-- name: GlobalEcopaInsertReceipt :one
INSERT INTO ecopa_webhook_receipts (event_id, event, delivery_id, occurred_at, target_tenant_id, status, code)
VALUES (@event_id, @event, @delivery_id, @occurred_at, sqlc.narg(target_tenant_id)::uuid, @status, sqlc.narg(code)::text)
ON CONFLICT (event_id) DO NOTHING
RETURNING id;

-- name: GlobalEcopaTenantByOrg :one
SELECT x.t::uuid AS tenant_id
FROM (SELECT auth_tenant_id_by_ecopa_org(@organization_id::text) AS t) AS x
WHERE x.t IS NOT NULL;

-- name: GlobalEcopaUserRefsBySub :many
SELECT r.tenant_id::uuid AS tenant_id, r.user_id::uuid AS user_id
FROM auth_ecopa_user_refs_by_sub(@ecopa_sub::text) AS r;

-- name: GlobalEcopaSetTenant :exec
SELECT set_config('app.tenant_id', @tenant_id::text, true);

-- name: EcopaEventGetUserForUpdate :one
SELECT id, tenant_role, email, display_name, platform_admin, identity_status, app_access_status,
       ecopa_identity_event_at, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id AND ecopa_sub = @ecopa_sub::text
FOR UPDATE;

-- name: EcopaEventGetUserByIDForUpdate :one
SELECT id, tenant_role, email, display_name, platform_admin, identity_status, app_access_status,
       ecopa_identity_event_at, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- name: EcopaEventInsertUser :one
INSERT INTO users (tenant_id, email, display_name, tenant_role, ecopa_sub, app_access_status,
                   ecopa_access_event_at, ecopa_synced_at)
VALUES (@tenant_id, @email, @display_name, sqlc.narg(tenant_role)::text, @ecopa_sub, 'active', sqlc.narg(ecopa_access_event_at)::timestamptz, now())
ON CONFLICT (tenant_id, ecopa_sub) DO NOTHING
RETURNING id;

-- name: EcopaEventSetAccess :exec
UPDATE users
SET app_access_status = @app_access_status,
    ecopa_access_event_at = @occurred_at,
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- name: EcopaEventSetProfile :exec
UPDATE users
SET email = coalesce(sqlc.narg(email)::text, email),
    display_name = coalesce(sqlc.narg(display_name)::text, display_name),
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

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

-- name: EcopaEventPromoteAdmin :exec
UPDATE users
SET tenant_role = 'admin',
    ecopa_synced_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id;

-- name: GlobalEcopaInsertLogoutToken :one
INSERT INTO oidc_logout_tokens (issuer, jti, expires_at)
VALUES (@issuer, @jti, @expires_at)
ON CONFLICT (issuer, jti) DO NOTHING
RETURNING received_at;
