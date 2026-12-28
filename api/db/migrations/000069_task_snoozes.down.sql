SET LOCAL lock_timeout = '5s';

DROP TABLE task_snoozes;
DROP FUNCTION palemo_signal_snooze();

DROP TRIGGER notifications_signal_insert ON notifications;
CREATE TRIGGER notifications_signal_insert AFTER INSERT ON notifications
    REFERENCING NEW TABLE AS changed_notifications
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_inbox();
DROP FUNCTION palemo_signal_inbox_arrival();

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        DELETE FROM notifications WHERE tenant_id = v_tenant AND kind = 'snooze_reminder';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added', 'due_tomorrow',
                    'due_today', 'task_status_changed', 'kpi_feedback', 'team_digest'));

DROP INDEX notifications_snoozed_idx;
ALTER TABLE notifications
    DROP CONSTRAINT notifications_snooze_marker_check,
    DROP COLUMN snoozed_updates,
    DROP COLUMN snooze_returned_at,
    DROP COLUMN snoozed_until;
