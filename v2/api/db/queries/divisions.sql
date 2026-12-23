-- name: GetDivision :one
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: LockDivision :one
SELECT id, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: ListDivisions :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE divisions.tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND NOT (@members_only::boolean AND id NOT IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid))
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) > (@after_name::text, @after_id::uuid)
ORDER BY name, id
LIMIT @row_limit;

-- name: ListDivisionsBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE divisions.tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND NOT (@members_only::boolean AND id NOT IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid))
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) < (@before_name::text, @before_id::uuid)
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListDivisionsLast :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE divisions.tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND NOT (@members_only::boolean AND id NOT IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid))
  AND strpos(lower(name), @q::text) > 0
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListDivisionsByCreated :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE divisions.tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND NOT (@members_only::boolean AND id NOT IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid))
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY created_at, id
LIMIT @row_limit;

-- name: ListDivisionsByCreatedBefore :many
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix
FROM divisions
WHERE divisions.tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND (archived_at IS NOT NULL) = @archived::boolean
  AND NOT (@members_only::boolean AND id NOT IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid))
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY created_at DESC, id DESC
LIMIT @row_limit;

-- name: CreateDivision :one
INSERT INTO divisions (tenant_id, name, vision, task_prefix)
VALUES (@tenant_id, @name, sqlc.narg(vision)::text, @task_prefix)
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix;

-- name: UpdateDivision :one
UPDATE divisions
SET name = coalesce(sqlc.narg(name)::text, name),
    vision = CASE WHEN @set_vision::boolean THEN sqlc.narg(vision)::text ELSE vision END,
    task_prefix = coalesce(sqlc.narg(task_prefix)::text, task_prefix),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix;

-- name: ListDivisionSupervisors :many
SELECT dm.division_id, u.id AS user_id, u.display_name, u.tenant_role
FROM division_members dm
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.division_id = ANY(@division_ids::uuid[]) AND dm.role = 'supervisor'
ORDER BY dm.division_id, u.display_name, u.id
LIMIT 5000;

-- name: SetDivisionArchived :one
UPDATE divisions
SET archived_at = CASE WHEN @archive::boolean THEN now() END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
  AND (archived_at IS NULL) = @archive::boolean
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix;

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

-- name: ListDivisionMembers :many
SELECT dm.user_id, u.display_name, u.tenant_role, dm.role, dm.created_at
FROM division_members dm
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: GetDivisionMember :one
SELECT dm.user_id, u.display_name, u.tenant_role, dm.role, dm.created_at
FROM division_members dm
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id
WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id AND dm.user_id = @user_id;

-- name: LockDivisionMember :one
SELECT role, created_at
FROM division_members
WHERE tenant_id = @tenant_id AND division_id = @division_id AND user_id = @user_id
FOR UPDATE;

-- name: InsertDivisionMember :one
INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by)
VALUES (@tenant_id, @division_id, @user_id, @role, @created_by)
RETURNING role, created_at;

-- name: UpdateDivisionMemberRole :one
UPDATE division_members
SET role = @role
WHERE tenant_id = @tenant_id AND division_id = @division_id AND user_id = @user_id
RETURNING role, created_at;

-- name: DeleteDivisionMember :one
DELETE FROM division_members
WHERE tenant_id = @tenant_id AND division_id = @division_id AND user_id = @user_id
RETURNING role, created_at;

-- name: LockActiveUser :one
SELECT id, display_name, tenant_role
FROM users
WHERE tenant_id = @tenant_id AND id = @id AND deactivated_at IS NULL
FOR SHARE;

-- name: LockDivisionTaskPrefixes :exec
SELECT pg_advisory_xact_lock(hashtextextended('division_prefix:' || id::text, 0))
FROM tenants
WHERE id = @tenant_id;

-- name: NextDivisionTaskPrefix :one
SELECT c.prefix::text AS prefix
FROM (SELECT task_prefix_base(@name::text) AS base) b
CROSS JOIN LATERAL generate_series(1, (SELECT count(*)::integer + 1 FROM divisions n WHERE n.tenant_id = @tenant_id)) g
CROSS JOIN LATERAL (SELECT CASE WHEN g = 1 THEN b.base ELSE b.base || g END AS prefix) c
WHERE NOT EXISTS (SELECT 1 FROM divisions d WHERE d.tenant_id = @tenant_id AND d.task_prefix = c.prefix)
ORDER BY g
LIMIT 1;

-- name: ClaimTaskNumbers :one
UPDATE divisions d
SET task_counter = GREATEST(d.task_counter, m.max_number) + @amount::bigint
FROM (SELECT coalesce(max(t.number), 0)::bigint AS max_number
      FROM tasks t
      WHERE t.tenant_id = @tenant_id AND t.division_id = @id) m
WHERE d.tenant_id = @tenant_id AND d.id = @id AND d.deleted_at IS NULL
RETURNING d.task_counter AS last_number;
