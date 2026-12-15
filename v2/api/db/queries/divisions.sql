-- name: GetDivision :one
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: LockDivision :one
SELECT id, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: ListDivisions :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) > (@after_name::text, @after_id::uuid)
ORDER BY name, id
LIMIT @row_limit;

-- name: ListDivisionsBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) < (@before_name::text, @before_id::uuid)
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListDivisionsLast :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListDivisionsByCreated :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY created_at, id
LIMIT @row_limit;

-- name: ListDivisionsByCreatedBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY created_at DESC, id DESC
LIMIT @row_limit;

-- name: ListVisibleDivisions :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND id = ANY(@division_ids::uuid[])
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) > (@after_name::text, @after_id::uuid)
ORDER BY name, id
LIMIT @row_limit;

-- name: ListVisibleDivisionsBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND id = ANY(@division_ids::uuid[])
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) < (@before_name::text, @before_id::uuid)
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListVisibleDivisionsLast :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND id = ANY(@division_ids::uuid[])
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListVisibleDivisionsByCreated :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND id = ANY(@division_ids::uuid[])
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY created_at, id
LIMIT @row_limit;

-- name: ListVisibleDivisionsByCreatedBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND id = ANY(@division_ids::uuid[])
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY created_at DESC, id DESC
LIMIT @row_limit;

-- name: CreateDivision :one
INSERT INTO divisions (tenant_id, name, vision)
VALUES (@tenant_id, @name, sqlc.narg(vision)::text)
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- name: UpdateDivision :one
UPDATE divisions
SET name = coalesce(sqlc.narg(name)::text, name),
    vision = CASE WHEN @set_vision::boolean THEN sqlc.narg(vision)::text ELSE vision END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- name: ListDivisionSupervisors :many
SELECT ds.division_id, u.id AS user_id, u.display_name, u.role
FROM division_supervisors ds
JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id AND u.deactivated_at IS NULL
WHERE ds.tenant_id = @tenant_id AND ds.division_id = ANY(@division_ids::uuid[])
ORDER BY ds.division_id, u.display_name, u.id;

-- name: DeleteDivisionSupervisors :many
DELETE FROM division_supervisors
WHERE tenant_id = @tenant_id AND division_id = @division_id
RETURNING user_id;

-- name: InsertDivisionSupervisors :many
INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by)
SELECT u.tenant_id, @division_id::uuid, u.id, @created_by::uuid
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.id = ANY(@user_ids::uuid[])
  AND u.role = 'supervisor'
  AND u.deactivated_at IS NULL
FOR SHARE OF u
RETURNING user_id;

-- name: SetDivisionArchived :one
UPDATE divisions
SET archived_at = CASE WHEN @archive::boolean THEN now() END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
  AND (archived_at IS NULL) = @archive::boolean
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- name: GuardDivisions :many
SELECT d.id, d.name, d.archived_at
FROM divisions d
WHERE d.tenant_id = @tenant_id
  AND d.deleted_at IS NULL
  AND d.id IN (
    SELECT unnest(@division_ids::uuid[])
    UNION
    SELECT t.division_id FROM teams t
    WHERE t.tenant_id = @tenant_id AND t.id = ANY(@team_ids::uuid[]) AND t.deleted_at IS NULL)
ORDER BY d.id
FOR KEY SHARE OF d;
