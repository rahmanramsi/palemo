SET LOCAL lock_timeout = '5s';

CREATE TABLE task_former_assignees (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    removed_by uuid,
    removed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, task_id, user_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, removed_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_former_assignees_user_idx ON task_former_assignees (tenant_id, user_id, task_id);

ALTER TABLE task_former_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_former_assignees FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_former_assignees
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON task_former_assignees TO palemo_app;

CREATE FUNCTION task_assignees_end_former() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    DELETE FROM task_former_assignees
    WHERE tenant_id = NEW.tenant_id AND task_id = NEW.task_id AND user_id = NEW.user_id;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION task_assignees_end_former() FROM PUBLIC;

CREATE TRIGGER task_assignees_end_former AFTER INSERT ON task_assignees
    FOR EACH ROW EXECUTE FUNCTION task_assignees_end_former();

CREATE FUNCTION task_earns_project_points(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid,
                                          p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
AS $$
    SELECT task_counts_done(p_status, p_review_required, p_tenant_id, p_task_id)
       AND NOT EXISTS (SELECT 1 FROM tasks pt
                       WHERE pt.tenant_id = p_tenant_id AND pt.id = p_parent_task_id AND pt.status = 'rejected');
$$;

REVOKE ALL ON FUNCTION task_earns_project_points(text, boolean, uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_earns_project_points(text, boolean, uuid, uuid, uuid) TO palemo_app;
