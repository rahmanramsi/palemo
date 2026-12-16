SET LOCAL lock_timeout = '5s';

ALTER TABLE notifications DROP CONSTRAINT notifications_task_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_task_status_check
    CHECK (task_status IN ('todo', 'in_progress', 'review', 'revision', 'done', 'rejected'));

ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'revision', 'done', 'rejected'));

ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE tasks
        SET status = 'revision', version = version + 1
        WHERE tenant_id = v_tenant AND status = 'in_progress' AND revision_requested_at IS NOT NULL;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;

ALTER TABLE tasks DROP COLUMN revision_requested_at;
