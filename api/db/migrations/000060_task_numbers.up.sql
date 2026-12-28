CREATE FUNCTION task_prefix_base(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path = pg_catalog, pg_temp
RETURN coalesce(nullif(upper(left(regexp_replace(normalize(p_name, NFD), '[^A-Za-z]', '', 'g'), 3)), ''), 'DIV');

REVOKE ALL ON FUNCTION task_prefix_base(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_prefix_base(text) TO palemo_app;

ALTER TABLE divisions ADD COLUMN task_prefix text CHECK (task_prefix ~ '^[A-Z0-9]{1,10}$');
ALTER TABLE divisions ADD COLUMN task_counter bigint NOT NULL DEFAULT 0 CHECK (task_counter BETWEEN 0 AND 9007199254740991);
ALTER TABLE tasks ADD COLUMN number bigint CHECK (number BETWEEN 1 AND 9007199254740991);

ALTER TABLE divisions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE tasks NO FORCE ROW LEVEL SECURITY;
ALTER TABLE divisions DISABLE TRIGGER divisions_set_updated_at;
ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;
ALTER TABLE tasks DISABLE TRIGGER tasks_signal_change;

UPDATE divisions d
SET task_prefix = CASE WHEN r.rn = 1 THEN r.base ELSE r.base || r.rn END
FROM (
    SELECT id, task_prefix_base(name) AS base,
           row_number() OVER (PARTITION BY tenant_id, task_prefix_base(name) ORDER BY created_at, id) AS rn
    FROM divisions
) r
WHERE r.id = d.id;

UPDATE tasks t
SET number = r.rn
FROM (
    SELECT id, row_number() OVER (PARTITION BY tenant_id, division_id ORDER BY created_at, id) AS rn
    FROM tasks
) r
WHERE r.id = t.id;

UPDATE divisions d
SET task_counter = m.max_number
FROM (
    SELECT tenant_id, division_id, max(number) AS max_number
    FROM tasks
    GROUP BY tenant_id, division_id
) m
WHERE m.tenant_id = d.tenant_id AND m.division_id = d.id;

ALTER TABLE tasks ENABLE TRIGGER tasks_signal_change;
ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;
ALTER TABLE divisions ENABLE TRIGGER divisions_set_updated_at;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
ALTER TABLE divisions FORCE ROW LEVEL SECURITY;

ALTER TABLE divisions ALTER COLUMN task_prefix SET NOT NULL;
ALTER TABLE divisions ADD CONSTRAINT divisions_tenant_task_prefix_key UNIQUE (tenant_id, task_prefix);
ALTER TABLE tasks ALTER COLUMN number SET NOT NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_tenant_division_number_key UNIQUE (tenant_id, division_id, number);

DROP TRIGGER divisions_set_updated_at ON divisions;
CREATE TRIGGER divisions_set_updated_at BEFORE UPDATE ON divisions
    FOR EACH ROW
    WHEN ((to_jsonb(OLD) - '{task_counter,updated_at}'::text[]) IS DISTINCT FROM (to_jsonb(NEW) - '{task_counter,updated_at}'::text[]))
    EXECUTE FUNCTION set_updated_at();
