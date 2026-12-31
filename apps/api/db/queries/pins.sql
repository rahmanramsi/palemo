-- name: LockMyPins :exec
SELECT pg_advisory_xact_lock(hashtextextended('work_pins:' || u.id::text || ':' || d.id::text, 0))
FROM users u
JOIN divisions d ON d.tenant_id = u.tenant_id AND d.id = @division_id
WHERE u.tenant_id = @tenant_id AND u.id = @user_id;

-- name: ListMyPins :many
SELECT wp.id, wp.item_type, wp.item_id, wp.position, wp.created_at,
       t.id AS task_id, d.task_prefix, t.number AS task_number, t.title AS task_title, t.status AS task_status,
       pr.id AS project_id, pr.name AS project_name, pr.status AS project_status,
       k.id AS knowledge_id, k.title AS knowledge_title, k.kind AS knowledge_kind, k.status AS knowledge_status,
       k.division_id AS knowledge_division_id
FROM work_pins wp
JOIN divisions d ON d.tenant_id = wp.tenant_id AND d.id = wp.division_id
LEFT JOIN tasks t ON t.tenant_id = wp.tenant_id AND t.id = wp.item_id AND wp.item_type = 'task'
    AND t.division_id = wp.division_id AND t.deleted_at IS NULL AND t.parent_task_id IS NULL
LEFT JOIN projects pr ON pr.tenant_id = wp.tenant_id AND pr.id = wp.item_id AND wp.item_type = 'project'
    AND pr.division_id = wp.division_id AND pr.deleted_at IS NULL
LEFT JOIN knowledge_items k ON k.tenant_id = wp.tenant_id AND k.id = wp.item_id AND wp.item_type = 'knowledge'
    AND k.deleted_at IS NULL
WHERE wp.tenant_id = @tenant_id AND wp.user_id = @user_id AND wp.division_id = @division_id
  AND wp.id = coalesce(sqlc.narg(pin_id)::uuid, wp.id)
ORDER BY wp.position, wp.id
LIMIT 200;

-- name: DeleteStaleMyPins :execrows
DELETE FROM work_pins wp
WHERE wp.tenant_id = @tenant_id AND wp.user_id = @user_id AND wp.division_id = @division_id
  AND NOT (wp.item_type = 'knowledge' AND wp.item_id = ANY(@readable_knowledge::uuid[]))
  AND NOT EXISTS (
    SELECT 1 FROM tasks t
    WHERE t.tenant_id = wp.tenant_id AND t.id = wp.item_id AND wp.item_type = 'task'
      AND t.division_id = wp.division_id AND coalesce(t.deleted_at, 'infinity') > @deleted_after::timestamptz AND t.parent_task_id IS NULL)
  AND NOT EXISTS (
    SELECT 1 FROM projects pr
    WHERE pr.tenant_id = wp.tenant_id AND pr.id = wp.item_id AND wp.item_type = 'project'
      AND pr.division_id = wp.division_id AND pr.deleted_at IS NULL);

-- name: ListMyPinPositions :many
SELECT id, position
FROM work_pins
WHERE tenant_id = @tenant_id AND user_id = @user_id AND division_id = @division_id
ORDER BY position, id
LIMIT 200;

-- name: ListMyPinnedKnowledge :many
SELECT item_id
FROM work_pins
WHERE tenant_id = @tenant_id AND user_id = @user_id AND division_id = @division_id AND item_type = 'knowledge'
LIMIT 200;

-- name: GetMyPinByItem :one
SELECT id, division_id
FROM work_pins
WHERE tenant_id = @tenant_id AND user_id = @user_id AND item_type = @item_type AND item_id = @item_id;

-- name: InsertMyPin :one
INSERT INTO work_pins (tenant_id, division_id, user_id, item_type, item_id, position)
VALUES (@tenant_id, @division_id, @user_id, @item_type, @item_id, @position)
RETURNING id;

-- name: SetMyPinPositions :execrows
UPDATE work_pins wp
SET position = v.position
FROM (SELECT unnest(@ids::uuid[]) AS id, unnest(@positions::float8[]) AS position) v
WHERE wp.tenant_id = @tenant_id AND wp.user_id = @user_id AND wp.division_id = @division_id AND wp.id = v.id;

-- name: DeleteMyPin :execrows
DELETE FROM work_pins
WHERE tenant_id = @tenant_id AND id = @id AND user_id = @user_id AND division_id = @division_id;

-- name: PinTaskTarget :one
SELECT division_id, parent_task_id
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: PinProjectTarget :one
SELECT division_id
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;
