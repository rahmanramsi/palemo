-- name: InsertNotificationUndoToken :exec
INSERT INTO notification_undo_tokens (tenant_id, token_hash, user_id, division_id, kind, subject_id, follow_before, job_id, action_at, expires_at)
VALUES (@tenant_id, @token_hash, @user_id, @division_id, @kind, sqlc.narg(subject_id)::uuid, sqlc.narg(follow_before)::text,
        sqlc.narg(job_id)::bigint, @action_at::timestamptz, @expires_at::timestamptz);

-- name: DeleteExpiredUserUndoTokens :exec
DELETE FROM notification_undo_tokens
WHERE tenant_id = @tenant_id AND user_id = @user_id AND expires_at < @before::timestamptz;

-- name: GetNotificationUndoTokenForUpdate :one
SELECT kind, subject_id, follow_before, job_id, action_at, expires_at, used_at
FROM notification_undo_tokens
WHERE tenant_id = @tenant_id AND token_hash = @token_hash AND user_id = @user_id AND division_id = @division_id
FOR UPDATE;

-- name: MarkNotificationUndoTokenUsed :exec
UPDATE notification_undo_tokens
SET used_at = @used_at::timestamptz
WHERE tenant_id = @tenant_id AND token_hash = @token_hash AND used_at IS NULL;

-- name: PurgeExpiredUndoTokens :execrows
DELETE FROM notification_undo_tokens
WHERE token_hash IN (
    SELECT u.token_hash FROM notification_undo_tokens u
    WHERE u.tenant_id = @tenant_id AND u.expires_at < @before::timestamptz
    LIMIT @batch_size);
