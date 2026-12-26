-- name: GlobalReconcileLinkedTenants :many
SELECT maint_list_tenants(sqlc.narg(after_id)::uuid, @page_size::integer, true)::uuid AS tenant_id;

-- name: ReconcileLinkedUsers :many
SELECT id, ecopa_sub::text AS ecopa_sub, app_access_status, platform_admin, ecopa_access_event_at
FROM users
WHERE tenant_id = @tenant_id
  AND ecopa_sub IS NOT NULL
  AND id > @after_id
ORDER BY id
LIMIT @batch_size;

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

-- name: ReconcileRevokeSessions :execrows
UPDATE sessions
SET revoked_at = now()
WHERE tenant_id = @tenant_id
  AND user_id = ANY(@ids::uuid[])
  AND revoked_at IS NULL;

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
