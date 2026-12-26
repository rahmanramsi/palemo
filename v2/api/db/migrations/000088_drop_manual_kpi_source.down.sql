SET LOCAL lock_timeout = '5s';

DROP FUNCTION progress_kpi_value(text, bigint, bigint, double precision);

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

CREATE FUNCTION progress_kpi_value(source text, stored double precision, done bigint, total bigint,
                                   checkin_actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN source = 'checkins' THEN checkin_actual
                ELSE progress_kpi_actual(source, stored, done, total) END
$$;

REVOKE ALL ON FUNCTION progress_kpi_actual(text, double precision, bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_kpi_actual(text, double precision, bigint, bigint) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision) TO palemo_app;

ALTER TABLE kpis ADD COLUMN actual numeric(18,4);
ALTER TABLE kpis DROP CONSTRAINT kpis_actual_source_check;
ALTER TABLE kpis ALTER COLUMN actual_source SET DEFAULT 'manual';
ALTER TABLE kpis ADD CONSTRAINT kpis_actual_source_check
    CHECK (actual_source IN ('manual', 'tasks_done', 'tasks_done_percent', 'checkins'));
ALTER TABLE kpis ADD CONSTRAINT kpis_check1 CHECK (actual_source = 'manual' OR actual IS NULL);
