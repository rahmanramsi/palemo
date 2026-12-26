-- name: ListActiveMissionsForDivisions :many
SELECT id, division_id, position, text, archived_at
FROM division_missions
WHERE tenant_id = @tenant_id
  AND division_id = ANY(@division_ids::uuid[])
  AND archived_at IS NULL
ORDER BY division_id, position, id;

-- name: LockActiveMissions :many
SELECT id, division_id, position, text, archived_at
FROM division_missions
WHERE tenant_id = @tenant_id
  AND division_id = @division_id
  AND archived_at IS NULL
ORDER BY position, id
FOR UPDATE;

-- name: ListMissionsByIDs :many
SELECT id, division_id, position, text, archived_at
FROM division_missions
WHERE tenant_id = @tenant_id
  AND id = ANY(@ids::uuid[]);

-- name: ShareMission :one
SELECT id, division_id, position, text, archived_at
FROM division_missions
WHERE tenant_id = @tenant_id AND id = @id
FOR SHARE;

-- name: CountActiveMissions :one
SELECT count(*)::integer
FROM division_missions
WHERE tenant_id = @tenant_id
  AND division_id = @division_id
  AND archived_at IS NULL;

-- name: ArchiveMissions :execrows
UPDATE division_missions
SET archived_at = now(), version = version + 1
WHERE tenant_id = @tenant_id
  AND division_id = @division_id
  AND id = ANY(@ids::uuid[])
  AND archived_at IS NULL;

-- name: UpdateMissions :execrows
UPDATE division_missions m
SET position = v.position, text = v.text, version = m.version + 1
FROM (
    SELECT i.id, p.position, x.text
    FROM unnest(@ids::uuid[]) WITH ORDINALITY AS i(id, n)
    JOIN unnest(@positions::integer[]) WITH ORDINALITY AS p(position, n) ON p.n = i.n
    JOIN unnest(@texts::text[]) WITH ORDINALITY AS x(text, n) ON x.n = i.n
) v
WHERE m.tenant_id = @tenant_id
  AND m.division_id = @division_id
  AND m.id = v.id
  AND m.archived_at IS NULL
  AND (m.position, m.text) IS DISTINCT FROM (v.position, v.text);

-- name: InsertMissions :many
INSERT INTO division_missions (tenant_id, division_id, position, text)
SELECT @tenant_id::uuid, @division_id::uuid, p.position, x.text
FROM unnest(@positions::integer[]) WITH ORDINALITY AS p(position, n)
JOIN unnest(@texts::text[]) WITH ORDINALITY AS x(text, n) ON x.n = p.n
RETURNING id;

-- name: DivisionMissionSummary :many
WITH kr AS (
    SELECT k.objective_id, k.weight::float8 AS weight,
           r.ach, r.mon,
           CASE WHEN r.mon THEN NULL
                WHEN r.ach > @achievement_cap::float8 THEN @achievement_cap::float8 ELSE r.ach END AS cach
    FROM kpis k
    JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
        AND o.deleted_at IS NULL AND o.year = @year::smallint AND o.division_id = @division_id
    LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
          AND k.actual_source <> 'checkins'
    ) c ON true
    LEFT JOIN LATERAL (
        SELECT sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
               (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest
        FROM kpi_checkins ci
        WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
    ) ck ON true
    CROSS JOIN LATERAL (
        SELECT progress_kpi_monitoring(k.tracking_only, k.target::float8) AS mon,
               progress_kpi_achievement(k.baseline::float8, k.target::float8,
                   progress_kpi_value(k.actual_source, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
    ) r
    WHERE k.tenant_id = @tenant_id
      AND k.deleted_at IS NULL
),
ob AS (
    SELECT o.id, o.mission_id, w.ach, w.kpis, w.scored, w.measured,
           progress_year_risk(w.ach, @year::smallint, @today::date) AS risk
    FROM objectives o
    LEFT JOIN (
        SELECT kr.objective_id,
               sum(kr.weight * kr.cach) / sum(kr.weight) FILTER (WHERE kr.cach IS NOT NULL) AS ach,
               count(*) AS kpis, count(*) FILTER (WHERE NOT kr.mon) AS scored, count(kr.cach) AS measured
        FROM kr
        GROUP BY kr.objective_id
    ) w ON w.objective_id = o.id
    WHERE o.tenant_id = @tenant_id
      AND o.division_id = @division_id
      AND o.year = @year::smallint
      AND o.deleted_at IS NULL
),
agg AS (
    SELECT ob.mission_id,
           count(*) AS objective_count,
           avg(ob.ach) AS achievement,
           count(*) FILTER (WHERE ob.risk = 'on_track') AS on_track,
           count(*) FILTER (WHERE ob.risk = 'at_risk') AS at_risk,
           count(*) FILTER (WHERE ob.risk = 'late') AS late,
           count(*) FILTER (WHERE ob.risk = 'not_measured') AS not_measured,
           sum(ob.kpis) AS kpis, sum(ob.scored) AS scored, sum(ob.measured) AS measured
    FROM ob
    GROUP BY ob.mission_id
)
SELECT m.id, m.position, m.text, m.archived_at,
       coalesce(agg.objective_count, 0)::integer AS objective_count,
       agg.achievement,
       coalesce(agg.on_track, 0)::integer AS on_track,
       coalesce(agg.at_risk, 0)::integer AS at_risk,
       coalesce(agg.late, 0)::integer AS late,
       coalesce(agg.not_measured, 0)::integer AS not_measured,
       coalesce(agg.kpis, 0)::integer AS kpi_count,
       coalesce(agg.scored, 0)::integer AS scored_kpi_count,
       coalesce(agg.measured, 0)::integer AS measured_kpi_count
FROM division_missions m
LEFT JOIN agg ON agg.mission_id = m.id
WHERE m.tenant_id = @tenant_id
  AND m.division_id = @division_id
  AND NOT (m.archived_at IS NOT NULL AND agg.mission_id IS NULL)
ORDER BY (m.archived_at IS NOT NULL), m.position, m.archived_at, m.id
LIMIT @row_limit;
