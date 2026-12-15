-- name: ListPeople :many
SELECT id, display_name, role
FROM users
WHERE tenant_id = @tenant_id
  AND deactivated_at IS NULL
  AND role = coalesce(sqlc.narg(role)::text, role)
  AND strpos(' ' || translate(lower(display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(email, '@', 1), '._-+', '    ') || substr(email, strpos(email, '@')) || E'\n' || ' ' || email, ' ' || @q::text) > 0
  AND (display_name, id) > (@after_name::text, @after_id::uuid)
ORDER BY display_name, id
LIMIT @row_limit;

-- name: ListPeopleBefore :many
SELECT id, display_name, role
FROM users
WHERE tenant_id = @tenant_id
  AND deactivated_at IS NULL
  AND role = coalesce(sqlc.narg(role)::text, role)
  AND strpos(' ' || translate(lower(display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(email, '@', 1), '._-+', '    ') || substr(email, strpos(email, '@')) || E'\n' || ' ' || email, ' ' || @q::text) > 0
  AND (display_name, id) < (@before_name::text, @before_id::uuid)
ORDER BY display_name DESC, id DESC
LIMIT @row_limit;

-- name: ListPeopleInDivisions :many
SELECT u.id, u.display_name, u.role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND t.division_id = ANY(@division_ids::uuid[])
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = ANY(@division_ids::uuid[]))
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListPeopleInDivisionsBefore :many
SELECT u.id, u.display_name, u.role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND t.division_id = ANY(@division_ids::uuid[])
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = ANY(@division_ids::uuid[]))
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListReviewerCandidates :many
SELECT u.id, u.display_name, u.role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT a.id
      FROM users a
      WHERE a.tenant_id = @tenant_id AND a.role IN ('admin', 'manager') AND a.deactivated_at IS NULL
      UNION
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND t.division_id = @division_id
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      JOIN users s ON s.tenant_id = ds.tenant_id AND s.id = ds.user_id AND s.role = 'supervisor'
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id)
  AND (u.display_name, u.id) > (@after_name::text, @after_id::uuid)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: ListReviewerCandidatesBefore :many
SELECT u.id, u.display_name, u.role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.role = coalesce(sqlc.narg(role)::text, u.role)
  AND strpos(' ' || translate(lower(u.display_name), E'\t', ' ') || E'\n' || ' ' || translate(split_part(u.email, '@', 1), '._-+', '    ') || substr(u.email, strpos(u.email, '@')) || E'\n' || ' ' || u.email, ' ' || @q::text) > 0
  AND u.id IN (
      SELECT a.id
      FROM users a
      WHERE a.tenant_id = @tenant_id AND a.role IN ('admin', 'manager') AND a.deactivated_at IS NULL
      UNION
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND t.division_id = @division_id
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      JOIN users s ON s.tenant_id = ds.tenant_id AND s.id = ds.user_id AND s.role = 'supervisor'
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id)
  AND (u.display_name, u.id) < (@before_name::text, @before_id::uuid)
ORDER BY u.display_name DESC, u.id DESC
LIMIT @row_limit;

-- name: ListPeopleDivisionIDs :many
SELECT tm.user_id, t.division_id
FROM team_members tm
JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE tm.tenant_id = @tenant_id AND tm.user_id = ANY(@user_ids::uuid[])
  AND NOT (d.archived_at IS NOT NULL AND d.id <> @keep_division_id::uuid AND NOT @include_archived::boolean)
UNION
SELECT ds.user_id, ds.division_id
FROM division_supervisors ds
JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL
WHERE ds.tenant_id = @tenant_id AND ds.user_id = ANY(@user_ids::uuid[])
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
      AND t.division_id = @division_id
) x
WHERE x.rn <= 20
ORDER BY x.user_id, x.rn;
