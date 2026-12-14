-- Reverts 000026. Apply only with a binary that predates 000026 (its queries call the function).
DROP FUNCTION progress_year_risk(double precision, integer, date);
