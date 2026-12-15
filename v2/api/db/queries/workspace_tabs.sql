-- name: GetWorkspaceTabs :one
SELECT state, version
FROM user_workspace_tabs
WHERE tenant_id = @tenant_id AND user_id = @user_id;

-- name: InsertWorkspaceTabs :one
INSERT INTO user_workspace_tabs (tenant_id, user_id, state)
VALUES (@tenant_id, @user_id, @state)
ON CONFLICT (tenant_id, user_id) DO NOTHING
RETURNING version;

-- name: UpdateWorkspaceTabs :one
UPDATE user_workspace_tabs
SET state = @state, version = version + 1, updated_at = now()
WHERE tenant_id = @tenant_id AND user_id = @user_id AND version = @version
RETURNING version;
