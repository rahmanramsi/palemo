DROP TRIGGER divisions_set_updated_at ON divisions;
CREATE TRIGGER divisions_set_updated_at BEFORE UPDATE ON divisions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tasks DROP CONSTRAINT tasks_tenant_division_number_key;
ALTER TABLE tasks DROP COLUMN number;
ALTER TABLE divisions DROP CONSTRAINT divisions_tenant_task_prefix_key;
ALTER TABLE divisions DROP COLUMN task_counter;
ALTER TABLE divisions DROP COLUMN task_prefix;

DROP FUNCTION task_prefix_base(text);
