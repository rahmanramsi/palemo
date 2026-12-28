SET LOCAL lock_timeout = '5s';

CREATE TABLE notification_undo_tokens (
    token_hash    bytea       NOT NULL PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    tenant_id     uuid        NOT NULL REFERENCES tenants (id),
    user_id       uuid        NOT NULL,
    division_id   uuid        NOT NULL,
    kind          text        NOT NULL CHECK (kind IN ('unfollow', 'bulk')),
    subject_id    uuid,
    follow_before text        CHECK (follow_before IN ('none', 'on', 'muted')),
    job_id        bigint      CHECK (job_id > 0),
    action_at     timestamptz NOT NULL,
    expires_at    timestamptz NOT NULL,
    used_at       timestamptz,
    CHECK (expires_at > action_at),
    CHECK ((kind = 'unfollow' AND subject_id IS NOT NULL AND follow_before IS NOT NULL AND job_id IS NULL)
        OR (kind = 'bulk' AND subject_id IS NULL AND follow_before IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX notification_undo_tokens_expires_idx ON notification_undo_tokens (tenant_id, expires_at);
CREATE INDEX notification_undo_tokens_user_idx ON notification_undo_tokens (tenant_id, user_id, expires_at);

ALTER TABLE notification_undo_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_undo_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notification_undo_tokens
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON notification_undo_tokens TO palemo_app;
