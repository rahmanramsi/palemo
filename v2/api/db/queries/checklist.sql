-- checklist queries (owner: tasks domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
-- A task holds at most 200 items (checked by the service under the task row lock).

-- name: ListTaskChecklist :many
SELECT id, task_id, title, is_done, position, done_at, done_by, version, created_at, updated_at
FROM checklist_items
WHERE tenant_id = @tenant_id AND task_id = @task_id
ORDER BY position, id
LIMIT 200;

-- Item count and next position of one task (bounded by the 200-item cap).
-- name: TaskChecklistStats :one
SELECT count(*)::integer AS total, coalesce(max(position) + 1, 0)::integer AS next_position
FROM checklist_items
WHERE tenant_id = @tenant_id AND task_id = @task_id;

-- Initial checklist of a new task, positions 0..n-1 in request order.
-- name: InsertTaskChecklist :exec
INSERT INTO checklist_items (tenant_id, task_id, title, position)
SELECT @tenant_id::uuid, @task_id::uuid, x.title, (x.ord - 1)::integer
FROM unnest(@titles::text[]) WITH ORDINALITY AS x(title, ord);

-- name: CreateChecklistItem :one
INSERT INTO checklist_items (tenant_id, task_id, title, position)
VALUES (@tenant_id, @task_id, @title, @position)
RETURNING id, task_id, title, is_done, position, done_at, done_by, version, created_at, updated_at;

-- name: GetChecklistItem :one
SELECT id, task_id, title, is_done, position, done_at, done_by, version, created_at, updated_at
FROM checklist_items
WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id;

-- If-Match update. Ticking sets done_at/done_by once (kept while it stays done); unticking
-- clears both (J-S4). Zero rows = stale version.
-- name: UpdateChecklistItem :one
UPDATE checklist_items
SET title = @title,
    position = @position,
    done_at = CASE WHEN NOT @is_done::boolean THEN NULL WHEN is_done THEN done_at ELSE now() END,
    done_by = CASE WHEN NOT @is_done::boolean THEN NULL WHEN is_done THEN done_by ELSE @actor_id::uuid END,
    is_done = @is_done::boolean,
    version = version + 1
WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id AND version = @version
RETURNING id, task_id, title, is_done, position, done_at, done_by, version, created_at, updated_at;

-- name: DeleteChecklistItem :one
DELETE FROM checklist_items
WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id AND version = @version
RETURNING id;
