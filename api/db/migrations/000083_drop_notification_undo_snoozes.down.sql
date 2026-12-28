SET LOCAL lock_timeout = '5s';

CREATE TABLE notification_undo_snoozes (
    token_hash         bytea       NOT NULL REFERENCES notification_undo_tokens (token_hash) ON DELETE CASCADE,
    tenant_id          uuid        NOT NULL REFERENCES tenants (id),
    snooze_id          uuid        NOT NULL,
    division_id        uuid        NOT NULL,
    task_id            uuid        NOT NULL,
    until              timestamptz NOT NULL,
    created_at         timestamptz NOT NULL,
    read_state_before  jsonb       NOT NULL CHECK (jsonb_typeof(read_state_before) = 'object'),
    notification_until jsonb       NOT NULL CHECK (jsonb_typeof(notification_until) = 'object'),
    PRIMARY KEY (token_hash, task_id)
);

CREATE INDEX notification_undo_snoozes_tenant_idx ON notification_undo_snoozes (tenant_id);

ALTER TABLE notification_undo_snoozes ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_undo_snoozes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notification_undo_snoozes
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON notification_undo_snoozes TO palemo_app;
