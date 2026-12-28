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
