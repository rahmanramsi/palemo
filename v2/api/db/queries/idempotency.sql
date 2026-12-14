-- idempotency_keys (RLS), scope (tenant_id, actor_id, key) — PLAN §2a/§2c.
-- Protocol, all in the business transaction (key, mutation, audit and stored
-- response commit together, so a key can never stay "processing"):
--   1. ClaimIdempotencyKey: 1 row affected = new (or expired, reclaimed) key ->
--      run the handler. 0 = a live key exists. A concurrent claim of the same
--      key waits on the other transaction, bounded by lock_timeout (55P03 ->
--      409 idempotency_in_progress).
--   2. On 0: LockIdempotencyKey (FOR UPDATE). Fingerprint/method/route differ
--      -> 422; status completed -> replay the stored response; processing
--      (only visible inside the same transaction) -> 409.
--   3. CompleteIdempotencyKey with the response before commit.
-- request_fingerprint = SHA-256 of method + route pattern + canonical body.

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

-- Per-tenant cleanup (inside a tenant transaction).
-- name: DeleteExpiredIdempotencyKeys :execrows
DELETE FROM idempotency_keys AS ik
WHERE ik.tenant_id = @tenant_id
  AND (ik.actor_id, ik.key) IN (
      SELECT k.actor_id, k.key FROM idempotency_keys k
      WHERE k.tenant_id = @tenant_id AND k.expires_at < now()
      ORDER BY k.expires_at
      LIMIT @batch_size);

-- Cross-tenant cleanup job (no tenant set): reviewed SECURITY DEFINER function
-- maint_purge_expired_idempotency_keys (migration 000006) deletes at most
-- batch_size expired keys (capped at 10000); call repeatedly until 0.
-- name: GlobalPurgeExpiredIdempotencyKeys :one
SELECT maint_purge_expired_idempotency_keys(@batch_size::integer)::bigint AS deleted;
