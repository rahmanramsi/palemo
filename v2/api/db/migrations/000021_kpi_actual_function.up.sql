-- 000021 (final evaluation, AUTHZ-2/INTEG-2/KPI-1/MAINT-KPI-1, PROG-1): one SQL definition of the
-- KPI actual value, and the contract bound on KPI achievement. SQL mirror of internal/progress
-- (progress.Actual, progress.KPIAchievement); TestSQLMirrorParity checks both sides agree.
-- Pure, no table access, no SECURITY DEFINER, so the planner inlines them (no per-row call).

-- KPI actual (Q12): done tasks for tasks_done; done / total * 100 for tasks_done_percent (NULL
-- without tasks); the stored value otherwise (manual). Callers pass the task counts of the KPI
-- (any value for manual KPIs; dashboard queries skip counting them).
CREATE FUNCTION progress_kpi_actual(source text, stored double precision, done bigint, total bigint)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE source
               WHEN 'tasks_done' THEN done::double precision
               WHEN 'tasks_done_percent' THEN
                   CASE WHEN total > 0 THEN done::double precision / total::double precision * 100 END
               ELSE stored END
$$;

REVOKE ALL ON FUNCTION progress_kpi_actual(text, double precision, bigint, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_kpi_actual(text, double precision, bigint, bigint) TO palemo_app;

-- Achievement % = (actual - baseline) / (target - baseline) * 100, clamped to the contract bound
-- ±1e12 (progress.MaxAchievement) like the Go side, so a weighted objective average over KPIs
-- with extreme achievements of mixed sign classifies the same in SQL (?risk=, dashboards) and Go.
-- Not clamped to 0..100. NULL when actual is NULL (or target = baseline, forbidden by kpis CHECK).
-- CREATE OR REPLACE keeps the owner and the 000008 grants.
CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target = baseline THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision, (actual - baseline) / (target - baseline) * 100)) END
$$;
