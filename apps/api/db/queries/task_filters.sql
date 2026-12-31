-- name: ListTasksFilteredByDue :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: ListTasksFilteredByDueBefore :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: ListTasksFilteredByPosition :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: ListTasksFilteredByPositionBefore :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: ListTasksFilteredNewest :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.created_at, t.id) < (@bound_at::timestamptz, @bound_id::uuid)
    ORDER BY t.created_at DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.created_at DESC, t.id DESC;

-- name: ListTasksFilteredNewestAfter :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.created_at, t.id) > (@bound_at::timestamptz, @bound_id::uuid)
    ORDER BY t.created_at, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.created_at, t.id;

-- name: ListTasksFilteredByTitle :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (lower(t.title), t.id) > (@after_title::text, @after_id::uuid)
    ORDER BY lower(t.title), t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY lower(t.title), t.id;

-- name: ListTasksFilteredByTitleBefore :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (lower(t.title), t.id) < (@before_title::text, @before_id::uuid)
    ORDER BY lower(t.title) DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY lower(t.title) DESC, t.id DESC;

-- name: ListTasksFilteredByUpdated :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.updated_at, t.id) < (@bound_at::timestamptz, @bound_id::uuid)
    ORDER BY t.updated_at DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.updated_at DESC, t.id DESC;

-- name: ListTasksFilteredByUpdatedAfter :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.updated_at, t.id) > (@bound_at::timestamptz, @bound_id::uuid)
    ORDER BY t.updated_at, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.updated_at, t.id;

-- name: ListTasksFilteredByPriority :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.priority_rank, t.id) > (@after_priority::smallint, @after_id::uuid)
    ORDER BY t.priority_rank, t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.priority_rank, t.id;

-- name: ListTasksFilteredByPriorityBefore :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (t.priority_rank, t.id) < (@before_priority::smallint, @before_id::uuid)
    ORDER BY t.priority_rank DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.priority_rank DESC, t.id DESC;

-- name: ListTasksFilteredByStatus :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (task_status_rank(t.status), t.id) > (@after_status_rank::smallint, @after_id::uuid)
    ORDER BY task_status_rank(t.status), t.id
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY task_status_rank(t.status), t.id;

-- name: ListTasksFilteredByStatusBefore :many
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
      AND t.deleted_at IS NULL
      AND (CASE WHEN @by_parent::boolean THEN t.parent_task_id = sqlc.narg(parent_id)::uuid AND NOT (t.archived_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tasks pa WHERE pa.tenant_id = t.tenant_id AND pa.id = sqlc.narg(parent_id)::uuid AND pa.archived_at IS NOT NULL)) ELSE t.parent_task_id IS NULL END)
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT (@open_work::boolean AND EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active'))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND (task_status_rank(t.status), t.id) < (@before_status_rank::smallint, @before_id::uuid)
    ORDER BY task_status_rank(t.status) DESC, t.id DESC
    LIMIT @row_limit
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY task_status_rank(t.status) DESC, t.id DESC;

-- name: ListTasksInRange :many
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
      AND t.deleted_at IS NULL
      AND NOT (NOT @include_subtasks::boolean AND t.parent_task_id IS NOT NULL)
      AND t.status = ANY(@statuses::text[])
      AND task_is_open(t.status)
      AND t.archived_at IS NULL
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_date IS NOT NULL
      AND t.due_sort >= @range_from::date
      AND coalesce(t.start_date, t.due_date) <= @range_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: ListTasksInRangeBefore :many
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
      AND t.deleted_at IS NULL
      AND NOT (NOT @include_subtasks::boolean AND t.parent_task_id IS NOT NULL)
      AND t.status = ANY(@statuses::text[])
      AND task_is_open(t.status)
      AND t.archived_at IS NULL
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND t.division_id = @division_id
      AND NOT (@by_kpi::boolean AND t.kpi_id IS DISTINCT FROM sqlc.narg(kpi_id)::uuid)
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@no_project::boolean AND t.project_id IS NOT NULL)
      AND NOT (@by_standalone::boolean AND NOT ((t.kpi_id IS NULL AND t.project_id IS NULL) = @standalone::boolean))
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_date IS NOT NULL
      AND t.due_sort >= @range_from::date
      AND coalesce(t.start_date, t.due_date) <= @range_to::date
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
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

-- name: TaskTitleSortKey :one
SELECT lower(t.title)::text AS title_key
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
  AND t.division_id = @division_id;

-- name: FollowedTaskIDsInDivision :many
SELECT tf.task_id
FROM task_followers tf
CROSS JOIN LATERAL (
    SELECT 1 FROM tasks t
    WHERE t.tenant_id = tf.tenant_id AND t.id = tf.task_id AND t.division_id = @division_id AND t.deleted_at IS NULL
      AND t.parent_task_id IS NULL
    LIMIT 1
) t
WHERE tf.tenant_id = @tenant_id AND tf.user_id = @user_id AND tf.muted_at IS NULL
ORDER BY tf.task_id DESC
LIMIT @cap;

-- name: TaskParentRefs :many
SELECT p.id, p.number, d.task_prefix, p.title, p.division_id, p.created_by
FROM tasks p
JOIN divisions d ON d.tenant_id = p.tenant_id AND d.id = p.division_id
WHERE p.tenant_id = @tenant_id AND p.id = ANY(@ids::uuid[]) AND p.deleted_at IS NULL;
