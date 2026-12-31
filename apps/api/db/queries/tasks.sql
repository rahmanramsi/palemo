-- name: GetTask :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- name: ListTasksByDue :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND (t.due_sort, t.id) > (@after_due::date, @after_id::uuid)
    ORDER BY t.due_sort, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND (t.due_sort, t.id) < (@before_due::date, @before_id::uuid)
    ORDER BY t.due_sort DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: ListTasksByDueFiltered :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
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
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: ListTasksByDueFilteredBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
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
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: ListKpiTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.kpi_id = @kpi_id
  AND t.deleted_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.division_id = @division_id
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
ORDER BY t.position, t.id
LIMIT @row_limit;

-- name: ListKpiTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.kpi_id = @kpi_id
  AND t.deleted_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.division_id = @division_id
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- name: ListProjectTasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.project_id = @project_id
  AND t.deleted_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.division_id = @division_id
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
ORDER BY t.position, t.id
LIMIT @row_limit;

-- name: ListProjectTasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.project_id = @project_id
  AND t.deleted_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.division_id = @division_id
  AND NOT (sqlc.narg(assignee_id)::uuid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
  AND t.status = coalesce(sqlc.narg(status)::text, t.status)
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
ORDER BY t.position DESC, t.id DESC
LIMIT @row_limit;

-- name: SearchTasksByDue :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.division_id = @division_id
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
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
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort, t.id;

-- name: SearchTasksByDueBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.division_id = @division_id
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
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
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.due_sort DESC, t.id DESC;

-- name: SearchTasksByPosition :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND (t.position, t.id) > (@after_position::integer, @after_id::uuid)
    ORDER BY t.position, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.position, t.id;

-- name: SearchTasksByPositionBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       t.division_name, t.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM (
    SELECT t.id, t.tenant_id, t.division_id, t.due_sort, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority, t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version, t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.attachment_count, t.number, t.parent_task_id, d.name AS division_name, d.task_prefix
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.id = ANY(@match_ids::uuid[])
      AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND (t.position, t.id) < (@before_position::integer, @before_id::uuid)
    ORDER BY t.position DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.position DESC, t.id DESC;

-- name: TaskSearchIDs :one
SELECT task_search_ids(@q::text, @cap::integer)::uuid[] AS ids
FROM tenants
WHERE id = @tenant_id;

-- name: TaskKeyInDivision :one
SELECT (d.task_prefix = @task_prefix::text)::boolean AS prefix_match,
       coalesce((SELECT t.id FROM tasks t
                 WHERE t.tenant_id = d.tenant_id AND t.division_id = d.id AND t.number = @number::bigint AND t.deleted_at IS NULL),
                '00000000-0000-0000-0000-000000000000'::uuid)::uuid AS task_id
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = @division_id AND d.deleted_at IS NULL;

-- name: LockTask :one
SELECT id, division_id, kpi_id, project_id, title, description, status, priority, assignee_id,
       start_date, due_date, position, version, created_by, review_required, review_required_by, parent_task_id, archived_with_parent, board_column_id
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
    FROM division_members dm
    JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
    WHERE dm.tenant_id = @tenant_id AND dm.user_id = @user_id AND dm.division_id = @division_id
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
                   priority, start_date, due_date, position, created_by, review_required, review_required_by,
                   status, completed_at, board_column_id, number, parent_task_id)
VALUES (@tenant_id, @division_id, sqlc.narg(kpi_id), sqlc.narg(project_id), @title, sqlc.narg(description),
        sqlc.narg(assignee_id), @priority, sqlc.narg(start_date), sqlc.narg(due_date), @position, @created_by,
        @review_required, sqlc.narg(review_required_by),
        @status, CASE WHEN @status::text = 'done' THEN now() END, sqlc.narg(board_column_id), @number, sqlc.narg(parent_task_id))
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
    review_required = @review_required,
    review_required_by = sqlc.narg(review_required_by),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;

-- name: SoftDeleteTask :one
UPDATE tasks
SET deleted_at = now(),
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING id;

-- name: DeletedTaskScope :one
SELECT division_id, parent_task_id
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id;

-- name: LockDeletedTask :one
SELECT id, division_id, kpi_id, project_id, parent_task_id, status, version, created_by, deleted_at, archived_at, archived_by
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- name: TaskDeleteEvent :one
SELECT a.actor_id, a.after
FROM audit_events a
WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id AND a.action = 'task.delete'
  AND a.created_at = @deleted_at
ORDER BY a.id DESC
LIMIT 1;

-- name: RestoreDeletedTask :one
UPDATE tasks
SET deleted_at = NULL,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NOT NULL
RETURNING version;

-- name: ReattachReleasedSubtasks :many
WITH old AS (
    SELECT s.id,
           EXISTS (SELECT 1 FROM audit_events u
                   WHERE u.tenant_id = s.tenant_id AND u.entity_type = 'task' AND u.entity_id = s.id AND u.action = 'task.unarchive'
                     AND u.actor_id = @actor_id::uuid AND u.created_at = @released_at AND u.after ->> 'with_parent' = 'true')
               AND s.archived_at IS NULL AS rearchive
    FROM tasks s
    WHERE s.tenant_id = @tenant_id AND s.division_id = @division_id AND s.parent_task_id IS NULL
      AND s.id IN (SELECT a.entity_id
                   FROM audit_events a
                   WHERE a.tenant_id = @tenant_id AND a.actor_id = @actor_id::uuid AND a.created_at = @released_at
                     AND a.entity_type = 'task' AND a.action = 'task.parent'
                     AND a.before ->> 'parent_task_id' = (@parent_id::uuid)::text)
      AND NOT EXISTS (SELECT 1 FROM audit_events l
                      WHERE l.tenant_id = s.tenant_id AND l.entity_type = 'task' AND l.entity_id = s.id AND l.action = 'task.parent'
                        AND l.created_at > @released_at)
      AND s.kpi_id IS NOT DISTINCT FROM sqlc.narg(kpi_id)::uuid
      AND s.project_id IS NOT DISTINCT FROM sqlc.narg(project_id)::uuid
      AND NOT EXISTS (SELECT 1 FROM tasks c WHERE c.tenant_id = s.tenant_id AND c.parent_task_id = s.id AND c.deleted_at IS NULL)
    ORDER BY s.id
    FOR UPDATE OF s
)
UPDATE tasks t
SET parent_task_id = @parent_id::uuid,
    archived_at = CASE WHEN old.rearchive THEN sqlc.narg(archived_at)::timestamptz ELSE t.archived_at END,
    archived_by = CASE WHEN old.rearchive THEN sqlc.narg(archived_by)::uuid ELSE t.archived_by END,
    archived_with_parent = old.rearchive,
    version = CASE WHEN t.deleted_at IS NULL THEN t.version + 1 ELSE t.version END
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id
RETURNING t.id, old.rearchive::boolean AS rearchived, t.version, (t.deleted_at IS NOT NULL)::boolean AS deleted;

-- name: ListSubtasks :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.parent_task_id = @parent_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.status = ANY(@statuses::text[])
  AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa
                                                      WHERE pa.tenant_id = t.tenant_id AND pa.id = @parent_id AND pa.archived_at IS NOT NULL))
  AND (t.number, t.id) > (@after_number::bigint, @after_id::uuid)
