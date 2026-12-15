-- name: GetTask :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id)::integer AS checklist_total,
       (SELECT count(*) FROM checklist_items c WHERE c.tenant_id = t.tenant_id AND c.task_id = t.id AND c.is_done)::integer AS checklist_done
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- name: ListMyTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
  AND t.deleted_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review', 'revision')
  AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.due_sort, t.priority_rank, t.id) > (@after_due::date, @after_rank::smallint, @after_id::uuid)
ORDER BY t.due_sort, t.priority_rank, t.id
LIMIT @row_limit;

-- name: ListMyClosedTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
  AND t.deleted_at IS NULL
  AND t.status IN ('done', 'rejected')
  AND NOT (@by_ids::boolean AND NOT (t.id = ANY(@match_ids::uuid[])))
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.updated_at, t.id) < (@bound_at::timestamptz, @bound_id::uuid)
ORDER BY t.updated_at DESC, t.id DESC
LIMIT @row_limit;

-- name: ListMyClosedTasksAfter :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
  AND t.deleted_at IS NULL
  AND t.status IN ('done', 'rejected')
  AND NOT (@by_ids::boolean AND NOT (t.id = ANY(@match_ids::uuid[])))
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.updated_at, t.id) > (@bound_at::timestamptz, @bound_id::uuid)
ORDER BY t.updated_at, t.id
LIMIT @row_limit;

-- name: ListMyTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
  AND t.deleted_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review', 'revision')
  AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.due_sort, t.priority_rank, t.id) < (@before_due::date, @before_rank::smallint, @before_id::uuid)
ORDER BY t.due_sort DESC, t.priority_rank DESC, t.id DESC
LIMIT @row_limit;

-- name: ListTasksByDue :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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

-- name: ListKpiTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- name: ListProjectTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- name: SearchMyTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at,
       t.division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.role AS assignee_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
      AND t.status IN ('todo', 'in_progress', 'review', 'revision')
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND t.id IN (SELECT ta.task_id FROM task_assignees ta WHERE ta.tenant_id = @tenant_id AND ta.user_id = @assignee_id::uuid)
      AND t.status IN ('todo', 'in_progress', 'review', 'revision')
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND t.due_sort <= @due_to::date
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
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
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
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
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
    ORDER BY t.position DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
ORDER BY t.position DESC, t.id DESC;

-- name: TaskSearchIDs :one
SELECT task_search_ids(@q::text, @cap::integer)::uuid[] AS ids
FROM tenants
WHERE id = @tenant_id;

-- name: LockTask :one
SELECT id, division_id, kpi_id, project_id, title, description, status, priority, assignee_id,
       start_date, due_date, position, version, created_by
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR UPDATE;

-- name: TaskKpiParent :one
SELECT k.id, k.division_id, k.pic_id, o.year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS pic_ids
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL
FOR SHARE OF k;

-- name: TaskProjectParent :one
SELECT id, division_id, status
FROM projects
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
FOR SHARE;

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

-- name: TaskNextKpiPosition :one
SELECT coalesce(max(position) + 1, 0)::integer AS next_position
FROM tasks
WHERE tenant_id = @tenant_id AND kpi_id = @kpi_id AND deleted_at IS NULL;

-- name: TaskNextProjectPosition :one
SELECT coalesce(max(position) + 1, 0)::integer AS next_position
FROM tasks
WHERE tenant_id = @tenant_id AND project_id = @project_id AND deleted_at IS NULL;

-- name: CreateTask :one
INSERT INTO tasks (tenant_id, division_id, kpi_id, project_id, title, description, assignee_id,
                   priority, start_date, due_date, position, created_by)
VALUES (@tenant_id, @division_id, sqlc.narg(kpi_id), sqlc.narg(project_id), @title, sqlc.narg(description),
        sqlc.narg(assignee_id), @priority, sqlc.narg(start_date), sqlc.narg(due_date), @position, @created_by)
RETURNING id;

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

-- name: SoftDeleteTask :one
UPDATE tasks
SET deleted_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;
