SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        DELETE FROM notifications WHERE tenant_id = v_tenant AND kind IN ('task_status_changed', 'kpi_feedback', 'team_digest');
        UPDATE task_followers SET reason = 'manual', added_by = NULL WHERE tenant_id = v_tenant AND reason = 'added';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

DROP INDEX IF EXISTS notifications_subject_idx;
CREATE INDEX IF NOT EXISTS notifications_group_idx ON notifications (tenant_id, recipient_id, task_id);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added', 'due_tomorrow',
                    'due_today'));

ALTER TABLE notifications
    DROP CONSTRAINT IF EXISTS notifications_digest_counts_check,
    DROP CONSTRAINT IF EXISTS notifications_status_kind_check,
    DROP CONSTRAINT IF EXISTS notifications_subject_check,
    DROP COLUMN IF EXISTS subject_id,
    DROP CONSTRAINT IF EXISTS notifications_division_fk,
    DROP CONSTRAINT IF EXISTS notifications_kpi_fk,
    DROP COLUMN IF EXISTS review_count,
    DROP COLUMN IF EXISTS overdue_count,
    DROP COLUMN IF EXISTS task_status,
    DROP COLUMN IF EXISTS digest_scope,
    DROP COLUMN IF EXISTS division_id,
    DROP COLUMN IF EXISTS kpi_id,
    ALTER COLUMN task_id SET NOT NULL;

DROP INDEX IF EXISTS task_followers_explicit_idx;
ALTER TABLE task_followers
    DROP CONSTRAINT IF EXISTS task_followers_added_by_check,
    DROP CONSTRAINT IF EXISTS task_followers_added_by_fk,
    DROP COLUMN IF EXISTS added_by;
ALTER TABLE task_followers DROP CONSTRAINT task_followers_reason_check;
ALTER TABLE task_followers ADD CONSTRAINT task_followers_reason_check
    CHECK (reason IN ('creator', 'pic', 'reviewer', 'commenter', 'mention', 'manual'));

DROP INDEX IF EXISTS stored_files_kpi_evidence_live_idx;

DROP TABLE IF EXISTS kpi_checkin_feedback;

ALTER TABLE kpis DROP COLUMN IF EXISTS evidence_required;
