-- 000031 KPI check-ins, optional target/baseline, tracking-only KPIs (owner decision 2026-12-13,
-- package 5; coordinator adjustments R1–R10; contract plan: thread storage contract-plan5.md).
--
-- (1) kpis: frequency (monthly | quarterly | yearly), aggregation (sum | average | latest),
--     definition (≤ 1000 chars, "how it is computed"), tracking_only; target and baseline become
--     nullable (no target = a "monitoring" KPI; a NULL baseline counts as 0 in the achievement);
--     actual_source gains 'checkins' (actual derived from kpi_checkins with the aggregation).
--     Existing rows: frequency 'monthly'; aggregation per R10 ('%' unit → average, else sum).
--     The existing CHECKs stay valid with NULLs (target <> baseline and the tasks_done_percent
--     range are NULL → pass). ALTER ... DROP NOT NULL / ADD COLUMN with constant defaults are
--     metadata-only; the backfill UPDATE touches only '%' KPIs (v2 not deployed, small table).
-- (2) kpi_checkins: one value per KPI per period (UNIQUE (tenant_id, kpi_id, period_start)),
--     hard-deleted by the app (DELETE /kpis/{id}/checkins/{id}); RLS + FORCE; composite tenant FKs.
--     period_start is the first day of a period of the KPI's frequency within its objective's year
--     (validated by the app with internal/kpiperiod; the CHECK only pins day 1).
-- (3) Pure SQL mirrors of internal/kpiperiod (TestSQLMirrorParity in internal/kpiperiod):
--     kpi_period_months, kpi_period_start, kpi_period_end, kpi_periods_completed,
--     kpi_checkin_due_period, kpi_periods_overdue, progress_kpi_expected_percent.
-- (4) progress_kpi_achievement: a NULL baseline counts as 0 (target NULL → NULL as before).
--
-- (5) R1/R2/R3 risk and aggregate semantics (pure functions, mirrored in internal/progress and
--     internal/kpiperiod; TestSQLMirrorParity in internal/progress): monitoring KPIs, the KPI
--     actual including check-ins, the KPI risk with the expected line of check-in KPIs, and the
--     check-in due / overdue flags used by ?needs_checkin= and the dashboard counts.
--     Objective achievement over measured scored KPIs only (R2) is written in the aggregate
--     queries (sum(weight × capped) ÷ sum(weight) over KPIs whose capped value is not NULL, with
--     capped NULL for monitoring KPIs); objective risk keeps progress_year_risk.
SET LOCAL lock_timeout = '5s';

-- (1) -----------------------------------------------------------------------------------------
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

-- The owner is subject to FORCE ROW LEVEL SECURITY (no tenant set here): lift it for the
-- backfill only, as 000024 does, so existing "%" KPIs really become average.
ALTER TABLE kpis NO FORCE ROW LEVEL SECURITY;
UPDATE kpis SET aggregation = 'average' WHERE lower(btrim(unit)) IN ('%', 'persen', 'percent', 'pct'); -- kpiperiod.IsPercentUnit
ALTER TABLE kpis FORCE ROW LEVEL SECURITY;

-- No partial index on check-in KPIs: every query that reads them (Ringkasan divisi counts,
-- ?needs_checkin=, the due list) scans a division's / objective's KPIs through the existing
-- indexes and evaluates the check-in state per KPI; PIC lookups use kpis_pic_idx (000003).

-- (2) -----------------------------------------------------------------------------------------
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
    -- One value per KPI per period (upsert target); also the per-KPI list (ordered by period)
    -- and the per-page batch lookup (kpi_id = ANY(...)).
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

-- (3) -----------------------------------------------------------------------------------------
-- Pure, no table access, no SECURITY DEFINER (inlinable). Frequencies other than the three
-- known values give NULL / 0 (the kpis CHECK makes them impossible).

-- Months per period: monthly 1, quarterly 3, yearly 12. kpiperiod.Frequency.Months.
CREATE FUNCTION kpi_period_months(frequency text)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'yearly' THEN 12 END
$$;

