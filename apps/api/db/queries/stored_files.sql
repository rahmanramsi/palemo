-- name: ReserveFileQuota :one
INSERT INTO tenant_file_usage (tenant_id, used_bytes, file_count)
SELECT @tenant_id::uuid, @size_bytes::bigint, 1
WHERE @size_bytes::bigint <= @quota::bigint
ON CONFLICT (tenant_id) DO UPDATE
SET used_bytes = tenant_file_usage.used_bytes + EXCLUDED.used_bytes,
    file_count = tenant_file_usage.file_count + 1,
    updated_at = now()
WHERE tenant_file_usage.used_bytes + EXCLUDED.used_bytes <= @quota::bigint
RETURNING used_bytes;

-- name: InsertStoredFile :exec
INSERT INTO stored_files (id, tenant_id, purpose, object_key, media_type, size_bytes, sha256, display_name, status, created_by)
VALUES (@id, @tenant_id, @purpose, @object_key, @media_type, @size_bytes, @sha256, @display_name, @status, @created_by);

-- name: SoftDeleteStoredFile :exec
UPDATE stored_files SET deleted_at = now(), deleted_by = sqlc.narg(deleted_by)
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: GetStoredFileForScan :one
SELECT id, purpose, object_key, size_bytes, status
FROM stored_files
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: MarkStoredFileClean :exec
UPDATE stored_files SET status = 'available', scanned_at = now()
WHERE tenant_id = @tenant_id AND id = @id AND status = 'pending' AND deleted_at IS NULL;

-- name: MarkStoredFileBlocked :exec
UPDATE stored_files SET status = 'blocked', scanned_at = now(), deleted_at = coalesce(deleted_at, now())
WHERE tenant_id = @tenant_id AND id = @id AND purged_at IS NULL;

-- name: ListStoredFilesToPurge :many
SELECT id, object_key
FROM stored_files
WHERE tenant_id = @tenant_id AND deleted_at IS NOT NULL AND purged_at IS NULL AND deleted_at < @before
ORDER BY deleted_at, id
LIMIT @row_limit;

-- name: MarkStoredFilesPurged :exec
UPDATE stored_files SET purged_at = now()
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NOT NULL AND purged_at IS NULL;

-- name: ReleaseFilesOfDeletedTasks :execrows
UPDATE stored_files f SET deleted_at = now()
WHERE f.tenant_id = @tenant_id
  AND f.deleted_at IS NULL
  AND f.id IN (SELECT a.id FROM task_attachments a
               JOIN tasks t ON t.tenant_id = a.tenant_id AND t.id = a.task_id
               WHERE a.tenant_id = @tenant_id AND a.deleted_at IS NULL AND t.deleted_at IS NOT NULL AND t.deleted_at < @before
               LIMIT @row_limit);

-- name: ExistingStoredFileIDs :many
SELECT id FROM stored_files
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND purged_at IS NULL;

-- name: TenantFileUsage :one
SELECT used_bytes, file_count FROM tenant_file_usage WHERE tenant_id = @tenant_id;
