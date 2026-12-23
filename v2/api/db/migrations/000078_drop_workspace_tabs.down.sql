SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN workspace_tabs boolean NOT NULL DEFAULT true;

CREATE TABLE user_workspace_tabs (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    user_id    uuid        NOT NULL,
    state      jsonb       NOT NULL CHECK (jsonb_typeof(state) = 'object' AND octet_length(state::text) <= 65536),
    version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE user_workspace_tabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_workspace_tabs FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON user_workspace_tabs
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON user_workspace_tabs TO palemo_app;
