-- name: ListKpisForObjectives :many
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, k.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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

-- name: GetKpi :one
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, k.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, o.year AS objective_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id
             ORDER BY kp.is_primary DESC, kp.position, kp.user_id LIMIT 10)::uuid[] AS pic_ids
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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

-- name: LockKpi :one
SELECT id, objective_id, version
FROM kpis
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: ListObjectiveKpis :many
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, k.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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
SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
       k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version, k.created_at,
       k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, k.frequency, k.aggregation,
       k.definition, k.tracking_only, k.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at
FROM kpis k
LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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

-- name: CreateKpi :one
INSERT INTO kpis (tenant_id, division_id, objective_id, name, unit, baseline, target, actual_source,
                  direction, weight, pic_id, created_by, position, frequency, aggregation,
                  definition, tracking_only)
VALUES (@tenant_id, @division_id, @objective_id, @name, sqlc.narg(unit)::text, sqlc.narg(baseline)::float8,
        sqlc.narg(target)::float8, @actual_source, @direction, 100,
        sqlc.narg(pic_id)::uuid, @created_by, @position, @frequency, @aggregation,
        sqlc.narg(definition)::text, @tracking_only)
RETURNING id;

-- name: UpdateKpi :execrows
UPDATE kpis
SET name = @name, unit = sqlc.narg(unit)::text, baseline = sqlc.narg(baseline)::float8,
    target = sqlc.narg(target)::float8, actual_source = @actual_source,
    direction = @direction, pic_id = sqlc.narg(pic_id)::uuid, frequency = @frequency,
    aggregation = @aggregation, definition = sqlc.narg(definition)::text, tracking_only = @tracking_only,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL;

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

-- name: IsActiveDivisionMember :one
SELECT EXISTS (
    SELECT 1
    FROM division_members dm
    JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
    WHERE dm.tenant_id = @tenant_id AND dm.user_id = @user_id AND dm.division_id = @division_id
) AS is_member;

-- name: ListKpisAcross :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.direction, x.weight, x.pic_id, x.pic_name, x.position, x.version, x.created_at,
       x.updated_at, x.tasks_done, x.tasks_total, x.frequency, x.aggregation, x.definition,
       x.tracking_only, x.evidence_required, x.checkin_starts::date[] AS checkin_starts, x.checkin_values::float8[] AS checkin_values,
       x.last_checkin_at, x.objective_year,
       x.objective_name
FROM (
    SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
           k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version,
           k.created_at, k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total,
           k.frequency, k.aggregation, k.definition, k.tracking_only, k.evidence_required, ck.starts AS checkin_starts,
           ck.vals AS checkin_values, ck.last_at::timestamptz AS last_checkin_at,
           o.year AS objective_year, o.name AS objective_name,
           progress_kpi_risk(a.ach, o.year, @today::date, a.mon) AS risk
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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
                   progress_kpi_value(k.actual_source, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) a
    WHERE o.tenant_id = @tenant_id
      AND o.deleted_at IS NULL
      AND o.division_id = @division_id
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND strpos(lower(k.name || ' ' || o.name), @q::text) > 0
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM kpi_pics kpp WHERE kpp.tenant_id = k.tenant_id AND kpp.kpi_id = k.id AND kpp.user_id = sqlc.narg(pic_id)::uuid))
      AND NOT (@without_pic::boolean AND progress_kpi_monitoring(k.tracking_only, k.target::float8))
      AND NOT (@without_pic::boolean AND EXISTS (SELECT 1 FROM kpi_pics kn WHERE kn.tenant_id = k.tenant_id AND kn.kpi_id = k.id))
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period_from(k.frequency, o.year, @today::date,
                                                           kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date))),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start >= kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date)
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year <= @after_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          > (0 - @after_year::smallint, @after_name::text, @after_objective_id::uuid, @after_position::int, @after_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.objective_year DESC, x.objective_name, x.objective_id, x.position, x.id
LIMIT @row_limit;

-- name: ListKpisAcrossBefore :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.direction, x.weight, x.pic_id, x.pic_name, x.position, x.version, x.created_at,
       x.updated_at, x.tasks_done, x.tasks_total, x.frequency, x.aggregation, x.definition,
       x.tracking_only, x.evidence_required, x.checkin_starts::date[] AS checkin_starts, x.checkin_values::float8[] AS checkin_values,
       x.last_checkin_at, x.objective_year,
       x.objective_name
FROM (
    SELECT k.id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target, k.actual_source,
           k.direction, k.weight, k.pic_id, pu.display_name AS pic_name, k.position, k.version,
           k.created_at, k.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total,
           k.frequency, k.aggregation, k.definition, k.tracking_only, k.evidence_required, ck.starts AS checkin_starts,
           ck.vals AS checkin_values, ck.last_at::timestamptz AS last_checkin_at,
           o.year AS objective_year, o.name AS objective_name,
           progress_kpi_risk(a.ach, o.year, @today::date, a.mon) AS risk
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    LEFT JOIN users pu ON pu.tenant_id = k.tenant_id AND pu.id = k.pic_id
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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
                   progress_kpi_value(k.actual_source, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) a
    WHERE o.tenant_id = @tenant_id
      AND o.deleted_at IS NULL
      AND o.division_id = @division_id
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND strpos(lower(k.name || ' ' || o.name), @q::text) > 0
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM kpi_pics kpp WHERE kpp.tenant_id = k.tenant_id AND kpp.kpi_id = k.id AND kpp.user_id = sqlc.narg(pic_id)::uuid))
      AND NOT (@without_pic::boolean AND progress_kpi_monitoring(k.tracking_only, k.target::float8))
      AND NOT (@without_pic::boolean AND EXISTS (SELECT 1 FROM kpi_pics kn WHERE kn.tenant_id = k.tenant_id AND kn.kpi_id = k.id))
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period_from(k.frequency, o.year, @today::date,
                                                           kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date))),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start >= kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date)
                          AND co.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)))
                   IS DISTINCT FROM sqlc.narg(needs_checkin)::boolean)
      AND o.year >= @before_year::smallint
      AND (-o.year, o.name, o.id, k.position, k.id)
          < (0 - @before_year::smallint, @before_name::text, @before_objective_id::uuid, @before_position::int, @before_id::uuid)
) x
WHERE x.risk = coalesce(sqlc.narg(risk)::text, x.risk)
ORDER BY x.objective_year, x.objective_name DESC, x.objective_id DESC, x.position DESC, x.id DESC
LIMIT @row_limit;

