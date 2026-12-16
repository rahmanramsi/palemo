-- name: ReserveTaskAttachmentSlot :one
UPDATE tasks SET attachment_count = attachment_count + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL AND attachment_count < @max_count::integer
RETURNING attachment_count;

-- name: ReleaseTaskAttachmentSlot :exec
UPDATE tasks SET attachment_count = greatest(attachment_count - 1, 0)
WHERE tenant_id = @tenant_id AND id = @id;

-- name: InsertTaskAttachment :exec
INSERT INTO task_attachments (id, tenant_id, task_id, created_by)
VALUES (@id, @tenant_id, @task_id, @created_by);

-- name: ListTaskAttachments :many
SELECT a.id, a.task_id, a.created_by, a.created_at,
       f.display_name, f.media_type, f.size_bytes, f.sha256, f.status,
       coalesce(u.display_name, '')::text AS uploader_name
FROM task_attachments a
JOIN stored_files f ON f.tenant_id = a.tenant_id AND f.id = a.id
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.created_by
WHERE a.tenant_id = @tenant_id AND a.task_id = @task_id AND a.deleted_at IS NULL AND f.deleted_at IS NULL
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- name: LockTaskAttachment :one
SELECT a.id, a.task_id, a.created_by, a.deleted_at, f.size_bytes, f.media_type, f.sha256
FROM task_attachments a
JOIN stored_files f ON f.tenant_id = a.tenant_id AND f.id = a.id
WHERE a.tenant_id = @tenant_id AND a.task_id = @task_id AND a.id = @id
FOR UPDATE OF a;

-- name: SoftDeleteTaskAttachment :exec
UPDATE task_attachments SET deleted_at = now(), deleted_by = @deleted_by
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: GetTaskAttachmentFile :one
SELECT f.object_key, f.size_bytes, f.media_type, f.display_name, f.status
FROM task_attachments a
JOIN stored_files f ON f.tenant_id = a.tenant_id AND f.id = a.id
WHERE a.tenant_id = @tenant_id AND a.task_id = @task_id AND a.id = @id AND a.deleted_at IS NULL AND f.deleted_at IS NULL;

-- name: TaskAttachmentLive :one
SELECT EXISTS (SELECT 1 FROM task_attachments a
               JOIN stored_files f ON f.tenant_id = a.tenant_id AND f.id = a.id
               WHERE a.tenant_id = @tenant_id AND a.task_id = @task_id AND a.id = @id
                 AND a.deleted_at IS NULL AND f.deleted_at IS NULL)::boolean;

-- name: BlockTaskAttachment :one
UPDATE task_attachments SET deleted_at = now(), deleted_by = created_by
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING task_id;

-- name: AttachmentTaskStatus :one
SELECT status FROM tasks WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;
