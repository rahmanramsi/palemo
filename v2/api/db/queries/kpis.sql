-- kpis queries (owner: objectives domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
--
-- Numbers: kpis.baseline/target/actual are numeric(18,4); baseline/target are NULLable since
-- 000031 (read as numeric → pgtype.Numeric, never cast to a non-null float8 column) and written
-- from float8 parameters (the service rounds to 4 decimals first). Automatic actuals (Q12) are
-- never stored: every KPI read returns tasks_done/tasks_total from ONE aggregate per query
-- (lateral count over tasks_kpi_position_idx), never one query per KPI. Check-in KPIs
-- (actual_source = 'checkins', package 5) get their check-in period starts / values / last
-- change from one lateral aggregate in the same statement (kpi_checkins_period_key); the Go side
-- derives the actual and the due/overdue state with internal/kpiperiod. The PIC name comes
-- from the same query (Kpi.pic).

-- KPIs of a page of objectives (Objective.kpis, max 50 per objective): one query per page.
-- name: ListKpisForObjectives :many
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source, k.actual,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
) ck ON true
WHERE k.tenant_id = @tenant_id AND k.objective_id = ANY(@objective_ids::uuid[]) AND k.deleted_at IS NULL
ORDER BY k.objective_id, k.position, k.id
LIMIT 5100;

-- One KPI with its objective's year (risk, past-year rule).
-- name: GetKpi :one
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source, k.actual,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, o.year AS objective_year
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
) ck ON true
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;

-- Row lock of one KPI (delete: FOR UPDATE conflicts with the FK KEY SHARE lock of a concurrent
-- task insert, so the kpi_has_tasks check cannot miss an in-flight task).
-- name: LockKpi :one
SELECT id, objective_id, version
FROM kpis
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- KPIs of one objective by position, id (listObjectiveKpis). First page: after_position = -1.
-- name: ListObjectiveKpis :many
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source, k.actual,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
) ck ON true
WHERE k.tenant_id = @tenant_id AND k.objective_id = @objective_id AND k.deleted_at IS NULL
  AND (k.position, k.id) > (@after_position::int, @after_id::uuid)
ORDER BY k.position, k.id
LIMIT @row_limit;

-- name: ListObjectiveKpisBefore :many
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source, k.actual,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
) ck ON true
WHERE k.tenant_id = @tenant_id AND k.objective_id = @objective_id AND k.deleted_at IS NULL
  AND (k.position, k.id) < (@before_position::int, @before_id::uuid)
ORDER BY k.position DESC, k.id DESC
LIMIT @row_limit;

-- Current KPI ids and weights of a locked objective, by position (equal split order, weights
-- PUT completeness check). monitoring (R3: tracking_only or no target, progress_kpi_monitoring)
-- KPIs take no part in weights: callers split / check only the scored ones. Bounded by the
-- 50-KPI limit.
-- name: ListObjectiveKpiWeights :many
SELECT id, weight, progress_kpi_monitoring(tracking_only, target::float8)::boolean AS monitoring
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id AND deleted_at IS NULL
ORDER BY position, id
LIMIT 1000;

-- name: NextKpiPosition :one
SELECT least(coalesce(max(position) + 1, 0), 1000)::int AS position
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id AND deleted_at IS NULL;

-- weight is a placeholder (100); the caller re-splits the scored KPIs' weights right after.
-- baseline / target NULL = none (package 5; NULL target = monitoring KPI).
-- name: CreateKpi :one
INSERT INTO kpis (tenant_id, division_id, objective_id, name, unit, baseline, target, actual_source,
                  actual, direction, weight, pic_id, created_by, position, frequency, aggregation,
                  definition, tracking_only)
VALUES (@tenant_id, @division_id, @objective_id, @name, sqlc.narg(unit)::text, sqlc.narg(baseline)::float8,
        sqlc.narg(target)::float8, @actual_source, sqlc.narg(actual)::float8, @direction, 100,
        sqlc.narg(pic_id)::uuid, @created_by, @position, @frequency, @aggregation,
        sqlc.narg(definition)::text, @tracking_only)
