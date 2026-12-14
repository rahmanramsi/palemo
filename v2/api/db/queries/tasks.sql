-- tasks queries (owner: tasks domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
-- Generated once from a shell template (shared column list); edit consistently.
-- Every task read joins its context (division, KPI + objective, project, assignee) and the
-- checklist counts as scalar subqueries in the same statement (no N+1; at most 100 rows a page).
-- kpi_live/kpi_division_id/kpi_pic_id/kpi_year: the parent KPI rule of deleteTask (TaskKpiParent:
-- live KPI and objective) for the can_delete flag, from the same joins.
-- Tasks of deleted divisions are hidden. Keyset pages: the *Before variants return DESC order.
-- Visibility (PLAN §2c G2): division_ids NULL = all divisions (admin/manager), otherwise the
-- readable set (possibly narrowed by ?division_id). NULL optional filters match every row.
-- Title search q (000014): word-prefix rule app_prefix_tsquery. Normally candidate ids come from
-- task_search_ids (owner-side GIN, capped) and the Search* queries below drive from them by
-- primary key (id = ANY, a plain qual usable under RLS in custom and generic plans). When the
-- cap is reached (dense term) the filtered keyset queries apply the by_text row filter instead;
-- by_text = false folds away (and short-circuits the InitPlan in generic plans).
-- Overdue (?overdue=true): the due-order filtered/search queries bound due_sort <= @due_to
-- (today − 1 in the organization time zone; 'infinity' = no bound, so NULL due dates stay in
-- unbounded lists) with statuses = the open statuses; a range condition on the due indexes.

-- name: GetTask :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- J-S1 "my tasks": open tasks of one assignee, any division, ordered by due_date (NULLS LAST,
-- compared as 'infinity' via the generated column due_sort, 000009), priority_rank, id; index
-- tasks_assignee_open_idx. due_from/due_to bound due_sort (pass -infinity/infinity for no filter).
-- name: ListMyTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND d.archived_at IS NULL
  AND t.assignee_id = @assignee_id
  AND t.deleted_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review', 'revision')
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.due_sort, t.priority_rank, t.id) > (@after_due::date, @after_rank::smallint, @after_id::uuid)
ORDER BY t.due_sort, t.priority_rank, t.id
LIMIT @row_limit;

-- name: ListMyTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND d.archived_at IS NULL
  AND t.assignee_id = @assignee_id
  AND t.deleted_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review', 'revision')
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.due_sort, t.priority_rank, t.id) < (@before_due::date, @before_rank::smallint, @before_id::uuid)
ORDER BY t.due_sort DESC, t.priority_rank DESC, t.id DESC
LIMIT @row_limit;

-- listTasks without a KPI/project filter: due_sort = coalesce(due_date, 'infinity') (NULLS LAST), id.
-- Page first: the inner query selects at most row_limit tasks (+ the live-division join, so a
-- page is never short) in index order; only that page is joined with its context. No
-- COALESCE/catch-all predicates: under RLS a non-leakproof qual (COALESCE) cannot be an index
-- condition, and catch-alls wreck the row estimates (the planner then joins every task first).
--   ListTasksByDue[InDivisions]          no optional filter: all divisions (admin/manager) or the
--                                        readable set / ?division_id (division_ids);
--   ListTasksByDueFiltered[InDivisions]  ?status/?assignee_id/?standalone: statuses = the wanted
--                                        statuses (all six when absent); by_assignee /
--                                        by_standalone switch the other two filters on.
-- Indexes tasks_due_idx / tasks_division_due_idx on due_sort (migration 000009).
-- name: ListTasksByDue :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: ListTasksByDueInDivisions :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.division_id = ANY(@division_ids::uuid[])
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueInDivisionsBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.division_id = ANY(@division_ids::uuid[])
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: ListTasksByDueFiltered :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueFilteredBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: ListTasksByDueFilteredInDivisions :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.division_id = ANY(@division_ids::uuid[])
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueFilteredInDivisionsBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.deleted_at IS NULL
      AND t.division_id = ANY(@division_ids::uuid[])
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- listTasks?kpi_id=: position, id (index tasks_kpi_position_idx).
-- name: ListKpiTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.kpi_id = @kpi_id
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[t.division_id]))
  AND t.assignee_id IS NOT DISTINCT FROM coalesce(sqlc.narg(assignee_id)::uuid, t.assignee_id)
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
ORDER BY t.position, t.id
LIMIT @row_limit;

-- name: ListKpiTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.kpi_id = @kpi_id
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[t.division_id]))
  AND t.assignee_id IS NOT DISTINCT FROM coalesce(sqlc.narg(assignee_id)::uuid, t.assignee_id)
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- listTasks?project_id=: position, id (index tasks_project_idx).
-- name: ListProjectTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.project_id = @project_id
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[t.division_id]))
  AND t.assignee_id IS NOT DISTINCT FROM coalesce(sqlc.narg(assignee_id)::uuid, t.assignee_id)
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
ORDER BY t.position, t.id
LIMIT @row_limit;

-- name: ListProjectTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.project_id = @project_id
  AND t.deleted_at IS NULL
  AND t.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[t.division_id]))
  AND t.assignee_id IS NOT DISTINCT FROM coalesce(sqlc.narg(assignee_id)::uuid, t.assignee_id)
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- Title search driven by task_search_ids candidates (<= cap rows by primary key, filtered, sorted,
-- one page). Same filters and keysets as the list queries; the optional filters are catch-alls
-- here on purpose: the candidate set, not an ordered index walk, bounds the work.
-- name: SearchMyTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND d.archived_at IS NULL
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.assignee_id = @assignee_id
      AND t.status IN ('todo', 'in_progress', 'review', 'revision')
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND (t.due_sort, t.priority_rank, t.id) > (@after_due::date, @after_rank::smallint, @after_id::uuid)
    ORDER BY t.due_sort, t.priority_rank, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.priority_rank, t.id;

