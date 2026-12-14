-- Workspace tabs (GET/PUT /me/workspace-tabs, WT-6). Scope (tenant_id, user_id) always comes
-- from the session principal, never from the request.

-- name: GetWorkspaceTabs :one
SELECT state, version
FROM user_workspace_tabs
WHERE tenant_id = @tenant_id AND user_id = @user_id;

-- First write (If-Match "0"). No row returned = a concurrent first write won → 412.
-- name: InsertWorkspaceTabs :one
INSERT INTO user_workspace_tabs (tenant_id, user_id, state)
VALUES (@tenant_id, @user_id, @state)
ON CONFLICT (tenant_id, user_id) DO NOTHING
RETURNING version;

-- Later writes (If-Match "<n>", n >= 1). No row returned = stale version → 412.
-- name: UpdateWorkspaceTabs :one
UPDATE user_workspace_tabs
SET state = @state, version = version + 1, updated_at = now()
WHERE tenant_id = @tenant_id AND user_id = @user_id AND version = @version
RETURNING version;
