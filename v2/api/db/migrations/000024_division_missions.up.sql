CREATE TABLE division_missions (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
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

CREATE INDEX division_missions_active_idx ON division_missions (tenant_id, division_id, position, id)
    WHERE archived_at IS NULL;

CREATE TRIGGER division_missions_set_updated_at BEFORE UPDATE ON division_missions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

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

CREATE INDEX objectives_mission_idx ON objectives (tenant_id, mission_id, year) WHERE deleted_at IS NULL;

ALTER TABLE division_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE division_missions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON division_missions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON division_missions TO palemo_app;
