SET LOCAL lock_timeout = '5s';

DROP TRIGGER notifications_signal_delete ON notifications;

CREATE INDEX notifications_inbox_idx ON notifications (tenant_id, recipient_id, created_at DESC, id DESC);
CREATE INDEX notifications_unread_idx ON notifications (tenant_id, recipient_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX notifications_subject_idx ON notifications (tenant_id, recipient_id, subject_id);
CREATE INDEX notifications_division_inbox_idx ON notifications (tenant_id, recipient_id, division_id, created_at DESC);

DROP INDEX notifications_active_unread_idx;
DROP INDEX notifications_subject_state_idx;
DROP INDEX notifications_state_idx;

ALTER TABLE notifications
    DROP COLUMN archived,
    DROP COLUMN received_at,
    DROP COLUMN returned_at,
    DROP COLUMN archived_at;
