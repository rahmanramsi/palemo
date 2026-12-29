-- name: GlobalInsertOIDCLoginState :exec
INSERT INTO oidc_login_states (state_hash, binding_hash, return_to, code_verifier, expires_at)
VALUES (@state_hash, @binding_hash, @return_to, sqlc.narg(code_verifier), @expires_at);

-- name: GlobalConsumeOIDCLoginState :one
UPDATE oidc_login_states
SET used_at = now()
WHERE state_hash = @state_hash AND binding_hash = @binding_hash
  AND used_at IS NULL AND expires_at > now()
RETURNING return_to, code_verifier;

-- name: GlobalTenantIDByEcopaOrg :one
SELECT coalesce(auth_tenant_id_by_ecopa_org(@organization_id::text), '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS tenant_id;

-- name: GlobalInsertPendingOnboarding :exec
INSERT INTO oidc_pending_onboardings (token_hash, ecopa_sub, ecopa_organization_id, organization_name,
    email, display_name, platform_admin, can_create_workspace, expires_at)
VALUES (@token_hash, @ecopa_sub, @ecopa_organization_id, @organization_name,
    @email, @display_name, @platform_admin, @can_create_workspace, @expires_at);

-- name: GlobalGetPendingOnboarding :one
SELECT organization_name, can_create_workspace
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash AND used_at IS NULL AND expires_at > now();

-- name: GlobalConsumePendingOnboarding :one
UPDATE oidc_pending_onboardings
SET used_at = now(), idempotency_key_hash = @idempotency_key_hash
WHERE token_hash = @token_hash AND used_at IS NULL AND expires_at > now() AND can_create_workspace
RETURNING ecopa_sub, ecopa_organization_id, organization_name, email, display_name, platform_admin;

-- name: GlobalInvalidatePendingOnboardingsBySub :execrows
UPDATE oidc_pending_onboardings
SET used_at = now()
WHERE ecopa_sub = @ecopa_sub AND used_at IS NULL AND expires_at > now()
  AND (sqlc.narg(platform_admin)::boolean IS NULL OR platform_admin <> sqlc.narg(platform_admin)::boolean);

-- name: GlobalSetPendingOnboardingResult :exec
UPDATE oidc_pending_onboardings
SET result_tenant_id = @result_tenant_id, result_user_id = @result_user_id
WHERE token_hash = @token_hash;

-- name: GlobalGetCompletedPendingOnboarding :one
SELECT result_tenant_id, result_user_id
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash AND idempotency_key_hash = @idempotency_key_hash
  AND used_at IS NOT NULL AND result_user_id IS NOT NULL AND expires_at > now();

-- name: GlobalPendingOnboardingState :one
SELECT can_create_workspace, (used_at IS NOT NULL)::boolean AS used, (expires_at > now())::boolean AS live
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash;

-- name: GlobalProvisionTenantForEcopaOrg :one
SELECT r.tenant_id::uuid AS tenant_id, coalesce(r.user_id, '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS user_id, r.outcome::text AS outcome
FROM auth_provision_tenant_for_ecopa_org(@organization_id::text, @tenant_name::text, @ecopa_sub::text,
    @email::text, @display_name::text, @platform_admin::boolean) AS r;

-- name: GlobalSetTenantContext :exec
SELECT set_config('app.tenant_id', @tenant_id::text, true);

-- name: GetUserByEcopaSub :one
SELECT id, tenant_role, email, display_name, platform_admin, identity_status, app_access_status,
       (deactivated_at IS NOT NULL)::boolean AS deactivated
FROM users
WHERE tenant_id = @tenant_id AND ecopa_sub = @ecopa_sub;

-- name: CreateEcopaUser :one
INSERT INTO users (tenant_id, email, display_name, tenant_role, ecopa_sub, platform_admin, ecopa_synced_at)
VALUES (@tenant_id, @email, @display_name, sqlc.narg(tenant_role)::text, @ecopa_sub, @platform_admin, now())
ON CONFLICT (tenant_id, ecopa_sub) DO NOTHING
RETURNING id;

-- name: SyncEcopaUser :exec
UPDATE users
SET email = @email,
    display_name = @display_name,
    platform_admin = @platform_admin,
    ecopa_synced_at = now(),
    version = version + CASE
        WHEN (email, display_name) IS DISTINCT FROM (@email::text, @display_name::text) THEN 1 ELSE 0 END
WHERE tenant_id = @tenant_id AND id = @id;
