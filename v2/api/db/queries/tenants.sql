-- Tenant-scoped queries for the tenants table (RLS: id = app.tenant_id).

-- name: GetTenant :one
SELECT id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version
FROM tenants
WHERE id = @tenant_id;

-- Optimistic update (If-Match). NULL arguments leave the column unchanged.
-- Zero rows (pgx.ErrNoRows) = stale version (the tenant itself always exists
-- for a valid session); the caller maps it to 412 version_mismatch.
-- name: UpdateTenant :one
UPDATE tenants
SET name = coalesce(sqlc.narg(name)::text, name),
    tone = coalesce(sqlc.narg(tone)::text, tone),
    audit_retention_days = coalesce(sqlc.narg(audit_retention_days)::integer, audit_retention_days),
    version = version + 1
WHERE id = @tenant_id AND version = @version
RETURNING id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version;

-- Organization time zone (PATCH /tenant timezone, validated by tz.Valid). Run after
-- UpdateTenant in the same transaction (which already checked and bumped the version).
-- Separate statement: palemo_app needs the column grant UPDATE (timezone) ON tenants.
-- name: UpdateTenantTimezone :one
UPDATE tenants
SET timezone = @timezone
WHERE id = @tenant_id
RETURNING id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version;
