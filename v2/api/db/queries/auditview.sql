-- auditview queries (wave 4). Owner: see handoff. Tenant rules: sqlc.yaml (WHERE tenant_id = $n first, no OR, no block comments).
-- Admin audit view (J-A3): newest first (created_at DESC, id DESC), one query per
-- filter shape so every shape is backed by its own index under RLS:
--   all        audit_events_tenant_created_idx (tenant_id, created_at DESC, id DESC)
--   by type    audit_events_entity_type_idx    (tenant_id, entity_type, created_at DESC, id DESC)
--   by entity  audit_events_entity_idx         (tenant_id, entity_type, entity_id, created_at DESC, id DESC)
--   by actor   audit_events_actor_idx          (tenant_id, actor_id, created_at DESC, id DESC) WHERE actor_id IS NOT NULL
--   actor+type audit_events_actor_type_idx     (tenant_id, actor_id, entity_type, created_at DESC, id DESC) (000012)
-- The secondary filter actor on the entity shape is a residual filter (IS NOT DISTINCT FROM
-- coalesce: NULL = absent; bounded by one entity's history).
-- from/to are tightened to the cursor in Go (auditview.tighten) so pages never re-walk.
-- from/to default to -infinity/infinity. *Before variants walk backwards
-- (ascending) for prev cursors. Never select IP / user agent (not stored here).
-- actor_name: LEFT JOIN users on the (tenant_id, id) key for the page rows only (no N+1, no
-- email); NULL for system events or an unresolvable actor.

-- name: ListAuditEvents :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- name: ListAuditEventsByType :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = @entity_type
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsByTypeBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = @entity_type
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- name: ListAuditEventsByEntity :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = @entity_type
  AND a.entity_id = @entity_id
  AND a.actor_id IS NOT DISTINCT FROM coalesce(sqlc.narg(actor_id)::uuid, a.actor_id)
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsByEntityBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = @entity_type
  AND a.entity_id = @entity_id
  AND a.actor_id IS NOT DISTINCT FROM coalesce(sqlc.narg(actor_id)::uuid, a.actor_id)
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- name: ListAuditEventsByActor :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.actor_id = @actor_id
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsByActorBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.actor_id = @actor_id
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- Actor + type: audit_events_actor_type_idx (000012), so a rare type of a busy actor does
-- not read the actor's whole history.
-- name: ListAuditEventsByActorType :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.actor_id = @actor_id
  AND a.entity_type = @entity_type
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsByActorTypeBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.actor_id = @actor_id
  AND a.entity_type = @entity_type
  AND a.created_at >= @from_at::timestamptz AND a.created_at < @to_at::timestamptz
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- One event (getAuditEvent, admin). Primary key + explicit tenant filter (+ RLS).
-- name: GetAuditEvent :one
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id AND a.id = @id;

-- AuditEvent.refs (F-r8-011): names of the records referenced by id in a page of events'
-- before/after, in one query. Every arm is a primary-key lookup in the caller's tenant
-- (also under RLS) and includes soft-deleted rows (the audit trail outlives them). Users:
-- display name only, never email. The caller bounds @ids (≤ 50 per event, ≤ 100 events).
-- name: AuditRefNames :many
SELECT u.id, 'user'::text AS ref_type, u.display_name AS name
FROM users u
WHERE u.tenant_id = @tenant_id AND u.id = ANY(@ids::uuid[])
UNION ALL
SELECT d.id, 'division'::text, d.name
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = ANY(@ids::uuid[])
UNION ALL
SELECT t.id, 'team'::text, t.name
FROM teams t
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[])
UNION ALL
SELECT o.id, 'objective'::text, o.name
FROM objectives o
WHERE o.tenant_id = @tenant_id AND o.id = ANY(@ids::uuid[])
UNION ALL
SELECT k.id, 'kpi'::text, k.name
FROM kpis k
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[])
UNION ALL
SELECT p.id, 'project'::text, p.name
FROM projects p
WHERE p.tenant_id = @tenant_id AND p.id = ANY(@ids::uuid[])
UNION ALL
SELECT pt.id, 'project_template'::text, pt.name
FROM project_templates pt
WHERE pt.tenant_id = @tenant_id AND pt.id = ANY(@ids::uuid[])
UNION ALL
SELECT ts.id, 'task'::text, ts.title
FROM tasks ts
WHERE ts.tenant_id = @tenant_id AND ts.id = ANY(@ids::uuid[])
UNION ALL
SELECT ki.id, 'knowledge_item'::text, ki.title
FROM knowledge_items ki
WHERE ki.tenant_id = @tenant_id AND ki.id = ANY(@ids::uuid[]);