-- name: GetKpiAcrossBoundary :one
SELECT k.id, o.division_id, o.year, o.name, o.id AS objective_id, k.position, k.pic_id,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id LIMIT 10)::uuid[] AS pic_ids
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
WHERE k.tenant_id = @tenant_id AND k.id = @id;

-- name: ListKpisAcrossPage :many
SELECT x.id, x.objective_id, x.division_id, x.name, x.unit, x.baseline, x.target, x.actual_source,
       x.direction, x.weight, x.pic_id, pu.display_name AS pic_name, x.position, x.version, x.created_at,
       x.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, x.frequency, x.aggregation,
       x.definition, x.tracking_only, x.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, x.objective_year, x.objective_name
FROM (
    SELECT k.id, k.tenant_id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target,
           k.actual_source, k.direction, k.weight, k.pic_id, k.position, k.version, k.created_at,
           k.updated_at, k.frequency, k.aggregation, k.definition, k.tracking_only, k.evidence_required,
           o.year AS objective_year, o.name AS objective_name
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    WHERE o.tenant_id = @tenant_id
      AND o.deleted_at IS NULL
      AND o.division_id = @division_id
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND strpos(lower(k.name || ' ' || o.name), @q::text) > 0
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM kpi_pics kpp WHERE kpp.tenant_id = k.tenant_id AND kpp.kpi_id = k.id AND kpp.user_id = sqlc.narg(pic_id)::uuid))
      AND NOT (@without_pic::boolean AND progress_kpi_monitoring(k.tracking_only, k.target::float8))
      AND NOT (@without_pic::boolean AND EXISTS (SELECT 1 FROM kpi_pics kn WHERE kn.tenant_id = k.tenant_id AND kn.kpi_id = k.id))
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period_from(k.frequency, o.year, @today::date,
                                                           kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date))),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start >= kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date)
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
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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
       x.direction, x.weight, x.pic_id, pu.display_name AS pic_name, x.position, x.version, x.created_at,
       x.updated_at, c.done::int AS tasks_done, c.total::int AS tasks_total, x.frequency, x.aggregation,
       x.definition, x.tracking_only, x.evidence_required, coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ck.last_at::timestamptz AS last_checkin_at, x.objective_year, x.objective_name
FROM (
    SELECT k.id, k.tenant_id, k.objective_id, k.division_id, k.name, k.unit, k.baseline, k.target,
           k.actual_source, k.direction, k.weight, k.pic_id, k.position, k.version, k.created_at,
           k.updated_at, k.frequency, k.aggregation, k.definition, k.tracking_only, k.evidence_required,
           o.year AS objective_year, o.name AS objective_name
    FROM objectives o
    JOIN kpis k ON k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL
    WHERE o.tenant_id = @tenant_id
      AND o.deleted_at IS NULL
      AND o.division_id = @division_id
      AND o.year = coalesce(sqlc.narg(year)::smallint, o.year)
      AND o.id = coalesce(sqlc.narg(objective_id)::uuid, o.id)
      AND strpos(lower(k.name || ' ' || o.name), @q::text) > 0
      AND NOT (sqlc.narg(pic_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM kpi_pics kpp WHERE kpp.tenant_id = k.tenant_id AND kpp.kpi_id = k.id AND kpp.user_id = sqlc.narg(pic_id)::uuid))
      AND NOT (@without_pic::boolean AND progress_kpi_monitoring(k.tracking_only, k.target::float8))
      AND NOT (@without_pic::boolean AND EXISTS (SELECT 1 FROM kpi_pics kn WHERE kn.tenant_id = k.tenant_id AND kn.kpi_id = k.id))
      AND NOT (sqlc.narg(needs_checkin)::boolean IS NOT NULL
               AND kpi_checkin_needs_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                       EXISTS (SELECT 1 FROM kpi_checkins cd
                               WHERE cd.tenant_id = k.tenant_id AND cd.kpi_id = k.id
                                 AND cd.period_start = kpi_checkin_due_period_from(k.frequency, o.year, @today::date,
                                                           kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date))),
                       (SELECT count(*) FROM kpi_checkins co
                        WHERE co.tenant_id = k.tenant_id AND co.kpi_id = k.id
                          AND co.period_start >= kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date)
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
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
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

-- name: ObjectiveKpiVersionSum :one
SELECT coalesce(sum(version), 0)::bigint AS n
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id;

-- name: ListMyKpiFillStates :many
SELECT k.frequency, k.created_at, o.year,
       ARRAY(SELECT ci.period_start FROM kpi_checkins ci
             WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id)::date[] AS checkin_starts
FROM kpi_pics kp
JOIN kpis k ON k.tenant_id = kp.tenant_id AND k.id = kp.kpi_id AND k.deleted_at IS NULL AND k.actual_source = 'checkins'
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE kp.tenant_id = @tenant_id AND kp.user_id = @user_id AND o.division_id = @division_id
  AND o.year >= @from_year::smallint AND o.year <= @to_year::smallint;
