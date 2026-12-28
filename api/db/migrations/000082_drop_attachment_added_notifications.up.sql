SET LOCAL lock_timeout = '5s';

ALTER TABLE notifications NO FORCE ROW LEVEL SECURITY;
DELETE FROM notifications WHERE kind = 'attachment_added';
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'due_tomorrow',
                    'due_today', 'task_status_changed', 'kpi_feedback', 'team_digest', 'snooze_reminder')) NOT VALID;
ALTER TABLE notifications VALIDATE CONSTRAINT notifications_kind_check;
