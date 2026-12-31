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
  AND t.division_id IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid)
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
  AND t.division_id IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid)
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
  AND t.division_id IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid)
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
  AND t.division_id IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid)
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
  AND t.division_id IN (SELECT dm.division_id FROM division_members dm WHERE dm.tenant_id = @tenant_id AND dm.user_id = @viewer_id::uuid)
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

-- name: LockTeam :one
SELECT id, division_id, version
FROM teams
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: CreateTeam :one
INSERT INTO teams (tenant_id, division_id, name)
VALUES (@tenant_id, @division_id, @name)
RETURNING id, division_id, name, created_at, updated_at, version;

-- name: UpdateTeam :one
UPDATE teams
SET name = @name,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, division_id, name, created_at, updated_at, version;

-- name: ListTeamMembers :many
SELECT u.id, u.display_name, u.tenant_role
FROM team_members tm
JOIN users u ON u.tenant_id = tm.tenant_id AND u.id = tm.user_id AND u.deactivated_at IS NULL
WHERE tm.tenant_id = @tenant_id AND tm.team_id = @team_id
ORDER BY u.display_name, u.id
LIMIT 1000;

-- name: DeleteTeamMembers :many
DELETE FROM team_members
WHERE tenant_id = @tenant_id AND team_id = @team_id
RETURNING user_id;

-- name: InsertTeamMembers :many
INSERT INTO team_members (tenant_id, team_id, user_id, division_id)
SELECT u.tenant_id, t.id, u.id, t.division_id
FROM teams t
JOIN division_members dm ON dm.tenant_id = t.tenant_id AND dm.division_id = t.division_id
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
WHERE t.tenant_id = @tenant_id
  AND t.id = @team_id
  AND u.id = ANY(@user_ids::uuid[])
FOR SHARE OF u
RETURNING user_id;