ORDER BY t.number, t.id
LIMIT @row_limit;

-- name: ListSubtasksBefore :many
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.title, t.description, t.status, t.priority,
       t.priority_rank, t.assignee_id, t.start_date, t.due_date, t.position, t.completed_at, t.version,
       t.created_by, t.created_at, t.updated_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, t.number, t.parent_task_id,
       d.name AS division_name, d.task_prefix, k.name AS kpi_name, k.objective_id, o.name AS objective_name,
       p.name AS project_name, p.status AS project_status, u.display_name AS assignee_name, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       (k.id IS NOT NULL AND k.deleted_at IS NULL AND o.deleted_at IS NULL)::boolean AS kpi_live,
       k.division_id AS kpi_division_id, k.pic_id AS kpi_pic_id, o.year AS kpi_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id ORDER BY kp.user_id LIMIT 10)::uuid[] AS kpi_pic_ids,
       t.attachment_count
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.parent_task_id = @parent_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.status = ANY(@statuses::text[])
  AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa
                                                      WHERE pa.tenant_id = t.tenant_id AND pa.id = @parent_id AND pa.archived_at IS NOT NULL))
  AND (t.number, t.id) < (@before_number::bigint, @before_id::uuid)
ORDER BY t.number DESC, t.id DESC
LIMIT @row_limit;

