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

-- name: GetAuditEvent :one
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id AND a.id = @id;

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
SELECT ts.id, 'task'::text, ts.title
FROM tasks ts
WHERE ts.tenant_id = @tenant_id AND ts.id = ANY(@ids::uuid[])
UNION ALL
SELECT ki.id, 'knowledge_item'::text, ki.title
FROM knowledge_items ki
WHERE ki.tenant_id = @tenant_id AND ki.id = ANY(@ids::uuid[])
UNION ALL
SELECT ps.id, 'personal_score'::text, pu.display_name
FROM personal_scores ps
JOIN users pu ON pu.tenant_id = ps.tenant_id AND pu.id = ps.user_id
WHERE ps.tenant_id = @tenant_id AND ps.id = ANY(@ids::uuid[])
UNION ALL
SELECT pc.id, 'personal_score'::text, cu.display_name
FROM personal_score_checks pc
JOIN users cu ON cu.tenant_id = pc.tenant_id AND cu.id = pc.user_id
WHERE pc.tenant_id = @tenant_id AND pc.id = ANY(@ids::uuid[]);

-- name: ListAuditEventsByUser :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM (
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.entity_type = 'user'
       AND e.entity_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) < (@after_at::timestamptz, @after_id::uuid)
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT @row_limit)
    UNION
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.actor_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) < (@after_at::timestamptz, @after_id::uuid)
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT @row_limit)
    UNION
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.member_user_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) < (@after_at::timestamptz, @after_id::uuid)
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT @row_limit)
) a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListAuditEventsByUserBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.request_id, a.before, a.after,
       u.display_name AS actor_name
FROM (
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.entity_type = 'user'
       AND e.entity_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) > (@before_at::timestamptz, @before_id::uuid)
     ORDER BY e.created_at, e.id
     LIMIT @row_limit)
    UNION
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.actor_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) > (@before_at::timestamptz, @before_id::uuid)
     ORDER BY e.created_at, e.id
     LIMIT @row_limit)
    UNION
    (SELECT e.id, e.tenant_id, e.created_at, e.actor_type, e.actor_id, e.action, e.entity_type, e.entity_id, e.request_id, e.before, e.after
     FROM audit_events e
     WHERE e.tenant_id = @tenant_id
       AND e.member_user_id = @user_id::uuid
       AND e.created_at >= @from_at::timestamptz AND e.created_at < @to_at::timestamptz
       AND (e.created_at, e.id) > (@before_at::timestamptz, @before_id::uuid)
     ORDER BY e.created_at, e.id
     LIMIT @row_limit)
) a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
ORDER BY a.created_at, a.id
LIMIT @row_limit;
