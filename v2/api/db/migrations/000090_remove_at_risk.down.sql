CREATE FUNCTION progress_year_elapsed(year integer, today date)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today < make_date(year, 1, 1) THEN 0::double precision
                WHEN today > make_date(year, 12, 31) THEN 100::double precision
                ELSE (today - make_date(year, 1, 1) + 1)::double precision
                     / (make_date(year, 12, 31) - make_date(year, 1, 1) + 1)::double precision * 100 END
$$;

CREATE FUNCTION progress_span_elapsed(start_date date, finish_date date, today date)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today <= start_date THEN 0::double precision
                WHEN today >= finish_date THEN 100::double precision
                ELSE (today - start_date)::double precision / (finish_date - start_date)::double precision * 100 END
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

CREATE FUNCTION progress_risk(progress double precision, elapsed double precision, past_end boolean)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN past_end AND coalesce(progress, 0) < 100 THEN 'late'
                WHEN coalesce(progress, 0) < elapsed - 10 THEN 'at_risk'
                ELSE 'on_track' END
$$;

CREATE OR REPLACE FUNCTION progress_year_risk(achievement double precision, year integer, today date)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today > make_date(year, 12, 31) AND coalesce(achievement, 0) < 100 THEN 'late'
                WHEN achievement IS NULL THEN 'not_measured'
                ELSE progress_risk(achievement, progress_year_elapsed(year, today),
                                   today > make_date(year, 12, 31)) END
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

DROP FUNCTION progress_kpi_risk(double precision, integer, date, boolean);
DROP FUNCTION progress_risk(double precision, boolean);

REVOKE ALL ON FUNCTION progress_year_elapsed(integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_span_elapsed(date, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_risk(double precision, double precision, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_expected_percent(text, text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_year_elapsed(integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_span_elapsed(date, date, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_risk(double precision, double precision, boolean) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_expected_percent(text, text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text) TO palemo_app;
