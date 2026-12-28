-- name: ClaimIdempotencyKey :execrows
INSERT INTO idempotency_keys (tenant_id, actor_id, key, method, route, request_fingerprint, expires_at)
VALUES (@tenant_id, @actor_id, @key, @method, @route, @request_fingerprint, @expires_at)
ON CONFLICT (tenant_id, actor_id, key) DO UPDATE
SET method = EXCLUDED.method,
    route = EXCLUDED.route,
    request_fingerprint = EXCLUDED.request_fingerprint,
    status = 'processing',
    response_status = NULL,
    response_headers = NULL,
    response_body = NULL,
    created_at = now(),
    completed_at = NULL,
    expires_at = EXCLUDED.expires_at
WHERE idempotency_keys.expires_at <= now();

-- name: LockIdempotencyKey :one
SELECT method, route, request_fingerprint, status, response_status, response_headers, response_body, expires_at
FROM idempotency_keys
WHERE tenant_id = @tenant_id AND actor_id = @actor_id AND key = @key
FOR UPDATE;

-- name: CompleteIdempotencyKey :execrows
UPDATE idempotency_keys
SET status = 'completed',
    response_status = @response_status::smallint,
    response_headers = @response_headers,
    response_body = @response_body,
    completed_at = now()
WHERE tenant_id = @tenant_id AND actor_id = @actor_id AND key = @key AND status = 'processing';

-- name: DeleteExpiredIdempotencyKeys :execrows
DELETE FROM idempotency_keys AS ik
WHERE ik.tenant_id = @tenant_id
  AND (ik.actor_id, ik.key) IN (
      SELECT k.actor_id, k.key FROM idempotency_keys k
      WHERE k.tenant_id = @tenant_id AND k.expires_at < now()
      ORDER BY k.expires_at
      LIMIT @batch_size);

-- name: GlobalPurgeExpiredIdempotencyKeys :one
SELECT maint_purge_expired_idempotency_keys(@batch_size::integer)::bigint AS deleted;