-- name: SearchMyTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND d.archived_at IS NULL
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.assignee_id = @assignee_id
      AND t.status IN ('todo', 'in_progress', 'review', 'revision')
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND (t.due_sort, t.priority_rank, t.id) < (@before_due::date, @before_rank::smallint, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.priority_rank DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.priority_rank DESC, t.id DESC;

-- name: SearchTasksByDue :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND NOT (@by_division::boolean AND NOT t.division_id = ANY(@division_ids::uuid[]))
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: SearchTasksByDueBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND NOT (@by_division::boolean AND NOT t.division_id = ANY(@division_ids::uuid[]))
      AND t.status = ANY(@statuses::text[])
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND NOT (@by_standalone::boolean AND (t.kpi_id IS NULL AND t.project_id IS NULL) <> @standalone::boolean)
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: SearchTasksByPosition :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND NOT (@by_division::boolean AND NOT t.division_id = ANY(@division_ids::uuid[]))
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
    ORDER BY t.position, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.position, t.id;

-- name: SearchTasksByPositionBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, d.name AS division_name
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND NOT (@hide_archived::boolean AND d.archived_at IS NOT NULL)
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND NOT (@by_division::boolean AND NOT t.division_id = ANY(@division_ids::uuid[]))
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@by_assignee::boolean AND t.assignee_id IS DISTINCT FROM sqlc.narg(assignee_id)::uuid)
      AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
    ORDER BY t.position DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.position DESC, t.id DESC;

-- Candidate ids of a title search (GIN via the owner-side function, 000014); tenant from the RLS
-- setting inside the function, and the tenants row scopes the call. At most @cap ids.
-- name: TaskSearchIDs :one
SELECT task_search_ids(@q::text, @cap::integer)::uuid[] AS ids
FROM tenants
WHERE id = @tenant_id;

-- Row lock for update/delete/checklist changes. Zero rows = not found.
-- name: LockTask :one
SELECT id, division_id, kpi_id, project_id, title, description, status, priority, assignee_id,
       start_date, due_date, position, version, created_by
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- Parent KPI of a task (create/update/delete): division, PIC and objective year (past-year rule).
-- FOR SHARE OF k: the KPI cannot be deleted concurrently with adding/moving/removing a task.
-- name: TaskKpiParent :one
SELECT k.id, k.division_id, k.pic_id, o.year
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL
FOR SHARE OF k;

-- Parent project of a task (create/update). FOR SHARE: the project cannot be completed or
-- deleted concurrently with adding the task.
-- name: TaskProjectParent :one
SELECT id, division_id, status
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR SHARE;

-- An assignee must be an active member of the division: a member of one of its teams, or one
-- of its supervisors. FOR SHARE is not needed: a later removal does not unassign tasks.
-- name: TaskAssigneeInDivision :one
SELECT EXISTS (
    SELECT 1
    FROM team_members tm
    JOIN teams tt ON tt.tenant_id = tm.tenant_id AND tt.id = tm.team_id AND tt.deleted_at IS NULL
    JOIN users u ON u.tenant_id = tm.tenant_id AND u.id = tm.user_id AND u.deactivated_at IS NULL
    WHERE tm.tenant_id = @tenant_id AND tm.user_id = @user_id AND tt.division_id = @division_id
    UNION ALL
    SELECT 1
    FROM division_supervisors ds
    JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id AND u.deactivated_at IS NULL AND u.role = 'supervisor'
    WHERE ds.tenant_id = @tenant_id AND ds.user_id = @user_id AND ds.division_id = @division_id
)::boolean AS ok;

-- Next position under a KPI / project (index-only max over the keyset index).
-- name: TaskNextKpiPosition :one
SELECT coalesce(max(position) + 1, 0)::integer AS next_position
FROM tasks
WHERE tenant_id = @tenant_id AND kpi_id = @kpi_id AND deleted_at IS NULL;

-- name: TaskNextProjectPosition :one
SELECT coalesce(max(position) + 1, 0)::integer AS next_position
FROM tasks
WHERE tenant_id = @tenant_id AND project_id = @project_id AND deleted_at IS NULL;

-- The DB enforces num_nonnulls(kpi_id, project_id) <= 1 and that the parent belongs to the
-- same division (composite FKs). priority_rank is generated.
-- name: CreateTask :one
INSERT INTO tasks (tenant_id, division_id, kpi_id, project_id, title, description, assignee_id,
                   priority, start_date, due_date, position, created_by)
VALUES (@tenant_id, @division_id, sqlc.narg(kpi_id), sqlc.narg(project_id), @title, sqlc.narg(description),
        sqlc.narg(assignee_id), @priority, sqlc.narg(start_date), sqlc.narg(due_date), @position, @created_by)
RETURNING id;

-- If-Match update with the merged values (the caller holds LockTask). Zero rows = stale.
-- name: UpdateTask :one
UPDATE tasks
SET kpi_id = sqlc.narg(kpi_id),
    project_id = sqlc.narg(project_id),
    title = @title,
    description = sqlc.narg(description),
    status = @status,
    priority = @priority,
    assignee_id = sqlc.narg(assignee_id),
    start_date = sqlc.narg(start_date),
    due_date = sqlc.narg(due_date),
    position = @position,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;

-- Soft delete (the caller holds LockTask and checked If-Match). Zero rows = stale.
-- name: SoftDeleteTask :one
UPDATE tasks
SET deleted_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;
