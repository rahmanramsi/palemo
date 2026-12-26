CREATE FUNCTION progress_risk(progress double precision, past_end boolean)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN past_end AND coalesce(progress, 0) < 100 THEN 'late' ELSE 'on_track' END
$$;

CREATE OR REPLACE FUNCTION progress_year_risk(achievement double precision, year integer, today date)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN achievement IS NULL AND today <= make_date(year, 12, 31) THEN 'not_measured'
                ELSE progress_risk(achievement, today > make_date(year, 12, 31)) END
$$;

CREATE FUNCTION progress_kpi_risk(achievement double precision, year integer, today date, monitoring boolean)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN monitoring THEN 'not_measured' ELSE progress_year_risk(achievement, year, today) END
$$;

DROP FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text);
DROP FUNCTION progress_risk(double precision, double precision, boolean);
DROP FUNCTION progress_kpi_expected_percent(text, text, integer, date);
DROP FUNCTION progress_span_elapsed(date, date, date);
DROP FUNCTION progress_year_elapsed(integer, date);

REVOKE ALL ON FUNCTION progress_risk(double precision, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_risk(double precision, boolean) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_kpi_risk(double precision, integer, date, boolean) TO palemo_app;
