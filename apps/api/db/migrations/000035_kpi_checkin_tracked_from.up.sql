SET LOCAL lock_timeout = '5s';

CREATE FUNCTION kpi_checkin_tracked_from(frequency text, year integer, created_on date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN created_on IS NULL OR created_on <= make_date(year, 1, 1) THEN make_date(year, 1, 1)
                ELSE coalesce(kpi_period_start(frequency, created_on), make_date(year, 1, 1)) END
$$;

CREATE FUNCTION kpi_periods_before_tracked_from(frequency text, year integer, tracked_from date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT least(12 / kpi_period_months(frequency),
                 greatest(0, (extract(year FROM tracked_from)::integer - year) * 12
                             + extract(month FROM tracked_from)::integer - 1) / kpi_period_months(frequency))
$$;

CREATE FUNCTION kpi_checkin_due_period_from(frequency text, year integer, today date, tracked_from date)
RETURNS date
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN kpi_checkin_due_period(frequency, year, today) >= tracked_from
                THEN kpi_checkin_due_period(frequency, year, today) END
$$;

CREATE FUNCTION kpi_periods_overdue_from(frequency text, year integer, today date, tracked_from date)
RETURNS integer
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT greatest(0, kpi_periods_overdue(frequency, year, today)
                       - kpi_periods_before_tracked_from(frequency, year, tracked_from))
$$;

CREATE FUNCTION kpi_checkin_due_from(source text, frequency text, year integer, today date, tracked_from date,
                                     has_due boolean)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins' AND kpi_checkin_due_period_from(frequency, year, today, tracked_from) IS NOT NULL
           AND NOT coalesce(has_due, false)
$$;

CREATE FUNCTION kpi_checkin_overdue_from(source text, frequency text, year integer, today date, tracked_from date,
                                         overdue_have bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT source = 'checkins'
           AND coalesce(overdue_have, 0) < kpi_periods_overdue_from(frequency, year, today, tracked_from)
$$;

CREATE FUNCTION kpi_checkin_needs_from(source text, frequency text, year integer, today date, tracked_from date,
                                       has_due boolean, overdue_have bigint)
RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT kpi_checkin_due_from(source, frequency, year, today, tracked_from, has_due)
           OR kpi_checkin_overdue_from(source, frequency, year, today, tracked_from, overdue_have)
$$;

REVOKE ALL ON FUNCTION kpi_checkin_tracked_from(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_periods_before_tracked_from(text, integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_due_period_from(text, integer, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_periods_overdue_from(text, integer, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_due_from(text, text, integer, date, date, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_overdue_from(text, text, integer, date, date, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION kpi_checkin_needs_from(text, text, integer, date, date, boolean, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION kpi_checkin_tracked_from(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_periods_before_tracked_from(text, integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_due_period_from(text, integer, date, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_periods_overdue_from(text, integer, date, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_due_from(text, text, integer, date, date, boolean) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_overdue_from(text, text, integer, date, date, bigint) TO palemo_app;
GRANT EXECUTE ON FUNCTION kpi_checkin_needs_from(text, text, integer, date, date, boolean, bigint) TO palemo_app;
