-- name: InsertAuditEvent :exec
INSERT INTO audit_events (tenant_id, actor_type, actor_id, action, entity_type, entity_id, request_id, before, after)
VALUES (@tenant_id, @actor_type, @actor_id, @action, @entity_type, @entity_id, @request_id, @before, @after);

-- Many events of one actor in ONE statement (audit.RecordMany; e.g. the import's check-ins).
-- A NULL entity id is passed as the zero UUID.
-- name: InsertAuditEvents :exec
INSERT INTO audit_events (tenant_id, actor_type, actor_id, action, entity_type, entity_id, request_id, before, after)
SELECT @tenant_id, @actor_type, sqlc.narg(actor_id)::uuid, e.action, e.entity_type,
       NULLIF(e.entity_id, '00000000-0000-0000-0000-000000000000'::uuid), sqlc.narg(request_id)::text, e.before, e.after
FROM (SELECT unnest(@actions::text[]) AS action, unnest(@entity_types::text[]) AS entity_type,
             unnest(@entity_ids::uuid[]) AS entity_id, unnest(@befores::jsonb[]) AS before,
             unnest(@afters::jsonb[]) AS after) AS e;
