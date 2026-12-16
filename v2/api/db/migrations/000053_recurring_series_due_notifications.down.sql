SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        DELETE FROM notifications WHERE tenant_id = v_tenant AND kind IN ('due_tomorrow', 'due_today');
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added'));

DROP INDEX IF EXISTS tasks_due_open_idx;
DROP INDEX IF EXISTS tasks_series_occurrence_uidx;

ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS tasks_recurring_series_fk,
    DROP CONSTRAINT IF EXISTS tasks_occurrence_check,
    DROP COLUMN IF EXISTS occurrence_date,
    DROP COLUMN IF EXISTS recurring_series_id;

DROP TABLE IF EXISTS recurring_series;
