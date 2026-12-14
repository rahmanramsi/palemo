-- objectives queries (owner: objectives domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
--
-- RLS (tenant_id = app.tenant_id) is the second layer; every query still filters tenant_id.
-- Soft delete: deleted_at. Writes bump version (If-Match / ETag).
--
-- List order (contract): year DESC, name, id. Keyset predicate without OR: the row value
-- (-year, name, id) sorts in list order, and `year <= @after_year` lets the index range start
-- at the boundary year (objectives_list_idx / objectives_division_list_idx). First page:
-- after_year = 2101 (above the CHECK range), after_name = '', after_id = uuid nil.
--
-- Visibility (PLAN §2c G2): restricted = false for admin/manager (all divisions); otherwise
-- division_ids is the complete readable set (or the ?division_id= intersection). Written as
-- NOT (restricted AND division_id <> ALL(ids)) because OR is banned by the tenant rule.
--
-- Risk filter (?risk=): the objective achievement is recomputed in SQL with the mirror
-- functions of internal/progress (migration 000008), so pages stay full and cursors exact:
-- KPI actual = progress_kpi_value: stored (manual) | done tasks (tasks_done) | done/total*100
-- (tasks_done_percent, NULL without tasks) | aggregate of the check-ins (checkins, migration
-- 000031); objective achievement (R2, package 5) = sum(weight * capped) / sum(weight) over the
-- MEASURED SCORED KPIs only (capped NULL for monitoring KPIs and KPIs without an achievement),
-- NULL when none is measured; capped = min(achievement, @achievement_cap)
-- (progress.AchievementCapPercent, owner decision 2026-12-13; written as a CASE because least()
-- ignores NULL). Mirror: progress.ObjectiveAchievementCoverage. risk NULL = no filter. today is
-- a parameter (organization time zone), never now().

-- name: GetObjective :one
SELECT id, division_id, year, name, description, mission_id, created_by, created_at, updated_at, version
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Row lock for every change that touches the objective's KPI set or weights (create/delete
-- KPI, PUT kpi-weights), people and delete: serializes them per objective (PLAN §2c G3).
-- name: LockObjective :one
SELECT id, division_id, year, name, description, mission_id, created_by, created_at, updated_at, version
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- Shared lock for a KPI update: the objective's year (past-year rule) cannot change until the
-- KPI write commits. Lock order: objective, then KPI (as LockObjective).
-- name: ShareObjectiveYear :one
SELECT year
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR SHARE;

