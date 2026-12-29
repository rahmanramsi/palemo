SET LOCAL lock_timeout = '5s';

ALTER TABLE kpis ADD COLUMN evidence_required boolean NOT NULL DEFAULT false;

CREATE TABLE kpi_checkin_feedback (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    kpi_id     uuid        NOT NULL,
    checkin_id uuid        NOT NULL,
    kind       text        NOT NULL CHECK (kind IN ('evidence_missing', 'note')),
    note       text        CHECK (note IS NULL OR (char_length(note) BETWEEN 1 AND 1000 AND note = btrim(note))),
    created_by uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (kind = 'evidence_missing' OR note IS NOT NULL),
    FOREIGN KEY (tenant_id, checkin_id) REFERENCES kpi_checkins (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX kpi_checkin_feedback_checkin_idx ON kpi_checkin_feedback (tenant_id, checkin_id, created_at, id);
CREATE INDEX kpi_checkin_feedback_kpi_idx ON kpi_checkin_feedback (tenant_id, kpi_id);

ALTER TABLE kpi_checkin_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_checkin_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpi_checkin_feedback
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT ON kpi_checkin_feedback TO palemo_app;

CREATE INDEX stored_files_kpi_evidence_live_idx ON stored_files (tenant_id, created_at)
    WHERE purpose = 'kpi_evidence' AND deleted_at IS NULL;

ALTER TABLE task_followers DROP CONSTRAINT task_followers_reason_check;
ALTER TABLE task_followers ADD CONSTRAINT task_followers_reason_check
    CHECK (reason IN ('creator', 'pic', 'reviewer', 'commenter', 'mention', 'manual', 'added'));
ALTER TABLE task_followers
    ADD COLUMN added_by uuid,
    ADD CONSTRAINT task_followers_added_by_fk FOREIGN KEY (tenant_id, added_by) REFERENCES users (tenant_id, id),
    ADD CONSTRAINT task_followers_added_by_check CHECK ((reason = 'added') = (added_by IS NOT NULL));

CREATE INDEX task_followers_explicit_idx ON task_followers (tenant_id, task_id)
    WHERE muted_at IS NULL AND reason IN ('manual', 'added');

ALTER TABLE notifications
    ALTER COLUMN task_id DROP NOT NULL,
    ADD COLUMN kpi_id uuid,
    ADD COLUMN division_id uuid,
    ADD COLUMN digest_scope text CHECK (digest_scope IN ('division', 'organization')),
    ADD COLUMN task_status text CHECK (task_status IN ('todo', 'in_progress', 'review', 'revision', 'done', 'rejected')),
    ADD COLUMN overdue_count integer CHECK (overdue_count >= 0),
    ADD COLUMN review_count integer CHECK (review_count >= 0),
    ADD CONSTRAINT notifications_kpi_fk FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    ADD CONSTRAINT notifications_division_fk FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id);

ALTER TABLE notifications ADD COLUMN subject_id uuid
    GENERATED ALWAYS AS (coalesce(task_id, kpi_id, division_id, CASE WHEN digest_scope = 'organization' THEN tenant_id END)) STORED;

ALTER TABLE notifications ADD CONSTRAINT notifications_subject_check CHECK (
    CASE kind
        WHEN 'kpi_feedback' THEN task_id IS NULL AND kpi_id IS NOT NULL AND division_id IS NULL AND digest_scope IS NULL
        WHEN 'team_digest' THEN task_id IS NULL AND kpi_id IS NULL AND overdue_count IS NOT NULL AND review_count IS NOT NULL
            AND ((digest_scope = 'division' AND division_id IS NOT NULL) OR (digest_scope = 'organization' AND division_id IS NULL))
        ELSE task_id IS NOT NULL AND kpi_id IS NULL AND division_id IS NULL AND digest_scope IS NULL
    END);
ALTER TABLE notifications ADD CONSTRAINT notifications_status_kind_check
    CHECK ((kind = 'task_status_changed') = (task_status IS NOT NULL));
ALTER TABLE notifications ADD CONSTRAINT notifications_digest_counts_check
    CHECK ((kind = 'team_digest') = (overdue_count IS NOT NULL) AND (overdue_count IS NULL) = (review_count IS NULL));

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added', 'due_tomorrow',
                    'due_today', 'task_status_changed', 'kpi_feedback', 'team_digest'));

DROP INDEX notifications_group_idx;
CREATE INDEX notifications_subject_idx ON notifications (tenant_id, recipient_id, subject_id);
