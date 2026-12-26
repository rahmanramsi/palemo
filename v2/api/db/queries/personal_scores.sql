-- name: YearKpiResults :many
SELECT k.id, k.name, k.unit, k.division_id, d.name AS division_name, k.objective_id, o.name AS objective_name,
       k.weight, k.frequency, k.aggregation, k.actual_source, k.created_at,
       (k.baseline IS NOT NULL)::boolean AS has_baseline, coalesce(k.baseline, 0)::float8 AS baseline,
       (k.target IS NOT NULL)::boolean AS has_target, coalesce(k.target, 0)::float8 AS target,
       r.mon::boolean AS monitoring,
       (r.act IS NOT NULL)::boolean AS has_actual, coalesce(r.act, 0)::float8 AS actual,
       (r.ach IS NOT NULL)::boolean AS measured, coalesce(r.ach, 0)::float8 AS achievement,
       coalesce(ck.starts, '{}')::date[] AS checkin_starts,
       coalesce(ck.vals, '{}')::float8[] AS checkin_values,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp
             WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id
             ORDER BY kp.user_id)::uuid[] AS pic_ids
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
    AND o.deleted_at IS NULL AND o.year = @year::smallint
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL
LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)) AS done, count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)) AS total
    FROM tasks t
    WHERE t.tenant_id = k.tenant_id AND t.kpi_id = k.id AND t.deleted_at IS NULL
      AND k.actual_source <> 'checkins'
) c ON true
LEFT JOIN LATERAL (
    SELECT sum(ci.value)::float8 AS total, avg(ci.value)::float8 AS mean,
           (array_agg(ci.value::float8 ORDER BY ci.period_start DESC))[1] AS latest,
           array_agg(ci.period_start ORDER BY ci.period_start) AS starts,
           array_agg(ci.value::float8 ORDER BY ci.period_start) AS vals
    FROM kpi_checkins ci
    WHERE ci.tenant_id = k.tenant_id AND ci.kpi_id = k.id AND k.actual_source = 'checkins'
) ck ON true
CROSS JOIN LATERAL (
    SELECT progress_kpi_monitoring(k.tracking_only, k.target::float8) AS mon, v.act,
           progress_kpi_achievement(k.baseline::float8, k.target::float8, v.act) AS ach
    FROM (SELECT progress_kpi_value(k.actual_source, c.done, c.total,
                     progress_kpi_checkin_actual(k.aggregation, ck.total, ck.mean, ck.latest)) AS act
          OFFSET 0) v
    OFFSET 0
) r
WHERE k.tenant_id = @tenant_id
  AND k.deleted_at IS NULL
  AND k.division_id = coalesce(sqlc.narg(division_id)::uuid, k.division_id)
  AND NOT (sqlc.narg(user_ids)::uuid[] IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM kpi_pics kf
                           WHERE kf.tenant_id = k.tenant_id AND kf.kpi_id = k.id
                             AND kf.user_id = ANY(sqlc.narg(user_ids)::uuid[])))
ORDER BY d.name, o.name, o.id, k.position, k.id
LIMIT @row_limit;

-- name: YearProjectResults :many
SELECT p.id, p.name, p.division_id, d.name AS division_name,
       coalesce(p.passed_finish_date, p.finish_date)::date AS due_date,
       timezone(@tz::text, p.completed_at)::date AS completed_on,
       (r.outcome = 'on_time')::boolean AS on_time,
       w.ids::uuid[] AS worker_ids
