-- W3 list search/sort (GET /divisions, /teams, /project-templates): q is the
-- lower-cased trimmed search term ('' = no filter), matched as a literal
-- substring with strpos(lower(name), q) > 0 (no LIKE, so % and _ are
-- literal). Sort keys: (name, id) and (created_at, id), each with After
-- (ascending, strictly after the boundary), Before (descending, strictly
-- before) and, for name only, Last (descending, no boundary: first page of
-- sort=-name; timestamps use +/-infinity sentinels instead). The q filter is
-- evaluated on the index-ordered keyset scan (divisions/teams/templates are
-- small per tenant). Indexes: *_tenant_name_id_idx, *_tenant_created_id_idx
-- (000013).
-- divisions (RLS: tenant_id = app.tenant_id). Soft delete: deleted_at.
-- Keyset pagination by (name, id), index divisions_tenant_name_id_idx. For the
-- first page pass after_name = '' and after_id = uuid.Nil (names are never
-- empty, so every row sorts after it). *Before variants page backwards and
-- return DESC order (caller reverses). The caller bounds row_limit (max page
-- size + 1). *Visible variants restrict to division_ids (PLAN §2c read
-- visibility: staff/supervisor see only their divisions; manager/admin use the
-- unrestricted queries).

-- name: GetDivision :one
SELECT id, tenant_id, name, vision, created_at, updated_at, version, archived_at
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Archive state (migration 000034): every list query takes @archived
-- (false = active divisions only, the default of GET /divisions; true = only
-- archived ones, GET /divisions?archived=true, admin). Reads by id
-- (GetDivision) return archived divisions too.

-- Row lock to serialize PUT /divisions/{id}/supervisors and similar
-- whole-set replacements. Zero rows = not found.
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

-- Duplicate name among non-deleted divisions -> 23505
-- (divisions_tenant_name_uidx) -> 409.
-- name: CreateDivision :one
INSERT INTO divisions (tenant_id, name, vision)
VALUES (@tenant_id, @name, sqlc.narg(vision)::text)
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- If-Match update. name: NULL = unchanged. vision is nullable in the contract,
-- so it has a set_vision flag: false leaves the column unchanged; true writes
-- vision (which may be NULL to clear it). Always bumps version (also when only
-- the mission list changed: missions.sql runs in the same transaction).
-- Zero rows = not found or stale version (GetDivision tells 404 from 412).
-- name: UpdateDivision :one
UPDATE divisions
SET name = coalesce(sqlc.narg(name)::text, name),
    vision = CASE WHEN @set_vision::boolean THEN sqlc.narg(vision)::text ELSE vision END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- Supervisors for a page of divisions (Division.supervisors), one query.
-- name: ListDivisionSupervisors :many
SELECT ds.division_id, u.id AS user_id, u.display_name, u.role
FROM division_supervisors ds
JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id AND u.deactivated_at IS NULL
WHERE ds.tenant_id = @tenant_id AND ds.division_id = ANY(@division_ids::uuid[])
ORDER BY ds.division_id, u.display_name, u.id;

-- Supervisor set replacement (PUT /divisions/{id}/supervisors), inside one
-- transaction after LockDivision: delete, then insert. The insert only takes
-- users of this tenant with role 'supervisor' that are active; the caller
-- compares the returned ids with the request and rolls back with 422
-- supervisor_role_required when any is missing. FOR SHARE locks the selected
-- user rows so a concurrent UpdateUser (role change / deactivation, which
-- removes assignments) serializes with this insert: whichever commits second
-- sees the other's effect (READ COMMITTED re-checks the WHERE on the locked
-- row version).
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

-- Archive / unarchive (POST /divisions/{id}/archive|unarchive), after
-- LockDivision (FOR UPDATE) in the same transaction. The WHERE re-states the
-- expected state, so zero rows = the state changed meanwhile (cannot happen
-- under the row lock; the caller maps it to the 409 of the action).
-- name: SetDivisionArchived :one
UPDATE divisions
SET archived_at = CASE WHEN @archive::boolean THEN now() END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
  AND (archived_at IS NULL) = @archive::boolean
RETURNING id, tenant_id, name, vision, created_at, updated_at, version, archived_at;

-- Archive guard (authoritative re-check inside a mutation transaction,
-- org.RequireActiveDivisions): the divisions written by the request, given
-- directly or through teams. FOR KEY SHARE does not block other mutations
-- (they take the same lock) but conflicts with the FOR UPDATE of
-- archive/unarchive (LockDivision), so an archive can never commit between
-- a mutation's check and its commit. Every row is returned (and locked); the
-- caller refuses the archived ones.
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
