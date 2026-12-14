-- Record activity (GET /{tasks|projects|objectives|kpis|divisions}/{id}/activity, F-before-032).
-- Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
--
-- A record's activity = audit events of the record itself and of its owned children. The
-- service collects the (bounded) child ids first, then pages the events with ONE statement
-- per page: entity_type = ANY + entity_id = ANY on audit_events_entity_idx
-- (tenant_id, entity_type, entity_id, created_at DESC, id DESC), top-N sorted (the matched set
-- is one record's history). Actor names are LEFT JOINed for the page rows only (no N+1, no
-- email). Keyset on (created_at, id): forward = older (DESC), *Before = newer (ASC, reversed
-- by pagination.Keyset).

-- name: ListRecordActivity :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = ANY(@entity_types::text[])
  AND a.entity_id = ANY(@entity_ids::uuid[])
  AND (a.created_at, a.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY a.created_at DESC, a.id DESC
LIMIT @row_limit;

-- name: ListRecordActivityBefore :many
SELECT a.id, a.created_at, a.actor_type, a.actor_id, a.action, a.entity_type, a.entity_id, a.before, a.after,
       u.display_name AS actor_name
FROM audit_events a
LEFT JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.actor_id
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = ANY(@entity_types::text[])
  AND a.entity_id = ANY(@entity_ids::uuid[])
  AND (a.created_at, a.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY a.created_at, a.id
LIMIT @row_limit;

-- Task subject: the facts the task read rule needs (division, assignee) and its title.
-- name: ActivityTask :one
SELECT id, division_id, assignee_id, created_by, title
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Children of a task: current checklist items (with title) and reviews (name '' = none). Bounded by the
-- caller; ORDER BY makes the kept set deterministic past the bound (newest UUIDv7 ids win), so the
-- activity scope and its keyset pages are stable between requests.
-- name: ActivityTaskChildren :many
SELECT 'checklist_item'::text AS entity_type, c.id AS entity_id, c.title::text AS name
FROM checklist_items c
WHERE c.tenant_id = @tenant_id AND c.task_id = @task_id
UNION ALL
SELECT 'review'::text, r.id, ''::text
FROM reviews r
WHERE r.tenant_id = @tenant_id AND r.task_id = @task_id
ORDER BY entity_id DESC
LIMIT @row_limit;

-- Checklist items of a task that exist only in the audit trail (hard-deleted): the task id is
-- in the create (after) or delete (before) event. audit_events_checklist_task_idx (000027).
-- Deterministic order past the bound (newest UUIDv7 ids win), as ActivityTaskChildren.
-- name: ActivityDeletedChecklistItemIDs :many
SELECT DISTINCT a.entity_id::uuid AS entity_id
FROM audit_events a
WHERE a.tenant_id = @tenant_id
  AND a.entity_type = 'checklist_item'
  AND coalesce(a.after ->> 'task_id', a.before ->> 'task_id') = @task_id::text
  AND a.entity_id IS NOT NULL
ORDER BY 1 DESC
LIMIT @row_limit;

-- name: ActivityProject :one
SELECT id, division_id, name
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: ActivityObjective :one
SELECT id, division_id, name
FROM objectives
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- KPI subject (GET /kpis/{id}/activity): the facts the getKpi read rule needs (division, PIC) and
-- its name; live KPI of a live objective (the rows getKpi finds). frequency: the period of
-- check-in entries (ActivityEntry.checkin.period).
-- name: ActivityKpi :one
SELECT k.id, k.division_id, k.pic_id, k.name, k.frequency
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL;

-- KPIs of an objective, soft-deleted ones included (their history stays on the objective):
-- kpis_objective_any_idx (000027; kpis_objective_idx is partial on live rows). frequency as
-- ActivityKpi.
-- name: ActivityObjectiveKpis :many
SELECT id, name, frequency
FROM kpis
WHERE tenant_id = @tenant_id AND objective_id = @objective_id
ORDER BY id
LIMIT @row_limit;

-- name: ActivityDivision :one
SELECT id, name
FROM divisions
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- Teams of a division (teams_division_idx; the API has no team delete).
-- name: ActivityDivisionTeams :many
SELECT id, name
FROM teams
WHERE tenant_id = @tenant_id AND division_id = @division_id AND deleted_at IS NULL
ORDER BY id
LIMIT @row_limit;

-- Display names for a batch of user ids (creator references), ONE statement per page.
-- name: UserNamesByIDs :many
SELECT id, display_name
FROM users
WHERE tenant_id = @tenant_id
  AND id = ANY(@ids::uuid[]);
