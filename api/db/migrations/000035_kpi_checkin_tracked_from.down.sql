SET LOCAL lock_timeout = '5s';

DROP FUNCTION kpi_checkin_needs_from(text, text, integer, date, date, boolean, bigint);
DROP FUNCTION kpi_checkin_overdue_from(text, text, integer, date, date, bigint);
DROP FUNCTION kpi_checkin_due_from(text, text, integer, date, date, boolean);
DROP FUNCTION kpi_periods_overdue_from(text, integer, date, date);
DROP FUNCTION kpi_checkin_due_period_from(text, integer, date, date);
DROP FUNCTION kpi_periods_before_tracked_from(text, integer, date);
DROP FUNCTION kpi_checkin_tracked_from(text, integer, date);
