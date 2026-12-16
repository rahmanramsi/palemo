-- name: ProjectReviewRequired :one
SELECT review_required
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: SetProjectReviewRequired :exec
UPDATE projects
SET review_required = @review_required
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: RequireReviewForProjectTasks :exec
UPDATE tasks
SET review_required = true
WHERE tenant_id = @tenant_id AND project_id = @project_id AND deleted_at IS NULL AND NOT review_required;

-- name: ObjectiveReviewRequired :one
SELECT review_required
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: SetObjectiveReviewRequired :exec
UPDATE objectives
SET review_required = @review_required
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;