FROM projects p
JOIN divisions d ON d.tenant_id = p.tenant_id AND d.id = p.division_id AND d.deleted_at IS NULL
CROSS JOIN LATERAL (
    SELECT progress_project_outcome(p.status, p.finish_date, p.passed_finish_date,
                                    timezone(@tz::text, p.completed_at)::date, @year::integer, @today::date) AS outcome
) r
CROSS JOIN LATERAL (
    SELECT ARRAY(SELECT DISTINCT ta.user_id
                 FROM tasks t
                 JOIN task_assignees ta ON ta.tenant_id = t.tenant_id AND ta.task_id = t.id
                 WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL
                   AND task_counts_total(t.status, t.parent_task_id)
                   AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)
                 ORDER BY ta.user_id)::uuid[] AS ids
    OFFSET 0
) w
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND coalesce(p.passed_finish_date, p.finish_date)
      BETWEEN make_date(@year::integer, 1, 1) AND make_date(@year::integer, 12, 31)
  AND r.outcome IS NOT NULL
  AND p.division_id = coalesce(sqlc.narg(division_id)::uuid, p.division_id)
  AND NOT (sqlc.narg(user_ids)::uuid[] IS NOT NULL AND NOT w.ids && sqlc.narg(user_ids)::uuid[])
ORDER BY due_date, p.name, p.id
LIMIT @row_limit;

-- name: YearObjectives :many
SELECT o.id, o.name
FROM objectives o
WHERE o.tenant_id = @tenant_id AND o.division_id = @division_id AND o.year = @year::smallint AND o.deleted_at IS NULL
ORDER BY o.name, o.id
LIMIT @row_limit;

-- name: CountYearKpisWithoutPic :one
SELECT count(*)::integer
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
    AND o.deleted_at IS NULL AND o.year = @year::smallint
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.deleted_at IS NULL
  AND NOT progress_kpi_monitoring(k.tracking_only, k.target::float8)
  AND NOT EXISTS (SELECT 1 FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id);

-- name: ListPersonalScorePeople :many
SELECT u.id, u.display_name, (u.deactivated_at IS NOT NULL)::boolean AS deactivated
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.id IN (
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id
      UNION
      SELECT kp.user_id
      FROM kpis k
      JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
          AND o.deleted_at IS NULL AND o.year = @year::smallint
      JOIN kpi_pics kp ON kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id
      WHERE k.tenant_id = @tenant_id AND k.division_id = @division_id AND k.deleted_at IS NULL
        AND @include_former::boolean
      UNION
      SELECT s.user_id
      FROM personal_scores s
      JOIN personal_score_kpis sk ON sk.tenant_id = s.tenant_id AND sk.score_id = s.id
      WHERE s.tenant_id = @tenant_id AND s.year = @year::smallint AND s.unlocked_at IS NULL
        AND sk.division_id = @division_id AND @include_former::boolean)
ORDER BY u.display_name, u.id
LIMIT @row_limit;

-- name: GetPersonalScorePerson :one
SELECT u.id, u.display_name,
       ARRAY(SELECT dm.division_id FROM division_members dm
             JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL
             WHERE dm.tenant_id = u.tenant_id AND dm.user_id = u.id
             ORDER BY d.name, d.id)::uuid[] AS division_ids
FROM users u
WHERE u.tenant_id = @tenant_id AND u.id = @user_id;

-- name: ListLockedPersonalScores :many
SELECT s.id, s.user_id, s.kpi_average, s.project_points, s.calculated_score, s.final_score, s.adjustment_reason,
       s.missing_periods, s.set_by, u.display_name AS set_by_name, s.set_at
FROM personal_scores s
JOIN users u ON u.tenant_id = s.tenant_id AND u.id = s.set_by
WHERE s.tenant_id = @tenant_id AND s.year = @year::smallint AND s.user_id = ANY(@user_ids::uuid[])
  AND s.unlocked_at IS NULL;

-- name: ListPersonalScoreKpis :many
SELECT kpi_id, division_id, division_name, objective_name, name, achievement, counted, missing_periods
FROM personal_score_kpis
WHERE tenant_id = @tenant_id AND score_id = @score_id
ORDER BY division_name, objective_name, name, kpi_id;

