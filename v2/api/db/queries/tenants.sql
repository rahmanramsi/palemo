-- name: GetTenant :one
SELECT id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version
FROM tenants
WHERE id = @tenant_id;

-- name: UpdateTenant :one
UPDATE tenants
SET name = coalesce(sqlc.narg(name)::text, name),
    tone = coalesce(sqlc.narg(tone)::text, tone),
    audit_retention_days = coalesce(sqlc.narg(audit_retention_days)::integer, audit_retention_days),
    version = version + 1
WHERE id = @tenant_id AND version = @version
RETURNING id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version;

-- name: UpdateTenantTimezone :one
UPDATE tenants
SET timezone = @timezone
WHERE id = @tenant_id
RETURNING id, name, tone, timezone, audit_retention_days, ecopa_organization_id, created_at, updated_at, version;
