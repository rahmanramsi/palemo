SET LOCAL lock_timeout = '5s';

CREATE INDEX notifications_archived_idx
    ON notifications (tenant_id, recipient_id, division_id, archived_at DESC, subject_id DESC)
    WHERE archived_at IS NOT NULL;
