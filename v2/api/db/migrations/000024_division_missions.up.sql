-- 000024 division missions (owner decision 2026-12-12, PLAN §2b "Misi"/"Objective"): the
-- division mission becomes a numbered list (division_missions), without periods, archived and
-- never deleted, so older objectives keep pointing at the mission they supported. Every
-- objective must point at one mission of its own division (objectives.mission_id NOT NULL;
-- composite FK (tenant_id, division_id, mission_id) guarantees same tenant AND same division).
-- The free-text divisions.mission column is frozen, not dropped (expand/contract, PLAN §2c G3):
-- the new code neither reads nor writes it (the deprecated Division.mission response field is
-- composed from the active list), but a still-running pre-000024 binary keeps reading it until
-- it is restarted. Drop it in a later contract migration.
--
-- Data (dev, nothing deleted): each divisions.mission text is split per line, list markers
-- ("1." "1)" "-" "•" "*") stripped, blank lines dropped; items beyond 20 are archived (the
-- active list is capped at 20). A division that has objectives but no mission text gets one
-- mission "Mission 1". Every existing objective (soft-deleted ones too) points at position 1 of
-- its division, then mission_id becomes NOT NULL.
--
-- Cross-tenant backfill: palemo_owner is subject to FORCE RLS, so the backfill temporarily
-- switches divisions/objectives to NO FORCE (owner bypasses non-forced RLS) and restores FORCE
-- at the end. The file runs as one implicit transaction, so no other session ever sees the
-- relaxed state. Plain CREATE INDEX on objectives: v2 is not deployed (db/README.md exception).

CREATE TABLE division_missions (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    -- 1-based order in the active list (rewritten 1..n on every list change); archived rows
    -- keep their last position, which has no meaning once archived_at is set.
    position    integer     NOT NULL CHECK (position BETWEEN 1 AND 10000),
    text        text        NOT NULL CHECK (char_length(text) BETWEEN 1 AND 1000 AND text = btrim(text)),
    archived_at timestamptz,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, division_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id)
);

-- Active list per division in order (Division.missions, list replacement, mission summary).
CREATE INDEX division_missions_active_idx ON division_missions (tenant_id, division_id, position, id)
    WHERE archived_at IS NULL;

CREATE TRIGGER division_missions_set_updated_at BEFORE UPDATE ON division_missions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- backfill (see header)
-- ---------------------------------------------------------------------------
ALTER TABLE divisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE objectives NO FORCE ROW LEVEL SECURITY;

INSERT INTO division_missions (tenant_id, division_id, position, text, archived_at)
SELECT d.tenant_id, d.id, l.pos, l.txt, CASE WHEN l.pos > 20 THEN now() END
FROM divisions d
CROSS JOIN LATERAL (
    SELECT (row_number() OVER (ORDER BY x.n))::integer AS pos, x.txt
    FROM (
        SELECT s.n,
               btrim(left(regexp_replace(
                   regexp_replace(s.line, '^\s*(\d+[.)]|[-•*])\s*', ''),
                   '^\s+|\s+$', '', 'g'), 1000)) AS txt
        FROM regexp_split_to_table(d.mission, E'\r?\n') WITH ORDINALITY AS s(line, n)
    ) x
    WHERE x.txt <> ''
) l
WHERE d.mission IS NOT NULL;

INSERT INTO division_missions (tenant_id, division_id, position, text)
SELECT d.tenant_id, d.id, 1, 'Mission 1'
FROM divisions d
WHERE EXISTS (SELECT 1 FROM objectives o WHERE o.tenant_id = d.tenant_id AND o.division_id = d.id)
  AND NOT EXISTS (SELECT 1 FROM division_missions m WHERE m.tenant_id = d.tenant_id AND m.division_id = d.id);

ALTER TABLE objectives ADD COLUMN mission_id uuid;

UPDATE objectives o
SET mission_id = m.id
FROM division_missions m
WHERE m.tenant_id = o.tenant_id AND m.division_id = o.division_id AND m.position = 1;

ALTER TABLE objectives ALTER COLUMN mission_id SET NOT NULL;
ALTER TABLE objectives ADD CONSTRAINT objectives_mission_fk
    FOREIGN KEY (tenant_id, division_id, mission_id) REFERENCES division_missions (tenant_id, division_id, id);

ALTER TABLE divisions FORCE ROW LEVEL SECURITY;
ALTER TABLE objectives FORCE ROW LEVEL SECURITY;

-- GET /objectives?mission_id= and the FK's referencing side.
CREATE INDEX objectives_mission_idx ON objectives (tenant_id, mission_id, year) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
ALTER TABLE division_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE division_missions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON division_missions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

-- Archived, never deleted by the app.
GRANT SELECT, INSERT, UPDATE ON division_missions TO palemo_app;
