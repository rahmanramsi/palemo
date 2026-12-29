SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS kpi_checkin_evidence;
DROP FUNCTION IF EXISTS kpi_checkin_evidence_release_file();
