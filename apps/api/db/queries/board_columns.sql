-- name: ListProjectBoardColumns :many
SELECT id, project_id, name, category, position
FROM project_board_columns
WHERE tenant_id = @tenant_id AND project_id = @project_id
ORDER BY position
LIMIT 20;

-- name: LockProjectForColumns :one
SELECT id, division_id, status, created_by
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: InsertBoardColumn :one
INSERT INTO project_board_columns (tenant_id, project_id, name, category, position, created_by)
VALUES (@tenant_id, @project_id, @name, @category, @position, @created_by)
RETURNING id;

-- name: UpdateBoardColumn :exec
UPDATE project_board_columns
SET name = @name, position = @position
WHERE tenant_id = @tenant_id AND project_id = @project_id AND id = @id;

-- name: DeleteBoardColumnsExcept :exec
DELETE FROM project_board_columns
WHERE tenant_id = @tenant_id AND project_id = @project_id AND NOT id = ANY(@keep_ids::uuid[]);

-- name: GetBoardColumn :one
SELECT c.id, c.project_id, c.name, c.category, c.position,
       NOT EXISTS (
           SELECT 1 FROM project_board_columns c2
           WHERE c2.tenant_id = c.tenant_id AND c2.project_id = c.project_id
             AND c2.category = c.category AND c2.position < c.position
       )::boolean AS is_default
FROM project_board_columns c
WHERE c.tenant_id = @tenant_id AND c.id = @id;

-- name: GetBoardColumns :many
SELECT c.id, c.project_id, c.category,
       NOT EXISTS (
           SELECT 1 FROM project_board_columns c2
           WHERE c2.tenant_id = c.tenant_id AND c2.project_id = c.project_id
             AND c2.category = c.category AND c2.position < c.position
       )::boolean AS is_default
FROM project_board_columns c
WHERE c.tenant_id = @tenant_id AND c.id = ANY(@ids::uuid[]);

-- name: TaskSetBoardColumn :exec
UPDATE tasks
SET board_column_id = sqlc.narg(board_column_id)
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: TaskSetArchived :one
UPDATE tasks
SET archived_at = CASE WHEN @archive::boolean THEN now() END,
    archived_by = CASE WHEN @archive::boolean THEN @actor_id::uuid END,
    archived_with_parent = false,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;
