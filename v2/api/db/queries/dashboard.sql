-- name: DashboardDivisionSummaries :many
WITH kr AS (
    SELECT k.division_id, k.objective_id, k.weight::float8 AS weight,
           r.ach, r.mon,
           CASE WHEN r.mon THEN NULL
                WHEN r.ach > @achievement_cap::float8 THEN @achievement_cap::float8 ELSE r.ach END AS cach,
           progress_kpi_risk(r.ach, o.year, @today::date, r.mon, k.actual_source, k.aggregation, k.frequency) AS risk,
           kpi_checkin_needs_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                                  ck.has_due, ck.overdue_have) AS needs,
           kpi_checkin_overdue_from(k.actual_source, k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date),
                                    ck.overdue_have) AS overdue
    FROM kpis k
    JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
        AND o.deleted_at IS NULL AND o.year = @year::smallint
    LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
          AND k.actual_source <> 'manual'
    ) c ON true
    LEFT JOIN LATERAL (
        SELECT sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
               (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest,
               bool_or(ci.period_start = kpi_checkin_due_period_from(k.frequency, o.year, @today::date, kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date))) AS has_due,
               count(*) FILTER (WHERE ci.period_start >= kpi_checkin_tracked_from(k.frequency, o.year, timezone(@tz::text, k.created_at)::date)
                                  AND ci.period_start < kpi_overdue_before(k.frequency, o.year, @today::date)) AS overdue_have
        FROM kpi_checkins ci
        WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
    ) ck ON true
    CROSS JOIN LATERAL (
        SELECT progress_kpi_monitoring(k.tracking_only, k.target::float8) AS mon,
               progress_kpi_achievement(k.baseline::float8, k.target::float8,
                   progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) r
    WHERE k.tenant_id = @tenant_id
      AND k.deleted_at IS NULL
      AND NOT (@restricted::boolean AND k.division_id <> ALL(@division_ids::uuid[]))
      AND k.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
),
ka AS (
    SELECT kr.division_id,
           count(*) FILTER (WHERE kr.risk = 'on_track') AS on_track,
           count(*) FILTER (WHERE kr.risk = 'at_risk') AS at_risk,
           count(*) FILTER (WHERE kr.risk = 'late') AS late,
           count(*) FILTER (WHERE kr.risk = 'not_measured') AS not_measured,
           count(*) FILTER (WHERE kr.mon) AS monitoring,
           count(*) FILTER (WHERE NOT kr.mon) AS scored,
           count(kr.cach) AS measured,
           count(*) FILTER (WHERE kr.needs) AS needs,
           count(*) FILTER (WHERE kr.overdue) AS overdue,
           avg(kr.cach) AS ach
    FROM kr
    GROUP BY kr.division_id
),
oa AS (
    SELECT ob.division_id,
           count(*) FILTER (WHERE r.risk = 'on_track') AS on_track,
           count(*) FILTER (WHERE r.risk = 'at_risk') AS at_risk,
           count(*) FILTER (WHERE r.risk = 'late') AS late,
           count(*) FILTER (WHERE r.risk = 'not_measured') AS not_measured,
           avg(w.ach) AS ach
    FROM objectives ob
    LEFT JOIN (
        SELECT kr.objective_id,
               sum(kr.weight * kr.cach) / sum(kr.weight) FILTER (WHERE kr.cach IS NOT NULL) AS ach
        FROM kr
        GROUP BY kr.objective_id
    ) w ON w.objective_id = ob.id
    CROSS JOIN LATERAL (
        SELECT progress_year_risk(w.ach, @year::smallint, @today::date) AS risk
    ) r
    WHERE ob.tenant_id = @tenant_id
      AND ob.deleted_at IS NULL
      AND ob.year = @year::smallint
      AND NOT (@restricted::boolean AND ob.division_id <> ALL(@division_ids::uuid[]))
      AND ob.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
    GROUP BY ob.division_id
),
pa AS (
    SELECT p.division_id,
           count(*) FILTER (WHERE r.risk = 'on_track') AS on_track,
           count(*) FILTER (WHERE r.risk = 'at_risk') AS at_risk,
           count(*) FILTER (WHERE r.risk = 'late') AS late
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL
    ) c
    CROSS JOIN LATERAL (
        SELECT progress_risk(
                   CASE WHEN c.total = 0 THEN 0::float8 ELSE c.done::float8 / c.total::float8 * 100 END,
                   progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                   @today::date > p.finish_date) AS risk
    ) r
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.status = 'active'
      AND NOT (@restricted::boolean AND p.division_id <> ALL(@division_ids::uuid[]))
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
    GROUP BY p.division_id
)
SELECT d.id, d.name,
       oa.ach AS objective_achievement,
       ka.ach AS kpi_achievement,
       coalesce(oa.on_track, 0)::integer AS obj_on_track,
       coalesce(oa.at_risk, 0)::integer AS obj_at_risk,
       coalesce(oa.late, 0)::integer AS obj_late,
       coalesce(oa.not_measured, 0)::integer AS obj_not_measured,
       coalesce(ka.on_track, 0)::integer AS kpi_on_track,
       coalesce(ka.at_risk, 0)::integer AS kpi_at_risk,
       coalesce(ka.late, 0)::integer AS kpi_late,
       coalesce(ka.not_measured, 0)::integer AS kpi_not_measured,
       coalesce(ka.monitoring, 0)::integer AS kpi_monitoring,
       coalesce(ka.scored, 0)::integer AS kpi_scored,
       coalesce(ka.measured, 0)::integer AS kpi_measured,
       coalesce(ka.needs, 0)::integer AS kpi_needs_checkin,
       coalesce(ka.overdue, 0)::integer AS kpi_checkin_overdue,
       coalesce(pa.on_track, 0)::integer AS prj_on_track,
       coalesce(pa.at_risk, 0)::integer AS prj_at_risk,
       coalesce(pa.late, 0)::integer AS prj_late,
       (count(*) OVER ())::integer AS division_total,
       (sum(coalesce(oa.on_track, 0)) OVER ())::integer AS tot_obj_on_track,
       (sum(coalesce(oa.at_risk, 0)) OVER ())::integer AS tot_obj_at_risk,
       (sum(coalesce(oa.late, 0)) OVER ())::integer AS tot_obj_late,
       (sum(coalesce(oa.not_measured, 0)) OVER ())::integer AS tot_obj_not_measured,
       (sum(coalesce(ka.on_track, 0)) OVER ())::integer AS tot_kpi_on_track,
       (sum(coalesce(ka.at_risk, 0)) OVER ())::integer AS tot_kpi_at_risk,
       (sum(coalesce(ka.late, 0)) OVER ())::integer AS tot_kpi_late,
       (sum(coalesce(ka.not_measured, 0)) OVER ())::integer AS tot_kpi_not_measured,
       (sum(coalesce(ka.monitoring, 0)) OVER ())::integer AS tot_kpi_monitoring,
       (sum(coalesce(pa.on_track, 0)) OVER ())::integer AS tot_prj_on_track,
       (sum(coalesce(pa.at_risk, 0)) OVER ())::integer AS tot_prj_at_risk,
       (sum(coalesce(pa.late, 0)) OVER ())::integer AS tot_prj_late
