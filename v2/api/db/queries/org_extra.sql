-- name: BumpDivisionVersion :one
UPDATE divisions
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at, task_prefix;

-- name: BumpTeamVersion :one
UPDATE teams
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, division_id, name, created_at, updated_at, version;

-- name: DeleteUserTeamMemberships :many
DELETE FROM team_members
WHERE tenant_id = @tenant_id AND user_id = @user_id
RETURNING team_id;

-- name: BumpDivisionVersions :exec
UPDATE divisions
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: BumpTeamVersions :exec
UPDATE teams
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: InsertUserTeamMemberships :many
INSERT INTO team_members (tenant_id, team_id, user_id, division_id)
SELECT t.tenant_id, t.id, dm.user_id, t.division_id
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
JOIN division_members dm ON dm.tenant_id = t.tenant_id AND dm.division_id = t.division_id AND dm.user_id = @user_id::uuid
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@team_ids::uuid[]) AND t.deleted_at IS NULL
RETURNING team_id;

-- name: CountDivisionTeams :many
SELECT division_id, count(*)::int AS team_count
FROM teams
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND deleted_at IS NULL
GROUP BY division_id;

-- name: CountDivisionMembers :many
SELECT dm.division_id, count(*)::int AS member_count
FROM division_members dm
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.division_id = ANY(@division_ids::uuid[])
GROUP BY dm.division_id;

-- name: CountDivisionObjectives :many
SELECT division_id, count(*)::int AS objective_count
FROM objectives
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND year = @year AND deleted_at IS NULL
GROUP BY division_id;

-- name: InsertUserMemberships :many
INSERT INTO division_members (tenant_id, division_id, user_id, role, created_by)
SELECT d.tenant_id, d.id, @user_id::uuid, m.role, @created_by::uuid
FROM unnest(@division_ids::uuid[]) WITH ORDINALITY AS i(division_id, n)
JOIN unnest(@roles::text[]) WITH ORDINALITY AS m(role, n) ON m.n = i.n
JOIN divisions d ON d.id = i.division_id
WHERE d.tenant_id = @tenant_id AND d.deleted_at IS NULL
RETURNING division_id, role;

