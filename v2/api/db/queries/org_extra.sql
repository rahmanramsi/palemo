-- Extra organization queries (wave 2, org worker).

-- Bump the division version after a whole-set change of a child relation
-- (PUT /divisions/{id}/supervisors: "the division version increments").
-- Run after LockDivision + version check in the same transaction.
-- name: BumpDivisionVersion :one
UPDATE divisions
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- Bump the team version after PUT /teams/{id}/members (If-Match uses the
-- team ETag). Run after LockTeam + version check in the same transaction.
-- name: BumpTeamVersion :one
UPDATE teams
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, division_id, name, created_at, updated_at, version;

-- A user whose role changes away from 'supervisor' (or who is deactivated) loses every division
-- supervisor assignment in the same transaction (Q1: supervisors must have
-- role supervisor). Returns the affected divisions for the audit record.
-- name: DeleteUserSupervisorAssignments :many
DELETE FROM division_supervisors
WHERE tenant_id = @tenant_id AND user_id = @user_id
RETURNING division_id;

-- A deactivated user leaves every team in the same transaction, so member
-- lists never show disabled people and a PUT of the listed set stays valid.
-- Returns the affected teams (audit + version bump).
-- name: DeleteUserTeamMemberships :many
DELETE FROM team_members
WHERE tenant_id = @tenant_id AND user_id = @user_id
RETURNING team_id;

-- Version bump of several divisions whose supervisor set changed through a
-- user change (role change / deactivation), so their strong ETag changes.
-- name: BumpDivisionVersions :exec
UPDATE divisions
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- Same for teams whose member set changed through a deactivation.
-- name: BumpTeamVersions :exec
UPDATE teams
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- createUser with division_ids (role supervisor only, checked by the caller):
-- assigns the new user as supervisor of the given non-deleted divisions.
-- Returns the inserted division ids; fewer than requested = unknown/deleted
-- division id (caller answers 422 not_found and rolls back).
-- name: InsertUserSupervisedDivisions :many
INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_by)
SELECT d.tenant_id, d.id, @user_id::uuid, @created_by::uuid
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = ANY(@division_ids::uuid[]) AND d.deleted_at IS NULL
RETURNING division_id;

-- createUser with team_ids: adds the new user to the given non-deleted teams
-- (of non-deleted divisions). Same "fewer rows = unknown id" contract.
-- name: InsertUserTeamMemberships :many
INSERT INTO team_members (tenant_id, team_id, user_id)
SELECT t.tenant_id, t.id, @user_id::uuid
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@team_ids::uuid[]) AND t.deleted_at IS NULL
RETURNING team_id;

-- Division.team_count for one page of divisions (one query, no N+1).
-- Divisions without teams are absent (count 0).
-- name: CountDivisionTeams :many
SELECT division_id, count(*)::int AS team_count
FROM teams
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND deleted_at IS NULL
GROUP BY division_id;

-- Division.member_count for one page of divisions (one query, no N+1):
-- distinct active users who are members of a non-deleted team of the division
-- or its division supervisors (same rule as User.division_ids). Divisions
-- without members are absent (count 0). Indexes: teams_division_idx,
-- team_members PK, division_supervisors PK.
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

-- Division.objective_count for one page of divisions (one query, no N+1):
-- non-deleted objectives of the given year (the caller passes the current
-- year in the organization time zone). Divisions without objectives are
-- absent (count 0). Index: objectives_division_year_idx.
-- name: CountDivisionObjectives :many
SELECT division_id, count(*)::int AS objective_count
FROM objectives
WHERE tenant_id = @tenant_id AND division_id = ANY(@division_ids::uuid[]) AND year = @year AND deleted_at IS NULL
GROUP BY division_id;