FROM divisions d
LEFT JOIN oa ON oa.division_id = d.id
LEFT JOIN ka ON ka.division_id = d.id
LEFT JOIN pa ON pa.division_id = d.id
WHERE d.tenant_id = @tenant_id
  AND d.deleted_at IS NULL
  AND NOT (@restricted::boolean AND d.id <> ALL(@division_ids::uuid[]))
  AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
ORDER BY d.name, d.id
LIMIT @row_limit;

-- name: DashboardTopObjectives :many
WITH kr AS (
    SELECT k.objective_id, k.weight::float8 AS weight,
           r.ach, r.mon,
           CASE WHEN r.mon THEN NULL
                WHEN r.ach > @achievement_cap::float8 THEN @achievement_cap::float8 ELSE r.ach END AS cach
    FROM kpis k
    JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
        AND o.deleted_at IS NULL AND o.year = @year::smallint
    LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
          AND k.actual_source <> 'manual'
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
                   progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
    ) r
    WHERE k.tenant_id = @tenant_id
      AND k.division_id = @division_id
      AND k.deleted_at IS NULL
),
x AS (
    SELECT ob.id, ob.name, w.ach,
           progress_year_risk(w.ach, @year::smallint, @today::date) AS risk,
           progress_year_elapsed(@year::smallint, @today::date) - coalesce(w.ach, 0) AS gap
    FROM objectives ob
    LEFT JOIN (
        SELECT kr.objective_id,
               (sum(kr.weight * kr.cach) / sum(kr.weight) FILTER (WHERE kr.cach IS NOT NULL))::float8 AS ach
        FROM kr
        GROUP BY kr.objective_id
    ) w ON w.objective_id = ob.id
    WHERE ob.tenant_id = @tenant_id
      AND ob.division_id = @division_id
      AND ob.deleted_at IS NULL
      AND ob.year = @year::smallint
)
SELECT x.id, x.name, (x.ach IS NOT NULL)::boolean AS measured, coalesce(x.ach, 0)::float8 AS achievement,
       x.risk::text AS risk
