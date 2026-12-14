-- 000031 down: drop check-ins and the period functions, restore progress_kpi_achievement
-- (000021), and the kpis columns/constraints. Destroys all check-ins. KPIs that use the new
-- states block the rollback on purpose (NOT NULL / CHECK fail): convert 'checkins' KPIs and set
-- target/baseline first.
SET LOCAL lock_timeout = '5s';

-- (5)
DROP FUNCTION kpi_checkin_needs(text, text, integer, date, boolean, bigint);
DROP FUNCTION kpi_checkin_overdue(text, text, integer, date, bigint);
DROP FUNCTION kpi_checkin_due(text, text, integer, date, boolean);
DROP FUNCTION kpi_overdue_before(text, integer, date);
DROP FUNCTION progress_kpi_risk(double precision, integer, date, boolean, text, text, text);
DROP FUNCTION progress_kpi_value(text, double precision, bigint, bigint, double precision);
DROP FUNCTION progress_kpi_checkin_actual(text, double precision, double precision, double precision);
DROP FUNCTION progress_kpi_monitoring(boolean, double precision);

DROP TABLE kpi_checkins;

DROP FUNCTION progress_kpi_expected_percent(text, text, integer, date);
DROP FUNCTION kpi_periods_overdue(text, integer, date);
DROP FUNCTION kpi_checkin_due_period(text, integer, date);
DROP FUNCTION kpi_periods_completed(text, integer, date);
DROP FUNCTION kpi_period_end(text, date);
DROP FUNCTION kpi_period_start(text, date);
DROP FUNCTION kpi_period_months(text);

CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target = baseline THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision, (actual - baseline) / (target - baseline) * 100)) END
$$;

ALTER TABLE kpis DROP CONSTRAINT kpis_actual_source_check;
ALTER TABLE kpis ADD CONSTRAINT kpis_actual_source_check
    CHECK (actual_source IN ('manual', 'tasks_done', 'tasks_done_percent'));

ALTER TABLE kpis
    ALTER COLUMN baseline SET NOT NULL,
    ALTER COLUMN target SET NOT NULL,
    DROP COLUMN tracking_only,
    DROP COLUMN definition,
    DROP COLUMN aggregation,
    DROP COLUMN frequency;
