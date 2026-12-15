-- name: BumpDivisionVersion :one
UPDATE divisions
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- name: BumpTeamVersion :one
UPDATE teams
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, division_id, name, created_at, updated_at, version;

-- name: DeleteUserSupervisorAssignments :many
DELETE FROM division_supervisors
WHERE tenant_id = @tenant_id AND user_id = @user_id
RETURNING division_id;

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

-- name: InsertUserSupervisedDivisions :many
INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by)
SELECT d.tenant_id, d.id, @user_id::uuid, @created_by::uuid
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = ANY(@division_ids::uuid[]) AND d.deleted_at IS NULL
RETURNING division_id;

-- name: InsertUserTeamMemberships :many
INSERT INTO team_members (tenant_id, team_id, user_id)
SELECT t.tenant_id, t.id, @user_id::uuid
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@team_ids::uuid[]) AND t.deleted_at IS NULL
RETURNING team_id;

-- name: CountDivisionTeams :many
SELECT division_id, count(*)::int AS team_count
FROM teams
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND deleted_at IS NULL
GROUP BY division_id;

-- name: CountDivisionMembers :many
SELECT m.division_id, count(DISTINCT m.user_id)::int AS member_count
FROM (
    SELECT t.division_id, tm.user_id
    FROM teams t
    JOIN team_members tm ON tm.tenant_id = t.tenant_id AND tm.team_id = t.id
    WHERE t.tenant_id = @tenant_id AND t.division_id = ANY(@division_ids::uuid[]) AND t.deleted_at IS NULL
    UNION
    SELECT ds.division_id, ds.user_id
    FROM division_supervisors ds
    WHERE ds.tenant_id = @tenant_id AND ds.division_id = ANY(@division_ids::uuid[])
) m
JOIN users u ON u.tenant_id = @tenant_id AND u.id = m.user_id AND u.deactivated_at IS NULL
WHERE u.tenant_id = @tenant_id
GROUP BY m.division_id;

-- name: CountDivisionObjectives :many
SELECT division_id, count(*)::int AS objective_count
FROM objectives
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND year = @year AND deleted_at IS NULL
GROUP BY division_id;
