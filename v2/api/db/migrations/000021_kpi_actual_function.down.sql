-- Reverts 000021: restores the 000008 definition of progress_kpi_achievement (not clamped)
-- and drops progress_kpi_actual.

CREATE OR REPLACE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target = baseline THEN NULL
                ELSE (actual - baseline) / (target - baseline) * 100 END
$$;

DROP FUNCTION progress_kpi_actual(text, double precision, bigint, bigint);
