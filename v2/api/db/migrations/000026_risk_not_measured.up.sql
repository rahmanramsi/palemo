-- 000026 (F-r8-002 / F-before-079): the one SQL definition of the risk of an objective or KPI
-- of a year, with the new value 'not_measured'. SQL mirror of progress.YearRisk; checked by
-- TestSQLMirrorParity. Every objective/KPI risk in list, dashboard and mission-summary queries
-- calls this function (projects keep progress_risk: their progress is never NULL).
--   past Dec 31 of year and achievement < 100 (NULL counts as 0) -> 'late' (unchanged)
--   otherwise achievement NULL (no KPI, or no KPI with an actual) -> 'not_measured'
--   otherwise progress_risk (on_track / at_risk with the Q3 tolerance).
-- Pure, no table access, no SECURITY DEFINER, so the planner inlines it (no per-row call).
-- Additive: a new function only; no table is touched, so no lock_timeout is needed.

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
