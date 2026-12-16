SET LOCAL lock_timeout = '5s';

ALTER TABLE tasks ADD COLUMN revision_requested_at timestamptz;

ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;
ALTER TABLE notifications DISABLE TRIGGER notifications_signal_update;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE tasks t
        SET status = 'in_progress',
            version = t.version + 1,
            revision_requested_at = coalesce((
                SELECT max(r.decided_at)
                FROM reviews r
                WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.status = 'revision_requested'
            ), now())
        WHERE t.tenant_id = v_tenant AND t.status = 'revision';
        UPDATE notifications
        SET task_status = 'in_progress'
        WHERE tenant_id = v_tenant AND task_status = 'revision';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications ENABLE TRIGGER notifications_signal_update;
ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;

ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'done', 'rejected'));

ALTER TABLE notifications DROP CONSTRAINT notifications_task_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_task_status_check
    CHECK (task_status IN ('todo', 'in_progress', 'review', 'done', 'rejected'));