-- name: ListObjectives :many
SELECT x.id, x.division_id, x.year, x.name, x.description, x.mission_id, x.created_by, x.created_at, x.updated_at, x.version
FROM (
    SELECT o.id, o.division_id, o.year, o.name, o.description, o.mission_id, o.created_by, o.created_at, o.updated_at, o.version,
           progress_year_risk(a.achievement, o.year, @today::date) AS risk
    FROM objectives o
    LEFT JOIN LATERAL (
        SELECT sum(m.weight * m.ach) / sum(m.weight) FILTER (WHERE m.ach IS NOT NULL) AS achievement
        FROM (
            SELECT k.weight::float8 AS weight,
                   CASE WHEN progress_kpi_monitoring(k.tracking_only, k.target::float8) THEN NULL
                        WHEN r.ach > @achievement_cap::float8 THEN @achievement_cap::float8 ELSE r.ach END AS ach
            FROM kpis k
            CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
                FROM tasks t
                WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
                  AND k.actual_source <> 'manual'
            ) c
            LEFT JOIN LATERAL (
                SELECT sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
                       (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest
                FROM kpi_checkins ci
                WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
            ) ck ON true
            CROSS JOIN LATERAL (
                SELECT progress_kpi_achievement(k.baseline::float8, k.target::float8,
                           progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                               progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
            ) r
            WHERE k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
        ) m
    ) a ON true
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.mission_id = coalesce(sqlc.narg(mission_id)::uuid, o.mission_id)
      AND o.year <= @after_year::smallint
      AND (-o.year, o.name, o.id) > (0 - @after_year::smallint, @after_name::text, @after_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.year DESC, x.name, x.id
LIMIT @row_limit;

-- Backward page: rows before the boundary, returned in REVERSED list order (caller reverses).
-- name: ListObjectivesBefore :many
SELECT x.id, x.division_id, x.year, x.name, x.description, x.mission_id, x.created_by, x.created_at, x.updated_at, x.version
FROM (
    SELECT o.id, o.division_id, o.year, o.name, o.description, o.mission_id, o.created_by, o.created_at, o.updated_at, o.version,
           progress_year_risk(a.achievement, o.year, @today::date) AS risk
    FROM objectives o
    LEFT JOIN LATERAL (
        SELECT sum(m.weight * m.ach) / sum(m.weight) FILTER (WHERE m.ach IS NOT NULL) AS achievement
        FROM (
            SELECT k.weight::float8 AS weight,
                   CASE WHEN progress_kpi_monitoring(k.tracking_only, k.target::float8) THEN NULL
                        WHEN r.ach > @achievement_cap::float8 THEN @achievement_cap::float8 ELSE r.ach END AS ach
            FROM kpis k
            CROSS JOIN LATERAL (
                SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
                FROM tasks t
                WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
                  AND k.actual_source <> 'manual'
            ) c
            LEFT JOIN LATERAL (
                SELECT sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
                       (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest
                FROM kpi_checkins ci
                WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
            ) ck ON true
            CROSS JOIN LATERAL (
                SELECT progress_kpi_achievement(k.baseline::float8, k.target::float8,
                           progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                               progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
            ) r
            WHERE k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
        ) m
    ) a ON true
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.mission_id = coalesce(sqlc.narg(mission_id)::uuid, o.mission_id)
      AND o.year >= @before_year::smallint
      AND (-o.year, o.name, o.id) < (0 - @before_year::smallint, @before_name::text, @before_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.year, x.name DESC, x.id DESC
LIMIT @row_limit;

-- Without ?risk=: plain keyset over objectives (no achievement aggregate before the LIMIT;
-- the page's achievement and risk come from one KPI query in Go). ListObjectives/Before are
-- used only when ?risk= is set.
-- name: ListObjectivesPage :many
SELECT o.id, o.division_id, o.year, o.name, o.description, o.mission_id, o.created_by, o.created_at, o.updated_at, o.version
FROM objectives o
WHERE o.tenant_id = @tenant_id
  AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
  AND o.deleted_at IS NULL
  AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
  AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.mission_id = coalesce(sqlc.narg(mission_id)::uuid, o.mission_id)
  AND o.year <= @after_year::smallint
  AND (-o.year, o.name, o.id) > (0 - @after_year::smallint, @after_name::text, @after_id::uuid)
ORDER BY o.year DESC, o.name, o.id
LIMIT @row_limit;

-- name: ListObjectivesPageBefore :many
SELECT o.id, o.division_id, o.year, o.name, o.description, o.mission_id, o.created_by, o.created_at, o.updated_at, o.version
FROM objectives o
WHERE o.tenant_id = @tenant_id
  AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
  AND o.deleted_at IS NULL
  AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
  AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.mission_id = coalesce(sqlc.narg(mission_id)::uuid, o.mission_id)
  AND o.year >= @before_year::smallint
  AND (-o.year, o.name, o.id) < (0 - @before_year::smallint, @before_name::text, @before_id::uuid)
ORDER BY o.year, o.name DESC, o.id DESC
LIMIT @row_limit;

-- Cursor boundary re-read that still finds a soft-deleted row (its year/name stay a valid
-- keyset boundary); the caller applies the list's visibility predicate.
-- name: GetObjectiveBoundary :one
SELECT id, division_id, year, name
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id;

-- name: CreateObjective :one
INSERT INTO objectives (tenant_id, division_id, year, name, description, mission_id, created_by)
VALUES (@tenant_id, @division_id, @year, @name, sqlc.narg(description)::text, @mission_id, @created_by)
RETURNING id, division_id, year, name, description, mission_id, created_by, created_at, updated_at, version;

-- If-Match update. name/year NULL = unchanged; set_description = false leaves description
-- unchanged, true writes it (NULL clears); mission_id NULL = unchanged (the service checked the
-- new mission is active and in the objective's division; the composite FK re-checks the division). Zero rows = stale version (caller loaded the row).
-- name: UpdateObjective :one
UPDATE objectives
SET name = coalesce(sqlc.narg(name)::text, name),
    year = coalesce(sqlc.narg(year)::smallint, year),
    description = CASE WHEN @set_description::boolean THEN sqlc.narg(description)::text ELSE description END,
    mission_id = coalesce(sqlc.narg(mission_id)::uuid, mission_id),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id, division_id, year, name, description, mission_id, created_by, created_at, updated_at, version;

-- Version bump after a change of the KPI set, weights or people (objective ETag).
-- name: BumpObjectiveVersion :one
UPDATE objectives
SET version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, division_id, year, name, description, mission_id, created_by, created_at, updated_at, version;

-- name: SoftDeleteObjective :execrows
UPDATE objectives
SET deleted_at = now(), version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- People of a page of objectives (ObjectiveDetail.people, max 200 per objective by contract).
-- name: ListObjectivePeople :many
SELECT op.objective_id, op.role AS people_role, u.id AS user_id, u.display_name, u.role AS user_role
FROM objective_people op
JOIN users u ON u.tenant_id = op.tenant_id AND u.id = op.user_id
WHERE op.tenant_id = @tenant_id AND op.objective_id = ANY(@objective_ids::uuid[])
ORDER BY op.objective_id, op.role, u.display_name, u.id
LIMIT 20000;

-- Whole-set replacement (PUT /objectives/{id}/people) after LockObjective: delete, then
-- insert. Only active users of this tenant are inserted; the caller compares the count with
-- the request and rolls back (422 not_found on people[i].user_id) when any is missing.
-- name: DeleteObjectivePeople :many
DELETE FROM objective_people
WHERE tenant_id = @tenant_id AND objective_id = @objective_id
RETURNING user_id, role;

-- name: InsertObjectivePeople :many
INSERT INTO objective_people (tenant_id, objective_id, user_id, role)
SELECT u.tenant_id, @objective_id::uuid, u.id, v.role
FROM unnest(@user_ids::uuid[]) WITH ORDINALITY AS i(user_id, n)
JOIN unnest(@roles::text[]) WITH ORDINALITY AS v(role, n) ON v.n = i.n
JOIN users u ON u.id = i.user_id
WHERE u.tenant_id = @tenant_id AND u.deactivated_at IS NULL
FOR SHARE OF u
RETURNING user_id;

-- ObjectiveDetail.division_name (D-25): the name of the objective's division, including a
-- soft-deleted one (the objective still points at it). PK lookup.
-- name: ObjectiveDivisionName :one
SELECT name
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id;
