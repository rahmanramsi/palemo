-- Reverse of 000025: re-add divisions.mission (nullable) and refill it from the active
-- division_missions items, in order, joined by newline (archived missions are not included).
-- Same NO FORCE window as 000024 for the cross-tenant backfill (owner bypasses non-forced RLS);
-- the file runs as one transaction, so no other session sees the relaxed state.
SET LOCAL lock_timeout = '5s';

ALTER TABLE divisions ADD COLUMN IF NOT EXISTS mission text;

ALTER TABLE divisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE division_missions NO FORCE ROW LEVEL SECURITY;

UPDATE divisions d
SET mission = m.txt
FROM (
    SELECT tenant_id, division_id, string_agg(text, E'\n' ORDER BY position, id) AS txt
    FROM division_missions
    WHERE archived_at IS NULL
    GROUP BY tenant_id, division_id
) m
WHERE m.tenant_id = d.tenant_id AND m.division_id = d.id;

ALTER TABLE division_missions FORCE ROW LEVEL SECURITY;
ALTER TABLE divisions FORCE ROW LEVEL SECURITY;
