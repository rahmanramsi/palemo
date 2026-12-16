-- name: ListDivisionLabels :many
SELECT id, division_id, name, color, version, created_at, updated_at
FROM task_labels
WHERE tenant_id = @tenant_id AND division_id = @division_id
ORDER BY lower(name), id
LIMIT 100;

-- name: LockDivisionLabels :exec
SELECT pg_advisory_xact_lock(hashtextextended('task_labels:' || id::text, 0))
FROM divisions
WHERE tenant_id = @tenant_id AND id = @division_id;

-- name: CountDivisionLabels :one
SELECT count(*)::integer
FROM task_labels
WHERE tenant_id = @tenant_id AND division_id = @division_id;

-- name: DivisionLabelNameTaken :one
SELECT EXISTS (
    SELECT 1 FROM task_labels
    WHERE tenant_id = @tenant_id AND division_id = @division_id AND lower(name) = lower(@name::text) AND id <> @exclude_id
)::boolean;

-- name: CreateLabel :one
INSERT INTO task_labels (tenant_id, division_id, name, color, created_by)
VALUES (@tenant_id, @division_id, @name, @color, @created_by)
RETURNING id, division_id, name, color, version, created_at, updated_at;

-- name: LockLabel :one
SELECT id, division_id, name, color, version, created_at, updated_at
FROM task_labels
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- name: UpdateLabel :one
UPDATE task_labels
SET name = @name, color = @color, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version
RETURNING id, division_id, name, color, version, created_at, updated_at;

-- name: DeleteLabel :one
WITH gone AS (
    DELETE FROM task_labels
    WHERE tenant_id = @tenant_id AND id = @id
    RETURNING id
)
SELECT count(*)::integer FROM gone;

-- name: CountLabelTasks :one
SELECT count(*)::integer
FROM task_label_links
WHERE tenant_id = @tenant_id AND label_id = @label_id;

-- name: LabelsByIDs :many
SELECT id, division_id
FROM task_labels
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]);

-- name: LabelsForTasks :many
SELECT tl.task_id, l.id, l.name, l.color
FROM task_label_links tl
JOIN task_labels l ON l.tenant_id = tl.tenant_id AND l.id = tl.label_id
WHERE tl.tenant_id = @tenant_id AND tl.task_id = ANY(@task_ids::uuid[])
ORDER BY tl.task_id, lower(l.name), l.id;

-- name: TaskLabelIDs :many
SELECT label_id
FROM task_label_links
WHERE tenant_id = @tenant_id AND task_id = @task_id
ORDER BY label_id;

-- name: DeleteTaskLabels :exec
DELETE FROM task_label_links
WHERE tenant_id = @tenant_id AND task_id = @task_id AND NOT label_id = ANY(@keep_ids::uuid[]);

-- name: AddTaskLabels :exec
INSERT INTO task_label_links (tenant_id, task_id, label_id, created_by)
SELECT @tenant_id, @task_id, l, @created_by
FROM unnest(@label_ids::uuid[]) AS l
ON CONFLICT DO NOTHING;

-- name: TaskIDsWithLabel :many
SELECT task_id
FROM task_label_links
WHERE tenant_id = @tenant_id AND label_id = @label_id
ORDER BY task_id DESC
LIMIT @cap;

-- name: TaskIDsMatchingText :many
SELECT id
FROM tasks
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[])
  AND to_tsvector('simple'::regconfig, title) @@ (SELECT app_prefix_tsquery(@q::text));