FROM x
WHERE x.risk IN ('late', 'at_risk')
ORDER BY (x.risk = 'late') DESC, x.gap DESC, x.name, x.id
LIMIT @row_limit;

-- name: DashboardTopKpis :many
WITH x AS (
    SELECT k.id, k.name, k.objective_id, o.name AS objective_name, k.pic_id, a.ach,
           progress_kpi_risk(a.ach, o.year, @today::date, a.mon, k.actual_source, k.aggregation, k.frequency) AS risk,
           CASE WHEN k.actual_source = 'checkins'
                THEN progress_kpi_expected_percent(k.aggregation, k.frequency, o.year, @today::date)
                ELSE progress_year_elapsed(@year::smallint, @today::date) END - coalesce(a.ach, 0) AS gap
    FROM kpis k
    JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
        AND o.deleted_at IS NULL AND o.year = @year::smallint
    LEFT JOIN LATERAL (
        SELECT count(*) FILTER (WHERE task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) AS total
        FROM tasks t
        WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
          AND k.actual_source <> 'manual'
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
                   progress_kpi_value(k.actual_source, k.actual::float8, c.done, c.total,
                       progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest))) AS ach
        OFFSET 0
    ) a
    WHERE k.tenant_id = @tenant_id
      AND k.division_id = @division_id
      AND k.deleted_at IS NULL
)
SELECT x.id, x.name, x.objective_id, x.objective_name,
       (x.ach IS NOT NULL)::boolean AS measured, coalesce(x.ach, 0)::float8 AS achievement, x.risk::text AS risk,
       u.id AS pic_id, u.display_name AS pic_name
FROM x
LEFT JOIN users u ON u.tenant_id = @tenant_id AND u.id = x.pic_id
WHERE x.risk IN ('late', 'at_risk')
ORDER BY (x.risk = 'late') DESC, x.gap DESC, x.name, x.id
LIMIT @row_limit;

-- name: DashboardTopProjects :many
WITH x AS (
    SELECT p.id, p.name, p.start_date, p.finish_date, c.total, c.done,
           CASE WHEN c.total = 0 THEN 0::float8 ELSE c.done::float8 / c.total::float8 * 100 END AS progress,
           progress_span_elapsed(p.start_date, p.finish_date, @today::date) AS elapsed,
           @today::date > p.finish_date AS past_end
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*) AS total, count(*) FILTER (WHERE task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL
    ) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id = @division_id
      AND p.deleted_at IS NULL
      AND p.status = 'active'
),
y AS (
    SELECT x.*, progress_risk(x.progress, x.elapsed, x.past_end) AS risk
    FROM x
)
SELECT y.id, y.name, y.start_date, y.finish_date, y.total::integer AS task_count, y.done::integer AS done_count,
       y.progress::float8 AS progress, y.risk::text AS risk
FROM y
WHERE y.risk IN ('late', 'at_risk')
ORDER BY (y.risk = 'late') DESC, (y.elapsed - y.progress) DESC, y.name, y.id
LIMIT @row_limit;

