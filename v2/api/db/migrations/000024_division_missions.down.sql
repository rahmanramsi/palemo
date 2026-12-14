-- Reverse of 000024: rewrite the frozen divisions.mission as the active list joined "N. text"
-- per line (archived missions are lost), then drop objectives.mission_id and division_missions.
-- Same NO FORCE window as the up migration for the cross-tenant backfill.
ALTER TABLE divisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE division_missions NO FORCE ROW LEVEL SECURITY;

UPDATE divisions d
SET mission = left(m.txt, 10000)
FROM (
    SELECT tenant_id, division_id,
           string_agg(row_number || '. ' || text, E'\n' ORDER BY row_number) AS txt
    FROM (
        SELECT tenant_id, division_id, text,
               row_number() OVER (PARTITION BY tenant_id, division_id ORDER BY position, id)
        FROM division_missions
        WHERE archived_at IS NULL
    ) a
    GROUP BY tenant_id, division_id
) m
WHERE m.tenant_id = d.tenant_id AND m.division_id = d.id;

ALTER TABLE divisions FORCE ROW LEVEL SECURITY;

DROP INDEX IF EXISTS objectives_mission_idx;
ALTER TABLE objectives DROP CONSTRAINT IF EXISTS objectives_mission_fk;
ALTER TABLE objectives DROP COLUMN IF EXISTS mission_id;
DROP TABLE IF EXISTS division_missions;
