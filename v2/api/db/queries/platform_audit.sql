-- platform_audit_events (instance-level, append-only, no RLS; ECOPA.md P7). Written through
-- audit.RecordPlatform. Never store secret values in before/after.

-- name: GlobalInsertPlatformAuditEvent :exec
INSERT INTO platform_audit_events (actor_type, actor_tenant_id, actor_id, action, request_id, before, after)
VALUES (@actor_type, sqlc.narg(actor_tenant_id)::uuid, sqlc.narg(actor_id)::uuid, @action,
        sqlc.narg(request_id)::text, sqlc.narg(before)::jsonb, sqlc.narg(after)::jsonb);