RETURNING id;

-- Full replacement of the editable fields (the service merges the patch over the loaded row).
-- Zero rows = stale version.
-- name: UpdateKpi :execrows
UPDATE kpis
SET name = @name, unit = sqlc.narg(unit)::text, baseline = sqlc.narg(baseline)::float8,
    target = sqlc.narg(target)::float8, actual_source = @actual_source, actual = sqlc.narg(actual)::float8,
    direction = @direction, pic_id = sqlc.narg(pic_id)::uuid, frequency = @frequency,
    aggregation = @aggregation, definition = sqlc.narg(definition)::text, tracking_only = @tracking_only,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL;

-- Set weights of an objective's KPIs in one statement (equal split or PUT kpi-weights); the
-- version of a KPI is bumped only when its weight changes.
-- name: SetKpiWeights :many
UPDATE kpis k
SET weight = v.weight,
    version = k.version + CASE WHEN k.weight <> v.weight THEN 1 ELSE 0 END
FROM (
    SELECT i.id, w.weight
    FROM unnest(@ids::uuid[]) WITH ORDINALITY AS i(id, n)
    JOIN unnest(@weights::int[]) WITH ORDINALITY AS w(weight, n) ON w.n = i.n
) AS v
WHERE k.tenant_id = @tenant_id AND k.id = v.id AND k.objective_id = @objective_id AND k.deleted_at IS NULL
RETURNING k.id;

-- name: SoftDeleteKpi :execrows
UPDATE kpis
SET deleted_at = now(), version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: CountObjectiveKpis :one
SELECT count(*)::int AS n
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id AND deleted_at IS NULL;

-- name: KpiHasTasks :one
SELECT EXISTS (
    SELECT 1 FROM tasks t
    WHERE t.tenant_id = @tenant_id AND t.kpi_id = @kpi_id AND t.deleted_at IS NULL
) AS has_tasks;

-- KPI PIC (Q10, pic_not_in_division): an active user who belongs to the division through a
-- team or supervises it. UNION instead of OR (tenant rule).
-- name: IsActiveDivisionMember :one
SELECT EXISTS (
    SELECT 1
    FROM (
        SELECT tm.user_id
        FROM team_members tm
        JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
        WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id AND t.division_id = @division_id
        UNION ALL
        SELECT ds.user_id
        FROM division_supervisors ds
        WHERE ds.tenant_id = @tenant_id AND ds.user_id = @user_id AND ds.division_id = @division_id
    ) m
    JOIN users u ON u.id = m.user_id
    WHERE u.tenant_id = @tenant_id AND u.deactivated_at IS NULL
) AS is_member;

-- KPIs across objectives (GET /kpis): KPIs of live objectives, ordered (objective year DESC,
-- objective name, objective id, KPI position, KPI id) like GET /objectives, so the keyset
-- drives objectives_list_idx / objectives_division_list_idx and then kpis_objective_idx per
-- objective (incremental sort on position, id). Keyset predicate without OR: the row value
-- (-year, name, objective id, position, id) sorts in list order; `year <= @after_year` lets the
-- index range start at the boundary year. First page: after_year = 2101, after_name = '',
-- after_objective_id = uuid nil, after_position = -1, after_id = uuid nil.
-- Visibility (PLAN §2c G2) as objectives.sql: restricted = false for admin/manager; otherwise
-- division_ids is the complete readable set (or the ?division_id= intersection).
-- risk = progress_kpi_risk (migration 000031: monitoring → not_measured, check-in KPIs against
-- their expected line, otherwise progress_year_risk) over the SQL mirror of the KPI actual
-- (progress_kpi_value) and achievement; risk NULL = no filter.
-- pic_id NULL = no filter (?pic_id=; with pic_id=me the caller passes restricted = false: the PIC
-- reads their KPIs anywhere). needs_checkin NULL = no filter; otherwise kpi_checkin_needs (R4/R5)
-- over two index probes of kpi_checkins, evaluated only when the filter is set. Task counts: one lateral aggregate per KPI row in the same statement
-- (tasks_kpi_position_idx), never one query per KPI. today: organization calendar date.
-- name: ListKpisAcross :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.actual, x.direction, x.weight, x.pic_id, x.pic_name, x.position, x.version, x.created_at,
       x.updated_at, x.tasks_done, x.tasks_total, x.frequency, x.aggregation, x.definition,
       x.tracking_only, x.checkin_starts::date[] AS checkin_starts, x.checkin_values::float8[] AS checkin_values,
       x.last_checkin_at, x.objective_year,
       x.objective_name