-- name: DashboardOverdueTasks :many
SELECT t.id, t.title, t.due_date, t.status, t.assignee_id, u.display_name AS assignee_name,
       (count(*) OVER ())::integer AS overdue_total
FROM tasks t
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review')
  AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
  AND t.due_date < @today::date
ORDER BY t.due_date, t.id
LIMIT @row_limit;

-- name: DashboardGetDivision :one
SELECT id, name
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: DashboardWorkload :many
WITH x AS (
    SELECT ta.user_id AS assignee_id, 1 AS done, 0 AS open, 0 AS overdue
    FROM tasks t
    JOIN task_assignees ta ON ta.tenant_id = t.tenant_id AND ta.task_id = t.id
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.completed_at >= @done_from::timestamptz
      AND t.completed_at < @done_to::timestamptz
    UNION ALL
    SELECT ta.user_id AS assignee_id,
           0,
           (t.due_date >= @week_start::date)::integer,
           (t.due_date < @today::date)::integer
    FROM tasks t
    JOIN task_assignees ta ON ta.tenant_id = t.tenant_id AND ta.task_id = t.id
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.status IN ('todo', 'in_progress', 'review')
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND t.due_date <= @week_end::date
),
agg AS (
    SELECT x.assignee_id, sum(x.done) AS done, sum(x.open) AS open, sum(x.overdue) AS overdue
    FROM x
    GROUP BY x.assignee_id
    HAVING sum(x.done) + sum(x.open) + sum(x.overdue) > 0
),
mem AS (
    SELECT tm.user_id
    FROM team_members tm
    JOIN teams te ON te.tenant_id = tm.tenant_id AND te.id = tm.team_id AND te.deleted_at IS NULL
    WHERE tm.tenant_id = @tenant_id
      AND te.division_id = @division_id
),
ppl AS (
    SELECT mem.user_id FROM mem
    UNION
    SELECT agg.assignee_id FROM agg
)
SELECT u.id, u.display_name,
       coalesce(a.done, 0)::integer AS done,
       coalesce(a.open, 0)::integer AS open,
       coalesce(a.overdue, 0)::integer AS overdue,
       (count(*) OVER ())::integer AS people_total,
       (sum(coalesce(a.done, 0)) OVER ())::integer AS total_done,
       (sum(coalesce(a.open, 0)) OVER ())::integer AS total_open,
       (sum(coalesce(a.overdue, 0)) OVER ())::integer AS total_overdue
FROM users u
JOIN ppl ON ppl.user_id = u.id
LEFT JOIN agg a ON a.assignee_id = u.id
WHERE u.tenant_id = @tenant_id
  AND NOT (u.deactivated_at IS NOT NULL AND a.assignee_id IS NULL)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: DashboardDurations :many
SELECT g.project_type, g.project_count, g.average_days, g.median_days, g.min_days, g.max_days,
       g.average_planned_days, g.on_time_count, (count(*) OVER ())::integer AS group_total
FROM (
    SELECT p.type AS project_type,
           count(*)::integer AS project_count,
           avg(d.days)::float8 AS average_days,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY d.days))::float8 AS median_days,
           min(d.days)::integer AS min_days,
           max(d.days)::integer AS max_days,
           avg(p.finish_date - p.start_date)::float8 AS average_planned_days,
           (count(*) FILTER (WHERE d.done_date <= p.finish_date))::integer AS on_time_count
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT timezone(@tz::text, p.completed_at)::date AS done_date,
               greatest(0, timezone(@tz::text, p.completed_at)::date - p.start_date) AS days
    ) d
    WHERE p.tenant_id = @tenant_id
      AND p.status = 'completed'
      AND p.deleted_at IS NULL
      AND p.completed_at >= @done_from::timestamptz
      AND p.completed_at < @done_to::timestamptz
      AND NOT (@restricted::boolean AND p.division_id <> ALL(@division_ids::uuid[]))
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.type IS NOT DISTINCT FROM coalesce(sqlc.narg(project_type)::text, p.type)
    GROUP BY p.type
) g
ORDER BY g.project_count DESC, g.project_type NULLS LAST
LIMIT @row_limit;
