SET LOCAL lock_timeout = '5s';

ALTER TABLE kpis
    ADD COLUMN frequency text NOT NULL DEFAULT 'monthly'
        CONSTRAINT kpis_frequency_check CHECK (frequency IN ('monthly', 'quarterly', 'yearly')),
    ADD COLUMN aggregation text NOT NULL DEFAULT 'sum'
        CONSTRAINT kpis_aggregation_check CHECK (aggregation IN ('sum', 'average', 'latest')),
    ADD COLUMN definition text
        CONSTRAINT kpis_definition_check CHECK (definition IS NULL OR char_length(definition) <= 1000),
    ADD COLUMN tracking_only boolean NOT NULL DEFAULT false,
    ALTER COLUMN target DROP NOT NULL,
    ALTER COLUMN baseline DROP NOT NULL;

ALTER TABLE kpis DROP CONSTRAINT kpis_actual_source_check;
ALTER TABLE kpis ADD CONSTRAINT kpis_actual_source_check
    CHECK (actual_source IN ('manual', 'tasks_done', 'tasks_done_percent', 'checkins'));

ALTER TABLE kpis NO FORCE ROW LEVEL SECURITY;
UPDATE kpis SET aggregation = 'average' WHERE lower(btrim(unit)) IN ('%', 'persen', 'percent', 'pct');
ALTER TABLE kpis FORCE ROW LEVEL SECURITY;

CREATE TABLE kpi_checkins (
    id           uuid          NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id    uuid          NOT NULL REFERENCES tenants (id),
    kpi_id       uuid          NOT NULL,
    period_start date          NOT NULL
        CONSTRAINT kpi_checkins_period_start_check CHECK (extract(day FROM period_start) = 1),
    value        numeric(18,4) NOT NULL
        CONSTRAINT kpi_checkins_value_check CHECK (value BETWEEN -1000000000000 AND 1000000000000),
    note         text
        CONSTRAINT kpi_checkins_note_check CHECK (note IS NULL OR char_length(note) <= 1000),
    created_by   uuid          NOT NULL,
    updated_by   uuid          NOT NULL,
    created_at   timestamptz   NOT NULL DEFAULT now(),
    updated_at   timestamptz   NOT NULL DEFAULT now(),
    version      integer       NOT NULL DEFAULT 1 CONSTRAINT kpi_checkins_version_check CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CONSTRAINT kpi_checkins_period_key UNIQUE (tenant_id, kpi_id, period_start),
    FOREIGN KEY (tenant_id, kpi_id)     REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, updated_by) REFERENCES users (tenant_id, id)
);

CREATE TRIGGER kpi_checkins_set_updated_at BEFORE UPDATE ON kpi_checkins
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE kpi_checkins ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_checkins FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpi_checkins
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON kpi_checkins TO palemo_app;

CREATE FUNCTION kpi_period_months(frequency text)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'yearly' THEN 12 END
$$;

