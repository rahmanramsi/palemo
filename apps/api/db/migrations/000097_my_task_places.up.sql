SET LOCAL lock_timeout = '5s';

CREATE TABLE my_task_places (
    tenant_id         uuid             NOT NULL REFERENCES tenants (id),
    user_id           uuid             NOT NULL,
    task_id           uuid             NOT NULL,
    task_group        text             NOT NULL CHECK (task_group IN ('new', 'today', 'next_week', 'later')),
    position          double precision CHECK (position BETWEEN -1e15 AND 1e15),
    previous_group    text             CHECK (previous_group IN ('new', 'today', 'next_week', 'later')),
    previous_position double precision CHECK (previous_position BETWEEN -1e15 AND 1e15),
    version           integer          NOT NULL DEFAULT 1 CHECK (version >= 1),
    updated_at        timestamptz      NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, task_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX my_task_places_task_idx ON my_task_places (tenant_id, task_id);

ALTER TABLE my_task_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE my_task_places FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON my_task_places
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON my_task_places TO palemo_app;

CREATE FUNCTION task_assignees_end_my_place() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    DELETE FROM my_task_places mp
    WHERE mp.tenant_id = OLD.tenant_id AND mp.user_id = OLD.user_id AND mp.task_id = OLD.task_id
      AND NOT EXISTS (SELECT 1 FROM task_assignees ta
                      WHERE ta.tenant_id = OLD.tenant_id AND ta.task_id = OLD.task_id AND ta.user_id = OLD.user_id);
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION task_assignees_end_my_place() FROM PUBLIC;

CREATE CONSTRAINT TRIGGER task_assignees_end_my_place AFTER DELETE ON task_assignees
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION task_assignees_end_my_place();
