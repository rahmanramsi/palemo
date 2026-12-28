SET LOCAL lock_timeout = '5s';

CREATE TABLE task_attachments (
    id         uuid        NOT NULL PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    created_by uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    deleted_at timestamptz,
    deleted_by uuid,
    UNIQUE (tenant_id, id),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
    FOREIGN KEY (tenant_id, id) REFERENCES stored_files (tenant_id, id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, deleted_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_attachments_task_idx ON task_attachments (tenant_id, task_id, created_at, id) WHERE deleted_at IS NULL;

ALTER TABLE tasks ADD COLUMN attachment_count integer NOT NULL DEFAULT 0
    CONSTRAINT tasks_attachment_count_check CHECK (attachment_count BETWEEN 0 AND 1000);

ALTER TABLE task_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_attachments
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON task_attachments TO palemo_app;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
    'task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested', 'review_approved',
    'review_revision_requested', 'review_rejected', 'attachment_added'));

CREATE TRIGGER task_attachments_signal_change AFTER INSERT OR UPDATE ON task_attachments
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('attachment');
