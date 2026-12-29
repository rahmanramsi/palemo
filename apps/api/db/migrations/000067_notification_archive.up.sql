SET LOCAL lock_timeout = '5s';

ALTER TABLE notifications
    ADD COLUMN archived_at timestamptz,
    ADD COLUMN returned_at timestamptz,
    ADD COLUMN received_at timestamptz GENERATED ALWAYS AS (greatest(created_at, returned_at)) STORED,
    ADD COLUMN archived boolean NOT NULL GENERATED ALWAYS AS (archived_at IS NOT NULL) STORED;

CREATE INDEX notifications_state_idx
    ON notifications (tenant_id, recipient_id, division_id, archived, received_at DESC, subject_id DESC);
CREATE INDEX notifications_subject_state_idx
    ON notifications (tenant_id, recipient_id, subject_id, archived, received_at DESC, id DESC);
CREATE INDEX notifications_active_unread_idx
    ON notifications (tenant_id, recipient_id, division_id, received_at DESC)
    WHERE read_at IS NULL AND archived_at IS NULL;

DROP INDEX notifications_division_inbox_idx;
DROP INDEX notifications_subject_idx;
DROP INDEX notifications_inbox_idx;
DROP INDEX notifications_unread_idx;

CREATE TRIGGER notifications_signal_delete AFTER DELETE ON notifications
    REFERENCING OLD TABLE AS changed_notifications
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_inbox();
