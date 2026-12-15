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

CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target = baseline THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision, (actual - baseline) / (target - baseline) * 100)) END
$$;