FROM (
    SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
           k.actual, k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version,
           k.created_at, k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total,
           k.frequency, k.aggregation, k.definition, k.tracking_only, ck.starts AS checkin_starts,
           ck.vals AS checkin_values, ck.last_at::timestamptz AS last_checkin_at,
           o.year AS objective_year, o.name AS objective_name,
           progress_kpi_risk(a.ach, o.year, @today::date, a.mon, k.actual_source, k.aggregation, k.frequency) AS risk
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
    ) c
    LEFT JOIN LATERAL (
        SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
               array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
               max(ci.updated_at) AS last_at,
               sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
               (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest
        FROM kpi_checkins ci
        WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
    ) ck ON true
    CROSS JOIN LATERAL (
        SELECT progress_kpi_monitoring(k.tracking_only, k.target::float8) AS mon,
               progress_kpi_achievement(k.baseline::float8, k.target::float8,
                   progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) a
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND k.pic_id IS DISTINCT FROM sqlc.narg(pic_id)::uuid)
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs(k.actual_source, k.frequency, o.year, @today::date,
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period(k.frequency, o.year, @today::date)),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year <= @after_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          > (0 - @after_year::smallint, @after_name::text, @after_objective_id::uuid, @after_position::int, @after_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.objective_year DESC, x.objective_name, x.objective_id, x.position, x.id
LIMIT @row_limit;

-- Backward page: rows before the boundary, returned in REVERSED list order (caller reverses).
-- name: ListKpisAcrossBefore :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.actual, x.direction, x.weight, x.pic_id, x.pic_name, x.position, x.version, x.created_at,
       x.updated_at, x.tasks_done, x.tasks_total, x.frequency, x.aggregation, x.definition,
       x.tracking_only, x.checkin_starts::date[] AS checkin_starts, x.checkin_values::float8[] AS checkin_values,
       x.last_checkin_at, x.objective_year,
       x.objective_name
FROM (
    SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
           k.actual, k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version,
           k.created_at, k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total,
           k.frequency, k.aggregation, k.definition, k.tracking_only, ck.starts AS checkin_starts,
           ck.vals AS checkin_values, ck.last_at::timestamptz AS last_checkin_at,
           o.year AS objective_year, o.name AS objective_name,
           progress_kpi_risk(a.ach, o.year, @today::date, a.mon, k.actual_source, k.aggregation, k.frequency) AS risk
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
    ) c
    LEFT JOIN LATERAL (
        SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
               array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
               max(ci.updated_at) AS last_at,
               sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
               (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest
        FROM kpi_checkins ci
        WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
    ) ck ON true
    CROSS JOIN LATERAL (
        SELECT progress_kpi_monitoring(k.tracking_only, k.target::float8) AS mon,
               progress_kpi_achievement(k.baseline::float8, k.target::float8,
                   progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) a
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND k.pic_id IS DISTINCT FROM sqlc.narg(pic_id)::uuid)
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs(k.actual_source, k.frequency, o.year, @today::date,
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period(k.frequency, o.year, @today::date)),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year >= @before_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          < (0 - @before_year::smallint, @before_name::text, @before_objective_id::uuid, @before_position::int, @before_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.objective_year, x.objective_name DESC, x.objective_id DESC, x.position DESC, x.id DESC
LIMIT @row_limit;

-- Cursor boundary of GET /kpis re-read by KPI id (objective name too long for the cursor).
-- Includes soft-deleted KPIs/objectives: a boundary deleted between page loads keeps its
-- position. The caller re-applies the list visibility to division_id.
-- name: GetKpiAcrossBoundary :one
SELECT k.id, o.division_id, o.year, o.name, o.id AS objective_id, k.position, k.pic_id
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
WHERE k.tenant_id = @tenant_id AND k.id = @id;

-- GET /kpis without ?risk=: plain keyset over objectives + KPIs first (index order, LIMIT before
-- any aggregate), then the page's task counts (one lateral aggregate per page row, at most
-- row_limit) and PIC in the same statement. ListKpisAcross/Before are used only with ?risk=.
-- name: ListKpisAcrossPage :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.actual, x.direction, x.weight, x.pic_id, pu.display_name AS pic_name, x.position, x.version, x.created_at,
       x.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, x.frequency, x.aggregation,
       x.definition, x.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, x.objective_year, x.objective_name
FROM (
    SELECT k.id, k.tenant_id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target,
           k.actual_source, k.actual, k.direction, k.weight, k.pic_id, k.position, k.version, k.created_at,
           k.updated_at, k.frequency, k.aggregation, k.definition, k.tracking_only,
           o.year AS objective_year, o.name AS objective_name
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND k.pic_id IS DISTINCT FROM sqlc.narg(pic_id)::uuid)
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs(k.actual_source, k.frequency, o.year, @today::date,
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period(k.frequency, o.year, @today::date)),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year <= @after_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          > (0 - @after_year::smallint, @after_name::text, @after_objective_id::uuid, @after_position::int, @after_id::uuid)
    ORDER BY o.year DESC, o.name, o.id, k.position, k.id
    LIMIT @row_limit
) x
LEFT JOIN users pu ON pu.tenant_id = x.tenant_id AND pu.id = x.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = x.tenant_id AND t.kpi_id = x.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = x.tenant_id AND ci.kpi_id = x.id AND x.actual_source = 'checkins'
) ck ON true
ORDER BY x.objective_year DESC, x.objective_name, x.objective_id, x.position, x.id;

-- name: ListKpisAcrossPageBefore :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.actual, x.direction, x.weight, x.pic_id, pu.display_name AS pic_name, x.position, x.version, x.created_at,
       x.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, x.frequency, x.aggregation,
       x.definition, x.tracking_only, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, x.objective_year, x.objective_name
FROM (
    SELECT k.id, k.tenant_id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target,
           k.actual_source, k.actual, k.direction, k.weight, k.pic_id, k.position, k.version, k.created_at,
           k.updated_at, k.frequency, k.aggregation, k.definition, k.tracking_only,
           o.year AS objective_year, o.name AS objective_name
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    WHERE o.tenant_id = @tenant_id
      AND o.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND o.deleted_at IS NULL
      AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND k.pic_id IS DISTINCT FROM sqlc.narg(pic_id)::uuid)
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs(k.actual_source, k.frequency, o.year, @today::date,
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period(k.frequency, o.year, @today::date)),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year >= @before_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          < (0 - @before_year::smallint, @before_name::text, @before_objective_id::uuid, @before_position::int, @before_id::uuid)
    ORDER BY o.year, o.name DESC, o.id DESC, k.position DESC, k.id DESC
    LIMIT @row_limit
) x
LEFT JOIN users pu ON pu.tenant_id = x.tenant_id AND pu.id = x.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE t.status = 'done') AS done, count(*) AS total
    FROM tasks t
    WHERE t.tenant_id = x.tenant_id AND t.kpi_id = x.id AND t.deleted_at IS NULL
) c
LEFT JOIN LATERAL (
    SELECT array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals,
           max(ci.updated_at) AS last_at
    FROM kpi_checkins ci
    WHERE ci.tenant_id = x.tenant_id AND ci.kpi_id = x.id AND x.actual_source = 'checkins'
) ck ON true
ORDER BY x.objective_year, x.objective_name DESC, x.objective_id DESC, x.position DESC, x.id DESC;

-- ObjectiveDetail.activity_version: objective version + the versions of all its KPIs, soft-deleted
-- ones included (every audited objective/KPI change bumps one of them; kpis_objective_any_idx).
-- name: ObjectiveKpiVersionSum :one
SELECT coalesce(sum(version), 0)::bigint AS n
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id;