CREATE FUNCTION kpi_period_start(frequency text, d date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT make_date(extract(year FROM d)::integer,
                     ((extract(month FROM d)::integer - 1) / kpi_period_months(frequency))
                         * kpi_period_months(frequency) + 1,
                     1)
$$;

CREATE FUNCTION kpi_period_end(frequency text, period_start date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT (period_start + make_interval(months => kpi_period_months(frequency)) - interval '1 day')::date
$$;

CREATE FUNCTION kpi_periods_completed(frequency text, year integer, today date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL THEN 0
                WHEN extract(year FROM today)::integer < year THEN 0
                WHEN extract(year FROM today)::integer > year THEN 12 / kpi_period_months(frequency)
                ELSE (extract(month FROM today)::integer - 1) / kpi_period_months(frequency) END
$$;

CREATE FUNCTION kpi_checkin_due_period(frequency text, year integer, today date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_period_end(frequency, kpi_period_start(frequency, today)) - today < 7
                THEN CASE WHEN extract(year FROM today)::integer = year
                          THEN kpi_period_start(frequency, today) END
                WHEN today - kpi_period_start(frequency, today) < 6
                 AND extract(year FROM kpi_period_start(frequency, today) - 1)::integer = year
                THEN kpi_period_start(frequency, kpi_period_start(frequency, today) - 1) END
$$;

CREATE FUNCTION kpi_periods_overdue(frequency text, year integer, today date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL
                  OR today > make_date(year, 12, 31) + 31 THEN 0
                ELSE kpi_periods_completed(frequency, year, today - 6) END
$$;

CREATE FUNCTION progress_kpi_expected_percent(aggregation text, frequency text, year integer, today date)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN aggregation <> 'sum' THEN 100::double precision
                WHEN kpi_period_months(frequency) IS NULL THEN 0::double precision
                ELSE kpi_periods_completed(frequency, year, today)::double precision
                     / (12 / kpi_period_months(frequency))::double precision * 100 END
$$;

REVOKE ALL ON FUNCTION kpi_period_months(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_period_start(text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_period_end(text, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_periods_completed(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_due_period(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_periods_overdue(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_expected_percent(text, text, integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kpi_period_months(text) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_period_start(text, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_period_end(text, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_periods_completed(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_due_period(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_periods_overdue(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_expected_percent(text, text, integer, date) TO palemo_app;

CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target IS NULL OR target = coalesce(baseline, 0) THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision,
                                    (actual - coalesce(baseline, 0)) / (target - coalesce(baseline, 0)) * 100)) END
$$;

CREATE FUNCTION progress_kpi_monitoring(tracking_only boolean, target double precision)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT coalesce(tracking_only, false) OR target IS NULL
$$;

CREATE FUNCTION progress_kpi_checkin_actual(aggregation text, total double precision,
                                            mean double precision, latest double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE aggregation WHEN 'sum' THEN total WHEN 'average' THEN mean WHEN 'latest' THEN latest END
$$;

CREATE FUNCTION progress_kpi_value(source text, stored double precision, done bigint, total bigint,
                                   checkin_actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN source = 'checkins' THEN checkin_actual
                ELSE progress_kpi_actual(source, stored, done, total) END
$$;

CREATE FUNCTION progress_kpi_risk(achievement double precision, year integer, today date, monitoring boolean,
                                  source text, aggregation text, frequency text)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN monitoring THEN 'not_measured'
                WHEN source <> 'checkins' THEN progress_year_risk(achievement, year, today)
                WHEN today > make_date(year, 12, 31) AND coalesce(achievement, 0) < 100 THEN 'late'
                WHEN achievement IS NULL THEN 'not_measured'
                ELSE progress_risk(achievement, progress_kpi_expected_percent(aggregation, frequency, year, today),
                                   today > make_date(year, 12, 31)) END
$$;

CREATE FUNCTION kpi_overdue_before(frequency text, year integer, today date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT (make_date(year, 1, 1)
            + make_interval(months => kpi_periods_overdue(frequency, year, today) * kpi_period_months(frequency)))::date
$$;

CREATE FUNCTION kpi_checkin_due(source text, frequency text, year integer, today date, has_due boolean)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins' AND kpi_checkin_due_period(frequency, year, today) IS NOT NULL
           AND NOT coalesce(has_due, false)
$$;

CREATE FUNCTION kpi_checkin_overdue(source text, frequency text, year integer, today date, overdue_have bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins' AND coalesce(overdue_have, 0) < kpi_periods_overdue(frequency, year, today)
$$;

CREATE FUNCTION kpi_checkin_needs(source text, frequency text, year integer, today date,
                                  has_due boolean, overdue_have bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT kpi_checkin_due(source, frequency, year, today, has_due)
           OR kpi_checkin_overdue(source, frequency, year, today, overdue_have)
$$;

REVOKE ALL ON FUNCTION progress_kpi_monitoring(boolean, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_checkin_actual(text, double precision, double precision, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_overdue_before(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_due(text, text, integer, date, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_overdue(text, text, integer, date, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_needs(text, text, integer, date, boolean, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_kpi_monitoring(boolean, double precision) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_checkin_actual(text, double precision, double precision, double precision) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_overdue_before(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_due(text, text, integer, date, boolean) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_overdue(text, text, integer, date, bigint) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_needs(text, text, integer, date, boolean, bigint) TO palemo_app;
