-- 000023 (workspace tabs, WT-6): the caller's open pages, persisted per (tenant, user) behind
-- GET/PUT /me/workspace-tabs. One row per user (singleton resource); no row = empty state with
-- version 0. `state` is the validated request ({tabs, active_tab_id}); the handler checks the
-- route allowlist, UUID params and the 8-tab limit (WT-4) before writing. UI state, not a business
-- mutation: not audited (WT-6). Users are never hard-deleted today (soft disable); ON DELETE CASCADE
-- keeps the row from outliving its user should that change.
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

-- Upsert by version only (INSERT for version 0, UPDATE … WHERE version = $n); never deleted by the app.
GRANT SELECT, INSERT, UPDATE ON user_workspace_tabs TO palemo_app;
