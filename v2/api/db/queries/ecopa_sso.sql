-- Wave 5 queries owned by the 'ecopa-sso' agent (internal/platform/db/q/ecopa_sso.sql.go after make sqlc-generate).
-- Tenant rules: sqlc.yaml (tenant_id = $n first predicate; Global* only for reviewed instance/pre-tenant queries).
--
-- Global* here touch only the instance-level tables oidc_login_states and
-- oidc_pending_onboardings (no tenant, no RLS; ECOPA.md §10) or call the
-- reviewed SECURITY DEFINER functions of 000001/000015.

-- One row per GET /auth/ecopa/redirect (ECOPA.md §6): hashes only.
-- name: GlobalInsertOIDCLoginState :exec
INSERT INTO oidc_login_states (state_hash, binding_hash, return_to, code_verifier, expires_at)
VALUES (@state_hash, @binding_hash, @return_to, sqlc.narg(code_verifier), @expires_at);

-- Atomic single-use consume bound to the browser cookie (§6 step 2), BEFORE
-- the code exchange. No row = missing, expired, used or other browser.
-- name: GlobalConsumeOIDCLoginState :one
UPDATE oidc_login_states
SET used_at = now()
WHERE state_hash = @state_hash AND binding_hash = @binding_hash
  AND used_at IS NULL AND expires_at > now()
RETURNING return_to, code_verifier;

-- Tenant of an Ecopa organization (definer lookup, 000001). Nil uuid = none.
-- name: GlobalTenantIDByEcopaOrg :one
SELECT coalesce(auth_tenant_id_by_ecopa_org(@organization_id::text), '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS tenant_id;

-- Case 2 (§5): verified identity of an Organization Owner, 15 min, single use.
-- name: GlobalInsertPendingOnboarding :exec
INSERT INTO oidc_pending_onboardings (token_hash, ecopa_sub, ecopa_organization_id, organization_name,
    email, display_name, platform_admin, can_create_workspace, expires_at)
VALUES (@token_hash, @ecopa_sub, @ecopa_organization_id, @organization_name,
    @email, @display_name, @platform_admin, @can_create_workspace, @expires_at);

-- name: GlobalGetPendingOnboarding :one
SELECT organization_name, can_create_workspace
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash AND used_at IS NULL AND expires_at > now();

-- Atomic consume for POST …/onboarding/workspace; records the
-- Idempotency-Key hash so a retry with the same key can be answered.
-- name: GlobalConsumePendingOnboarding :one
UPDATE oidc_pending_onboardings
SET used_at = now(), idempotency_key_hash = @idempotency_key_hash
WHERE token_hash = @token_hash AND used_at IS NULL AND expires_at > now() AND can_create_workspace
RETURNING ecopa_sub, ecopa_organization_id, organization_name, email, display_name, platform_admin;

-- Ecopa revoked/disabled/deleted/logged out the subject, or changed its platform_admin
-- (AUTHN-1): open onboardings of the subject can no longer be consumed (→ 401, sign in
-- again). @platform_admin NULL = every open row; otherwise only rows whose stored flag differs.
-- name: GlobalInvalidatePendingOnboardingsBySub :execrows
UPDATE oidc_pending_onboardings
SET used_at = now()
WHERE ecopa_sub = @ecopa_sub AND used_at IS NULL AND expires_at > now()
  AND (sqlc.narg(platform_admin)::boolean IS NULL OR platform_admin <> sqlc.narg(platform_admin)::boolean);

-- name: GlobalSetPendingOnboardingResult :exec
UPDATE oidc_pending_onboardings
SET result_tenant_id = @result_tenant_id, result_user_id = @result_user_id
WHERE token_hash = @token_hash;

-- Replay of a completed onboarding with the same cookie and Idempotency-Key
-- (only while the record is within its 15-minute lifetime).
-- name: GlobalGetCompletedPendingOnboarding :one
SELECT result_tenant_id, result_user_id
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash AND idempotency_key_hash = @idempotency_key_hash
  AND used_at IS NOT NULL AND result_user_id IS NOT NULL AND expires_at > now();

-- Why a pending record cannot be consumed: exists at all / wizard allowed.
-- name: GlobalPendingOnboardingState :one
SELECT can_create_workspace, (used_at IS NOT NULL)::boolean AS used, (expires_at > now())::boolean AS live
FROM oidc_pending_onboardings
WHERE token_hash = @token_hash;

-- Case 2 provisioning (definer, 000015): creates tenant + admin, or returns
-- 'already_linked' (user_id = nil uuid) without effect. Leaves app.tenant_id set to the new tenant.
-- name: GlobalProvisionTenantForEcopaOrg :one
SELECT r.tenant_id::uuid AS tenant_id, coalesce(r.user_id, '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS user_id, r.outcome::text AS outcome
FROM auth_provision_tenant_for_ecopa_org(@organization_id::text, @tenant_name::text, @ecopa_sub::text,
    @email::text, @display_name::text, @platform_admin::boolean) AS r;

-- Point the transaction at a tenant (after 'already_linked'); RLS second layer.
-- name: GlobalSetTenantContext :exec
SELECT set_config('app.tenant_id', @tenant_id::text, true);

-- Case 1 (§5): the linked user of this Ecopa subject in the tenant.
-- name: GetUserByEcopaSub :one
SELECT id, role, email, display_name, platform_admin, identity_status, app_access_status,
       (deactivated_at IS NOT NULL)::boolean AS deactivated
FROM users
WHERE tenant_id = @tenant_id AND ecopa_sub = @ecopa_sub;

-- Case 1 first login: create the user (role per §3a). ON CONFLICT covers two
-- concurrent first logins (no row returned → read again).
-- name: CreateEcopaUser :one
INSERT INTO users (tenant_id, email, display_name, role, ecopa_sub, platform_admin, ecopa_synced_at)
VALUES (@tenant_id, @email, @display_name, @role, @ecopa_sub, @platform_admin, now())
ON CONFLICT (tenant_id, ecopa_sub) DO NOTHING
RETURNING id;

-- Case 1 sync of the mutable attributes from the verified token. The
-- version (ETag) moves only when a visible field changes.
-- name: SyncEcopaUser :exec
UPDATE users
SET email = @email,
    display_name = @display_name,
    platform_admin = @platform_admin,
    ecopa_synced_at = now(),
    version = version + CASE
        WHEN (email, display_name) IS DISTINCT FROM (@email::text, @display_name::text) THEN 1 ELSE 0 END
WHERE tenant_id = @tenant_id AND id = @id;
