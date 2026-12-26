SET LOCAL lock_timeout = '5s';

ALTER TABLE kpis DROP CONSTRAINT kpis_check1;
ALTER TABLE kpis DISABLE TRIGGER kpis_set_updated_at;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE kpis
        SET actual_source = 'checkins',
            aggregation = CASE WHEN aggregation = 'sum' AND NOT tracking_only AND target IS NOT NULL
                                    AND coalesce(baseline, 0) <> 0
                               THEN 'latest' ELSE aggregation END,
            version = version + 1
        WHERE tenant_id = v_tenant AND actual_source = 'manual';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE kpis ENABLE TRIGGER kpis_set_updated_at;

ALTER TABLE kpis DROP CONSTRAINT kpis_actual_source_check;
ALTER TABLE kpis ALTER COLUMN actual_source SET DEFAULT 'checkins';
ALTER TABLE kpis ADD CONSTRAINT kpis_actual_source_check
    CHECK (actual_source IN ('checkins', 'tasks_done', 'tasks_done_percent'));
ALTER TABLE kpis DROP COLUMN actual;

DROP FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision);
DROP FUNCTION progress_kpi_actual(text, double precision, bigint, bigint);

CREATE FUNCTION progress_kpi_value(source text, done bigint, total bigint, checkin_actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE source
               WHEN 'checkins' THEN checkin_actual
               WHEN 'tasks_done' THEN done::double precision
               WHEN 'tasks_done_percent' THEN
                   CASE WHEN total > 0 THEN done::double precision / total::double precision * 100 END
           END
$$;

REVOKE ALL ON FUNCTION progress_kpi_value(text, bigint, bigint, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_kpi_value(text, bigint, bigint, double precision) TO palemo_app;
