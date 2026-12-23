SET LOCAL lock_timeout = '5s';

ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;
ALTER TABLE notifications DISABLE TRIGGER notifications_signal_update;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE tasks
        SET status = CASE status WHEN 'backlog' THEN 'todo' ELSE 'in_progress' END,
            version = version + 1
        WHERE tenant_id = v_tenant AND status IN ('backlog', 'blocked');
        UPDATE notifications
        SET task_status = CASE task_status WHEN 'backlog' THEN 'todo' ELSE 'in_progress' END
        WHERE tenant_id = v_tenant AND task_status IN ('backlog', 'blocked');
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications ENABLE TRIGGER notifications_signal_update;
ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;

DROP INDEX tasks_due_open_idx;
CREATE INDEX tasks_due_open_idx ON tasks (tenant_id, due_date, id)
    WHERE deleted_at IS NULL AND due_date IS NOT NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_sort, priority_rank, id)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

ALTER TABLE notifications DROP CONSTRAINT notifications_task_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_task_status_check
    CHECK (task_status IN ('todo', 'in_progress', 'review', 'done', 'rejected'));

ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'done', 'rejected'));

DROP FUNCTION task_is_open(text);
