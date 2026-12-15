CREATE FUNCTION progress_year_risk(achievement double precision, year integer, today date)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today > make_date(year, 12, 31) AND coalesce(achievement, 0) < 100 THEN 'late'
                WHEN achievement IS NULL THEN 'not_measured'
                ELSE progress_risk(achievement, progress_year_elapsed(year, today),
                                   today > make_date(year, 12, 31)) END
$$;

REVOKE ALL ON FUNCTION progress_year_risk(double precision, integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_year_risk(double precision, integer, date) TO palemo_app;
