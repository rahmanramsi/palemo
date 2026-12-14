-- Wave 5 queries owned by the 'ecopa-core' agent (internal/platform/db/q/ecopa_registration.sql.go after make sqlc-generate).
-- Tenant rules: sqlc.yaml (tenant_id = $n first predicate; Global* only for reviewed instance/pre-tenant queries).
-- Used by the `palemo-api ecopa link-tenant` CLI (owner DSN; ECOPA.md §5 case 1). The owner role
-- reads tenants through the owner_definer_lookup policy and updates through tenant_isolation
-- (app.tenant_id is set to the target tenant by the CLI transaction).

-- Reviewed instance lookup: is this Ecopa organization already linked to any tenant?
-- name: GlobalTenantIDByEcopaOrganization :one
SELECT id
FROM tenants
WHERE ecopa_organization_id = @ecopa_organization_id
LIMIT 1;

-- name: LockTenantForEcopaLink :one
SELECT id, name, ecopa_organization_id
FROM tenants
WHERE id = @id
FOR UPDATE;

-- name: LinkTenantToEcopaOrganization :execrows
UPDATE tenants
SET ecopa_organization_id = @ecopa_organization_id, version = version + 1
WHERE id = @id AND ecopa_organization_id IS NULL;