-- name: SubtaskProgress :many
SELECT s.parent_task_id::uuid AS task_id,
       (count(*) FILTER (WHERE s.status = 'done' AND NOT (s.archived_at IS NOT NULL AND pa.archived_at IS NULL)))::integer AS done,
       (count(*) FILTER (WHERE s.status IS DISTINCT FROM 'rejected' AND NOT (s.archived_at IS NOT NULL AND pa.archived_at IS NULL)))::integer AS total,
       count(*)::integer AS all_subtasks
FROM tasks s
JOIN tasks pa ON pa.tenant_id = s.tenant_id AND pa.id = s.parent_task_id
WHERE s.tenant_id = @tenant_id
  AND s.parent_task_id = ANY(@ids::uuid[])
  AND s.deleted_at IS NULL
GROUP BY s.parent_task_id;

-- name: TaskParentForSubtask :one
SELECT t.id, t.division_id, t.parent_task_id, t.kpi_id, t.project_id, t.created_by, (t.archived_at IS NOT NULL)::boolean AS archived,
       EXISTS (SELECT 1 FROM tasks c
               WHERE c.tenant_id = t.tenant_id AND c.parent_task_id = t.id AND c.deleted_at IS NULL)::boolean AS has_subtasks
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR SHARE OF t;

-- name: TaskHasSubtasks :one
SELECT EXISTS (SELECT 1 FROM tasks c
               WHERE c.tenant_id = @tenant_id AND c.parent_task_id = @id AND c.deleted_at IS NULL)::boolean AS has_subtasks;

-- name: TaskSetParent :one
UPDATE tasks
SET parent_task_id = sqlc.narg(parent_task_id),
    archived_at = CASE WHEN archived_with_parent THEN NULL ELSE archived_at END,
    archived_by = CASE WHEN archived_with_parent THEN NULL ELSE archived_by END,
    archived_with_parent = false
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id;

-- name: LatestTaskUpdateEvent :one
SELECT a.actor_id, a.created_at, a.before, a.after
FROM audit_events a
WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id AND a.action = 'task.update'
ORDER BY a.created_at DESC, a.id DESC
LIMIT 1;

-- name: SubtasksUnchangedSinceMove :many
SELECT s.id, a.before
FROM tasks s
JOIN audit_events a ON a.tenant_id = s.tenant_id AND a.entity_type = 'task' AND a.entity_id = s.id
WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL
  AND a.action = 'task.update' AND a.actor_id = @actor_id AND a.created_at = @moved_at
  AND a.after ->> 'parent_task_id' = s.parent_task_id::text
  AND a.after ->> 'version' = s.version::text
ORDER BY s.id
FOR UPDATE OF s;

-- name: CascadeSubtaskContext :many
WITH old AS (
    SELECT s.id, s.kpi_id, s.project_id, s.version, s.board_column_id
    FROM tasks s
    WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL
    ORDER BY s.id
    FOR UPDATE
)
UPDATE tasks t
SET kpi_id = sqlc.narg(kpi_id),
    project_id = sqlc.narg(project_id),
    version = t.version + 1
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id
  AND NOT (t.kpi_id IS NOT DISTINCT FROM sqlc.narg(kpi_id)::uuid AND t.project_id IS NOT DISTINCT FROM sqlc.narg(project_id)::uuid)
RETURNING t.id, old.kpi_id AS before_kpi_id, old.project_id AS before_project_id, old.version AS before_version,
          old.board_column_id AS before_board_column_id, t.version,
          t.division_id, t.assignee_id,
          EXISTS (SELECT 1 FROM reviews r WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.status = 'pending')::boolean AS has_pending_review;

-- name: RestoreTaskBoardColumns :many
WITH wanted AS (
    SELECT unnest(@task_ids::uuid[]) AS task_id, unnest(@column_ids::uuid[]) AS column_id
)
UPDATE tasks t
SET board_column_id = c.id
FROM wanted w
JOIN project_board_columns c ON c.tenant_id = @tenant_id AND c.id = w.column_id
WHERE t.tenant_id = @tenant_id AND t.id = w.task_id AND t.deleted_at IS NULL
  AND c.project_id = t.project_id AND c.category = t.status
RETURNING t.id;

