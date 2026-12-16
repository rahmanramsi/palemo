SET LOCAL lock_timeout = '5s';

DELETE FROM notifications WHERE kind = 'attachment_added';
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
    'task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested', 'review_approved',
    'review_revision_requested', 'review_rejected'));

DROP TABLE IF EXISTS task_attachments;
ALTER TABLE tasks DROP COLUMN IF EXISTS attachment_count;