-- First day of the period of `frequency` containing d. kpiperiod.PeriodOf(...).Start.
CREATE FUNCTION kpi_period_start(frequency text, d date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT make_date(extract(year FROM d)::integer,
                     ((extract(month FROM d)::integer - 1) / kpi_period_months(frequency))
                         * kpi_period_months(frequency) + 1,
                     1)
$$;

-- Last day (inclusive) of the period starting at period_start. kpiperiod.Period.End.
CREATE FUNCTION kpi_period_end(frequency text, period_start date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT (period_start + make_interval(months => kpi_period_months(frequency)) - interval '1 day')::date
$$;

-- Periods of `year` that have ended (end < today). kpiperiod.Completed.
CREATE FUNCTION kpi_periods_completed(frequency text, year integer, today date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL THEN 0
                WHEN extract(year FROM today)::integer < year THEN 0
                WHEN extract(year FROM today)::integer > year THEN 12 / kpi_period_months(frequency)
                ELSE (extract(month FROM today)::integer - 1) / kpi_period_months(frequency) END
$$;

-- Start of the period of `year` whose check-in window (end - 6 … end + 6) contains today: the
-- current period when today is within its last 7 days (end - today <= 6), else the previous
-- period when it ended at most 6 days ago (today - (current start - 1) <= 6; from end + 7 it is
-- overdue); NULL otherwise. A check-in KPI is due when this is not NULL and it has no check-in
-- with this period_start. kpiperiod.DuePeriod.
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

-- Number of leading periods of `year` with end + 7 <= today (0 after Dec 31 + 31 days).
-- A check-in KPI is overdue when fewer than this many of its check-ins have
-- period_start < make_date(year, 1, 1) + (n * months) months. kpiperiod.OverdueCount.
-- end + 7 <= today ⇔ end < today − 6, i.e. the periods completed as of today − 6; written
-- without a subquery so the planner inlines it (it is evaluated per KPI / check-in row in the
-- dashboard and ?needs_checkin= queries).
CREATE FUNCTION kpi_periods_overdue(frequency text, year integer, today date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL
                  OR today > make_date(year, 12, 31) + 31 THEN 0
                ELSE kpi_periods_completed(frequency, year, today - 6) END
$$;

-- Expected achievement percent of a check-in KPI at today (R1): sum → completed periods ÷
-- periods × 100 (stepped); average / latest → 100. kpiperiod.ExpectedPercent.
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

-- (4) -----------------------------------------------------------------------------------------
-- A NULL baseline counts as 0 (owner decision: baseline optional). target NULL → NULL
-- (monitoring KPI, no achievement). Otherwise unchanged from 000021 (±1e12 clamp).
-- CREATE OR REPLACE keeps the owner and the grants. Go mirror: progress.KPIAchievement with
-- baseline 0 for a NULL baseline.
CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target IS NULL OR target = coalesce(baseline, 0) THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision,
                                    (actual - coalesce(baseline, 0)) / (target - coalesce(baseline, 0)) * 100)) END
$$;

-- (5) -----------------------------------------------------------------------------------------
-- R3: a monitoring KPI ("Dipantau") has no target or is tracking_only. It has no risk
-- (not_measured, never late) and takes no part in weights or aggregates. progress.Monitoring.
CREATE FUNCTION progress_kpi_monitoring(tracking_only boolean, target double precision)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT coalesce(tracking_only, false) OR target IS NULL
$$;

-- R1/R10: the actual of a check-in KPI from the aggregates of its check-ins (callers pass sum,
-- avg and the value of the latest period of the KPI's check-ins; NULL without check-ins).
-- kpiperiod.Aggregate.
CREATE FUNCTION progress_kpi_checkin_actual(aggregation text, total double precision,
                                            mean double precision, latest double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE aggregation WHEN 'sum' THEN total WHEN 'average' THEN mean WHEN 'latest' THEN latest END
$$;

-- The KPI actual for every source: check-ins → checkin_actual (progress_kpi_checkin_actual);
-- otherwise progress_kpi_actual (000021). progress.ActualOf.
CREATE FUNCTION progress_kpi_value(source text, stored double precision, done bigint, total bigint,
                                   checkin_actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN source = 'checkins' THEN checkin_actual
                ELSE progress_kpi_actual(source, stored, done, total) END
$$;

-- Risk of a KPI (R1, R3): monitoring → not_measured; check-in KPIs compare the achievement with
-- progress_kpi_expected_percent (sum: stepped completed periods; average/latest: 100) instead
-- of the year-elapsed percent (late rule and tolerance unchanged); every other KPI keeps
-- progress_year_risk. progress.KPIRiskOf.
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

-- First day after the leading overdue periods (kpi_periods_overdue): a check-in KPI is overdue
-- when it has fewer than kpi_periods_overdue check-ins with period_start before this date.
CREATE FUNCTION kpi_overdue_before(frequency text, year integer, today date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT (make_date(year, 1, 1)
            + make_interval(months => kpi_periods_overdue(frequency, year, today) * kpi_period_months(frequency)))::date
$$;

-- R4: due = a check-in KPI whose current period (kpi_checkin_due_period) is in its last 7 days
-- and has no check-in (has_due: a check-in with that period_start exists). kpiperiod.Status.Due.
CREATE FUNCTION kpi_checkin_due(source text, frequency text, year integer, today date, has_due boolean)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins' AND kpi_checkin_due_period(frequency, year, today) IS NOT NULL
           AND NOT coalesce(has_due, false)
$$;

-- R5: overdue = a check-in KPI with fewer check-ins before kpi_overdue_before (overdue_have)
-- than overdue periods. kpiperiod.Status.Overdue.
CREATE FUNCTION kpi_checkin_overdue(source text, frequency text, year integer, today date, overdue_have bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins' AND coalesce(overdue_have, 0) < kpi_periods_overdue(frequency, year, today)
$$;

-- needs_checkin = due OR overdue (kpiperiod.Status.Needs; GET /kpis?needs_checkin=).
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