-- name: ListPersonalScoreProjects :many
SELECT project_id, division_id, division_name, name, due_date, completed_on, on_time
FROM personal_score_projects
WHERE tenant_id = @tenant_id AND score_id = @score_id
ORDER BY due_date, name, project_id;

-- name: InsertPersonalScore :one
INSERT INTO personal_scores (tenant_id, user_id, year, kpi_average, project_points, calculated_score, final_score,
                             adjustment_reason, missing_periods, set_by, set_at)
VALUES (@tenant_id, @user_id, @year, @kpi_average, @project_points, @calculated_score, @final_score,
        @adjustment_reason, @missing_periods, @set_by, @set_at)
ON CONFLICT (tenant_id, user_id, year) WHERE unlocked_at IS NULL DO NOTHING
RETURNING id;

-- name: InsertPersonalScoreKpis :execrows
INSERT INTO personal_score_kpis (tenant_id, score_id, kpi_id, division_id, division_name, objective_name, name, unit,
                                 baseline, target, actual, achievement, counted, missing_periods)
SELECT k.tenant_id, @score_id::uuid, k.id, k.division_id, x.division_name, x.objective_name, x.name, k.unit,
       k.baseline, k.target, CASE WHEN x.measured THEN x.actual END, CASE WHEN x.measured THEN x.achievement END,
       x.counted, x.missing_periods
FROM ROWS FROM (unnest(@kpi_ids::uuid[]), unnest(@division_names::text[]), unnest(@objective_names::text[]),
                unnest(@names::text[]), unnest(@measured::boolean[]), unnest(@actuals::float8[]),
                unnest(@achievements::float8[]), unnest(@counted::float8[]), unnest(@missing_periods::integer[]))
     AS x(kpi_id, division_name, objective_name, name, measured, actual, achievement, counted, missing_periods)
JOIN kpis k ON k.id = x.kpi_id
WHERE k.tenant_id = @tenant_id;

-- name: InsertPersonalScoreProjects :execrows
INSERT INTO personal_score_projects (tenant_id, score_id, project_id, division_id, division_name, name, due_date,
                                     completed_on, on_time)
SELECT p.tenant_id, @score_id::uuid, p.id, p.division_id, x.division_name, x.name, x.due_date, x.completed_on, x.on_time
FROM ROWS FROM (unnest(@project_ids::uuid[]), unnest(@division_names::text[]), unnest(@names::text[]),
                unnest(@due_dates::date[]), unnest(@completed_on::date[]), unnest(@on_time::boolean[]))
     AS x(project_id, division_name, name, due_date, completed_on, on_time)
JOIN projects p ON p.id = x.project_id
WHERE p.tenant_id = @tenant_id;

-- name: UnlockPersonalScore :execrows
UPDATE personal_scores
SET unlocked_by = @unlocked_by, unlocked_at = @unlocked_at, unlock_reason = @unlock_reason
WHERE tenant_id = @tenant_id AND id = @id AND unlocked_at IS NULL;

-- name: ListPersonalScoreChecks :many
SELECT c.division_id, d.name AS division_name, c.note, c.checked_by, u.display_name AS checked_by_name, c.checked_at
FROM personal_score_checks c
JOIN divisions d ON d.tenant_id = c.tenant_id AND d.id = c.division_id
JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.checked_by
WHERE c.tenant_id = @tenant_id AND c.user_id = @user_id AND c.year = @year::smallint
ORDER BY d.name, d.id;

-- name: UpsertPersonalScoreCheck :one
INSERT INTO personal_score_checks (tenant_id, user_id, year, division_id, note, checked_by, checked_at)
VALUES (@tenant_id, @user_id, @year, @division_id, @note, @checked_by, @checked_at)
ON CONFLICT (tenant_id, user_id, year, division_id)
    DO UPDATE SET note = EXCLUDED.note, checked_by = EXCLUDED.checked_by, checked_at = EXCLUDED.checked_at
RETURNING id;
