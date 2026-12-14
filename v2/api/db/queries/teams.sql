-- teams (RLS: tenant_id = app.tenant_id). Soft delete: deleted_at.
-- Keyset pagination by (name, id) like divisions (index
-- teams_tenant_name_id_idx); *Before variants return DESC order.
-- ListTeams: optional ?division_id filter (NULL = all). ListVisibleTeams:
-- restricted to division_ids (caller passes the intersection of the filter and
-- the divisions the caller may read). Teams of deleted divisions are hidden.

-- name: ListTeams :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = coalesce(sqlc.narg(division_id)::uuid, t.division_id)
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.name, t.id) > (@after_name::text, @after_id::uuid)
ORDER BY t.name, t.id
LIMIT @row_limit;

-- name: ListTeamsBefore :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = coalesce(sqlc.narg(division_id)::uuid, t.division_id)
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.name, t.id) < (@before_name::text, @before_id::uuid)
ORDER BY t.name DESC, t.id DESC
LIMIT @row_limit;

-- name: ListTeamsLast :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = coalesce(sqlc.narg(division_id)::uuid, t.division_id)
  AND strpos(lower(t.name), @q::text) > 0
ORDER BY t.name DESC, t.id DESC
LIMIT @row_limit;

-- name: ListTeamsByCreated :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = coalesce(sqlc.narg(division_id)::uuid, t.division_id)
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.created_at, t.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY t.created_at, t.id
LIMIT @row_limit;

-- name: ListTeamsByCreatedBefore :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = coalesce(sqlc.narg(division_id)::uuid, t.division_id)
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.created_at, t.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY t.created_at DESC, t.id DESC
LIMIT @row_limit;

-- name: ListVisibleTeams :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(@division_ids::uuid[])
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.name, t.id) > (@after_name::text, @after_id::uuid)
ORDER BY t.name, t.id
LIMIT @row_limit;

-- name: ListVisibleTeamsBefore :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(@division_ids::uuid[])
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.name, t.id) < (@before_name::text, @before_id::uuid)
ORDER BY t.name DESC, t.id DESC
LIMIT @row_limit;

-- name: ListVisibleTeamsLast :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(@division_ids::uuid[])
  AND strpos(lower(t.name), @q::text) > 0
ORDER BY t.name DESC, t.id DESC
LIMIT @row_limit;

-- name: ListVisibleTeamsByCreated :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(@division_ids::uuid[])
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.created_at, t.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY t.created_at, t.id
LIMIT @row_limit;

-- name: ListVisibleTeamsByCreatedBefore :many
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(@division_ids::uuid[])
  AND strpos(lower(t.name), @q::text) > 0
  AND (t.created_at, t.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY t.created_at DESC, t.id DESC
LIMIT @row_limit;

-- name: GetTeam :one
SELECT t.id, t.division_id, t.name, t.created_at, t.updated_at, t.version,
       (SELECT count(*) FROM team_members tm WHERE tm.tenant_id = t.tenant_id AND tm.team_id = t.id)::integer AS member_count
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- Row lock for PUT /teams/{id}/members. Zero rows = not found.
-- name: LockTeam :one
SELECT id, division_id, version
FROM teams
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- The division must exist and not be deleted: the caller checks GetDivision
-- first (FK only proves existence). Duplicate name in the division -> 23505
-- (teams_division_name_uidx) -> 409.
-- name: CreateTeam :one
INSERT INTO teams (tenant_id, division_id, name)
VALUES (@tenant_id, @division_id, @name)
RETURNING id, division_id, name, created_at, updated_at, version;

-- If-Match rename. Zero rows = not found or stale version (GetTeam tells 404
-- from 412).
-- name: UpdateTeam :one
UPDATE teams
SET name = @name,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, division_id, name, created_at, updated_at, version;

-- name: ListTeamMembers :many
SELECT u.id, u.display_name, u.role
FROM team_members tm
JOIN users u ON u.tenant_id = tm.tenant_id AND u.id = tm.user_id AND u.deactivated_at IS NULL
WHERE tm.tenant_id = @tenant_id AND tm.team_id = @team_id
ORDER BY u.display_name, u.id
LIMIT 1000;

-- Member set replacement (PUT /teams/{id}/members) after LockTeam: delete,
-- then insert. Only active users of this tenant are inserted; the caller
-- compares the returned ids with the request and rolls back with 422 when
-- any is missing. FOR SHARE serializes with a concurrent deactivation
-- (UpdateUser removes the deactivated user's memberships).
-- name: DeleteTeamMembers :many
DELETE FROM team_members
WHERE tenant_id = @tenant_id AND team_id = @team_id
RETURNING user_id;

-- name: InsertTeamMembers :many
INSERT INTO team_members (tenant_id, team_id, user_id)
SELECT u.tenant_id, @team_id::uuid, u.id
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.id = ANY(@user_ids::uuid[])
  AND u.deactivated_at IS NULL
FOR SHARE OF u
RETURNING user_id;
