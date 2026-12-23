-- name: ListPeople :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListPeopleBefore :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListPeopleInDivision :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id)
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListPeopleInDivisionBefore :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id)
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListPeopleSharingDivisions :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT dm.user_id
      FROM division_members vm
      JOIN division_members dm ON dm.tenant_id = vm.tenant_id AND dm.division_id = vm.division_id
      JOIN divisions d ON d.tenant_id = vm.tenant_id AND d.id = vm.division_id AND d.deleted_at IS NULL
      WHERE vm.tenant_id = @tenant_id AND vm.user_id = @viewer_id::uuid)
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListPeopleSharingDivisionsBefore :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT dm.user_id
      FROM division_members vm
      JOIN division_members dm ON dm.tenant_id = vm.tenant_id AND dm.division_id = vm.division_id
      JOIN divisions d ON d.tenant_id = vm.tenant_id AND d.id = vm.division_id AND d.deleted_at IS NULL
      WHERE vm.tenant_id = @tenant_id AND vm.user_id = @viewer_id::uuid)
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListReviewerCandidates :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT a.id
      FROM users a
      WHERE a.tenant_id = @tenant_id AND a.tenant_role IN ('admin', 'manager') AND a.deactivated_at IS NULL
      UNION
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id)
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListReviewerCandidatesBefore :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND NOT (sqlc.narg(tenant_role)::text IS NOT NULL AND u.tenant_role IS DISTINCT FROM sqlc.narg(tenant_role)::text)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT a.id
      FROM users a
      WHERE a.tenant_id = @tenant_id AND a.tenant_role IN ('admin', 'manager') AND a.deactivated_at IS NULL
      UNION
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id)
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListPeopleDivisionIDs :many
SELECT dm.user_id, dm.division_id
FROM division_members dm
JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.user_id = ANY(@user_ids::uuid[])
  AND NOT (d.archived_at IS NOT NULL AND d.id <> @keep_division_id::uuid AND NOT @include_archived::boolean)
ORDER BY 1, 2;

-- name: ListPeopleTeamsInDivision :many
SELECT x.user_id, x.team_id, x.team_name
FROM (
    SELECT tm.user_id, t.id AS team_id, t.name AS team_name,
           row_number() OVER (PARTITION BY tm.user_id ORDER BY lower(t.name), t.id) AS rn
    FROM team_members tm
    JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
    WHERE tm.tenant_id = @tenant_id
      AND tm.user_id = ANY(@user_ids::uuid[])
      AND tm.division_id = @division_id
) x
WHERE x.rn <= 20
ORDER BY x.user_id, x.rn;
