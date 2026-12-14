-- Excel import/export of a division's missions, objectives, KPIs, tasks and check-ins
-- (package 5 R8/R9; internal/kpiimport). Every read is bounded (LIMIT = contract cap + 1 so
-- the service can report an overflow) and filtered by tenant first; RLS is the second layer.

-- name: ImportGetDivision :one
SELECT id, name, vision, version
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Commit: serializes imports and mission-list edits of one division (UpdateDivision takes the
-- same row lock first).
-- name: ImportLockDivision :one
SELECT id, name, vision, version
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: ImportListActiveMissions :many
SELECT id, position, text, version
FROM division_missions
WHERE tenant_id = @tenant_id AND division_id = @division_id AND archived_at IS NULL
ORDER BY position, id
LIMIT 101;

-- Objectives of a division and year (natural key division + year + name), creation order
-- (the export numbers them "1. ", "2. ", ... in this order).
-- name: ImportListObjectives :many
SELECT o.id, o.name, o.description, o.mission_id, o.version, (m.archived_at IS NOT NULL)::boolean AS mission_archived,
       m.position AS mission_position
FROM objectives o
JOIN division_missions m ON m.tenant_id = o.tenant_id AND m.id = o.mission_id
WHERE o.tenant_id = @tenant_id AND o.division_id = @division_id AND o.year = @year AND o.deleted_at IS NULL
ORDER BY o.created_at, o.id
LIMIT 501;

-- Commit: lock the objectives of the year (KPI create/weights hold the objective row lock, as
-- objectives.CreateKPI does). Lock order: division, then objectives by id.
-- name: ImportLockObjectives :many
SELECT id
FROM objectives
WHERE tenant_id = @tenant_id AND division_id = @division_id AND year = @year AND deleted_at IS NULL
ORDER BY id
LIMIT 501
FOR UPDATE;

-- KPIs of a set of objectives (≤ 50 per objective). baseline/target/actual stay numeric
-- (nullable since migration 000031).
-- name: ImportListKpis :many
SELECT k.id, k.objective_id, k.name, k.unit, k.baseline, k.target, k.actual_source, k.actual,
       k.direction, k.weight, k.pic_id, k.position, k.version, k.frequency, k.aggregation,
       k.definition, k.tracking_only, u.display_name AS pic_name
FROM kpis k
LEFT JOIN users u ON u.tenant_id = k.tenant_id AND u.id = k.pic_id
WHERE k.tenant_id = @tenant_id AND k.objective_id = ANY(@objective_ids::uuid[]) AND k.deleted_at IS NULL
ORDER BY k.objective_id, k.position, k.id
LIMIT 25001;

-- Tasks (key activities) of a set of KPIs.
-- name: ImportListTasks :many
SELECT id, kpi_id, title, position
FROM tasks
WHERE tenant_id = @tenant_id AND kpi_id = ANY(@kpi_ids::uuid[]) AND deleted_at IS NULL
ORDER BY kpi_id, position, id
LIMIT 50001;

-- Check-ins of a set of KPIs (≤ 12 per KPI by the period rule).
-- name: ImportListCheckins :many
SELECT id, kpi_id, period_start, value, note
FROM kpi_checkins
WHERE tenant_id = @tenant_id AND kpi_id = ANY(@kpi_ids::uuid[])
ORDER BY kpi_id, period_start
LIMIT 300001;

-- Active members (team members) and supervisors of a division: PIC candidates.
-- name: ImportListDivisionPeople :many
SELECT u.id, u.email, u.display_name
FROM users u
WHERE u.tenant_id = @tenant_id AND u.deactivated_at IS NULL
  AND u.id IN (
    SELECT tm.user_id
    FROM team_members tm
    JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
    WHERE tm.tenant_id = @tenant_id AND t.division_id = @division_id
    UNION
    SELECT ds.user_id
    FROM division_supervisors ds
    WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id
  )
ORDER BY u.id
LIMIT 5001;

-- name: ImportSetDivisionVision :one
UPDATE divisions
SET vision = sqlc.narg(vision)::text, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING version;

-- name: ImportUpdateMissionText :execrows
UPDATE division_missions
SET text = @text, version = version + 1
WHERE tenant_id = @tenant_id AND division_id = @division_id AND id = @id AND archived_at IS NULL;

-- name: ImportInsertMission :one
INSERT INTO division_missions (tenant_id, division_id, position, text)
VALUES (@tenant_id, @division_id, @position, @text)
RETURNING id;

-- name: ImportCreateObjective :one
INSERT INTO objectives (tenant_id, division_id, year, name, description, mission_id, created_by)
VALUES (@tenant_id, @division_id, @year, @name, sqlc.narg(description)::text, @mission_id, @created_by)
RETURNING id, version;

-- name: ImportUpdateObjective :one
UPDATE objectives
SET name = @name, description = sqlc.narg(description)::text, mission_id = @mission_id, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING version;

-- name: ImportCreateKpi :one
INSERT INTO kpis (tenant_id, division_id, objective_id, name, unit, baseline, target, actual_source,
                  actual, direction, weight, pic_id, created_by, position, frequency, aggregation,
                  definition, tracking_only)
VALUES (@tenant_id, @division_id, @objective_id, @name, sqlc.narg(unit)::text, sqlc.narg(baseline)::float8,
        sqlc.narg(target)::float8, @actual_source, sqlc.narg(actual)::float8, @direction, @weight,
        sqlc.narg(pic_id)::uuid, @created_by, @position, @frequency, @aggregation,
        sqlc.narg(definition)::text, @tracking_only)
RETURNING id;

-- Full replacement of the importable fields (the service merged the file over the locked row).
-- name: ImportUpdateKpi :execrows
UPDATE kpis
SET name = @name, unit = sqlc.narg(unit)::text, baseline = sqlc.narg(baseline)::float8,
    target = sqlc.narg(target)::float8, actual_source = @actual_source, actual = sqlc.narg(actual)::float8,
    direction = @direction, pic_id = sqlc.narg(pic_id)::uuid, frequency = @frequency,
    aggregation = @aggregation, definition = sqlc.narg(definition)::text, tracking_only = @tracking_only,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;