-- name: TaskStatusBeforeOwnMoveToDone :one
SELECT coalesce(m.before ->> 'status', '')::text AS status
FROM audit_events m
WHERE m.tenant_id = @tenant_id AND m.entity_type = 'task' AND m.entity_id = @task_id AND m.action = 'task.move'
  AND m.actor_id = @actor_id
  AND m.after ->> 'status' = 'done'
  AND m.after ->> 'version' = (@version::integer)::text
  AND NOT EXISTS (
      SELECT 1
      FROM audit_events a
      WHERE a.tenant_id = m.tenant_id AND a.entity_type = 'task' AND a.entity_id = m.entity_id
        AND a.id > m.id AND a.created_at <> m.created_at
  )
  AND NOT EXISTS (
      SELECT 1
      FROM reviews r
      WHERE r.tenant_id = m.tenant_id AND r.task_id = m.entity_id AND r.decided_at >= m.created_at AND r.decided_by IS NOT NULL
  )
ORDER BY m.id DESC
LIMIT 1;

-- name: TaskCallerWasPicSinceReviewRequired :one
SELECT EXISTS (
    SELECT 1
    FROM audit_events a
    WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id AND a.action = 'task.update'
      AND a.before -> 'assignee_ids' @> to_jsonb(@user_id::text)
      AND a.created_at >= coalesce((
          SELECT max(o.created_at)
          FROM audit_events o
          WHERE o.tenant_id = a.tenant_id AND o.entity_type = 'task' AND o.entity_id = a.entity_id AND o.action = 'task.update'
            AND o.after ->> 'review_required' = 'true'
      ), '-infinity')
)::boolean;

-- name: ReleaseSubtasks :many
WITH old AS (
    SELECT s.id, s.archived_with_parent, s.version
    FROM tasks s
    WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL
    ORDER BY s.id
    FOR UPDATE
)
UPDATE tasks t
SET parent_task_id = NULL,
    archived_at = CASE WHEN old.archived_with_parent THEN NULL ELSE t.archived_at END,
    archived_by = CASE WHEN old.archived_with_parent THEN NULL ELSE t.archived_by END,
    archived_with_parent = false,
    version = t.version + 1
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id
RETURNING t.id, old.archived_with_parent AS was_archived_with_parent, old.version AS before_version, t.version;

-- name: ArchiveSubtasksWithParent :many
WITH old AS (
    SELECT s.id
    FROM tasks s
    WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL AND s.archived_at IS NULL
    ORDER BY s.id
    FOR UPDATE
)
UPDATE tasks t
SET archived_at = now(),
    archived_by = @actor_id::uuid,
    archived_with_parent = true,
    version = t.version + 1
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id AND t.archived_at IS NULL
RETURNING t.id, t.version;

-- name: UnarchiveSubtasksOfParent :many
WITH old AS (
    SELECT s.id
    FROM tasks s
    WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL AND s.archived_with_parent
      AND NOT EXISTS (SELECT 1 FROM tasks p
                      WHERE p.tenant_id = @tenant_id AND p.id = @parent_id AND p.archived_at IS NOT NULL)
    ORDER BY s.id
    FOR UPDATE
)
UPDATE tasks t
SET archived_at = NULL,
    archived_by = NULL,
    archived_with_parent = false,
    version = t.version + 1
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id AND t.archived_with_parent
RETURNING t.id, t.version;

-- name: RearchiveSubtasksOfParent :many
WITH old AS (
    SELECT s.id
    FROM tasks s
    JOIN audit_events a ON a.tenant_id = s.tenant_id AND a.entity_type = 'task' AND a.entity_id = s.id
    WHERE s.tenant_id = @tenant_id AND s.parent_task_id = @parent_id AND s.deleted_at IS NULL AND s.archived_at IS NULL
      AND a.action = 'task.unarchive' AND a.actor_id = @actor_id::uuid AND a.created_at = @unarchived_at
      AND a.after ->> 'with_parent' = 'true'
      AND a.after ->> 'version' = s.version::text
    ORDER BY s.id
    FOR UPDATE OF s
)
UPDATE tasks t
SET archived_at = @archived_at::timestamptz,
    archived_by = @archived_by::uuid,
    archived_with_parent = true,
    version = t.version + 1
FROM old
WHERE t.tenant_id = @tenant_id AND t.id = old.id AND t.archived_at IS NULL
RETURNING t.id, t.version;

-- name: TaskSubtaskParentRef :one
SELECT t.division_id, t.created_by
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- name: TaskParentSummary :one
SELECT t.id, t.number, d.task_prefix, t.title, t.division_id, t.created_by
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;
