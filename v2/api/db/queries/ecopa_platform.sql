-- Wave 5 queries owned by the 'ecopa-platform' agent (internal/platform/db/q/ecopa_platform.sql.go after make sqlc-generate).
-- Tenant rules: sqlc.yaml (tenant_id = $n first predicate; Global* only for reviewed instance/pre-tenant queries).

-- ---------------------------------------------------------------------------
-- Reconciliation (contract #09, ECOPA.md §11). The worker walks linked tenants
-- through the owner-owned maint_list_tenants definer (tenants has RLS) and the
-- linked users of one tenant inside an RLS tenant transaction (500 per batch).
-- ---------------------------------------------------------------------------

-- Linked tenants (ecopa_organization_id set) after the cursor, id order. The
-- definer caps the page at 1000 rows. Instance-level: names no tenant data.
-- name: GlobalReconcileLinkedTenants :many
SELECT maint_list_tenants(sqlc.narg(after_id)::uuid, @page_size::integer, true)::uuid AS tenant_id;

-- One batch of the tenant's Ecopa-linked users (users_tenant_ecopa_idx).
-- name: ReconcileLinkedUsers :many
SELECT id, ecopa_sub::text AS ecopa_sub, app_access_status, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id
  AND ecopa_sub IS NOT NULL
  AND id > @after_id
ORDER BY id
LIMIT @batch_size;

-- Revoke app access of the given linked users when no newer Ecopa access event
-- was applied since the run started (t0). Only changed rows get t0. Never
-- touches role, membership or divisions.
-- name: ReconcileRevokeAccess :many
UPDATE users
SET app_access_status = 'revoked',
    ecopa_access_event_at = @t0::timestamptz,
    version = version + 1
WHERE tenant_id = @tenant_id
  AND id = ANY(@ids::uuid[])
  AND ecopa_sub IS NOT NULL
  AND app_access_status = 'active'
  AND coalesce(ecopa_access_event_at, '-infinity'::timestamptz) < @t0::timestamptz
RETURNING id;

-- Restore app access (an active Ecopa result is authoritative); same guards.
-- name: ReconcileRestoreAccess :many
UPDATE users
SET app_access_status = 'active',
    ecopa_access_event_at = @t0::timestamptz,
    version = version + 1
WHERE tenant_id = @tenant_id
  AND id = ANY(@ids::uuid[])
  AND ecopa_sub IS NOT NULL
  AND app_access_status = 'revoked'
  AND coalesce(ecopa_access_event_at, '-infinity'::timestamptz) < @t0::timestamptz
RETURNING id;

-- Revoke every live session of the given users (one statement per batch).
-- name: ReconcileRevokeSessions :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id
  AND user_id = ANY(@ids::uuid[])
  AND revoked_at IS NULL;

-- ---------------------------------------------------------------------------
-- Reconcile runs = River job rows of kind ecopa_reconcile (instance-level, no
-- tenant). River's job cleaner bounds the row count; pages are keyset by id.
-- ---------------------------------------------------------------------------

-- Older runs (newest first): id < before_id.
-- name: GlobalReconcileRunsBefore :many
SELECT id, state::text AS state, coalesce(args->>'trigger', '')::text AS trigger, attempt::integer AS attempt,
       created_at, attempted_at, finalized_at,
       (metadata->'output')::jsonb AS output,
       coalesce((errors[array_upper(errors, 1)])->>'error', '')::text AS last_error
FROM river_job
WHERE kind = 'ecopa_reconcile'
  AND id < @before_id::bigint
ORDER BY id DESC
LIMIT @page_size;

-- Newer runs (oldest first; the caller reverses): id > after_id.
-- name: GlobalReconcileRunsAfter :many
SELECT id, state::text AS state, coalesce(args->>'trigger', '')::text AS trigger, attempt::integer AS attempt,
       created_at, attempted_at, finalized_at,
       (metadata->'output')::jsonb AS output,
       coalesce((errors[array_upper(errors, 1)])->>'error', '')::text AS last_error
FROM river_job
WHERE kind = 'ecopa_reconcile'
  AND id > @after_id::bigint
ORDER BY id
LIMIT @page_size;
