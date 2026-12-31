-- name: ListTasksByRank :many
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
      AND t.parent_task_id IS NULL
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
      AND NOT (@by_column::boolean AND NOT COALESCE(t.board_column_id, @default_column_id::uuid) = @column_id::uuid)
      AND NOT (@by_archived::boolean AND NOT ((t.archived_at IS NOT NULL) = @archived::boolean))
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND (t.board_rank, t.id) > (@after_rank::text, @after_id::uuid)
    ORDER BY t.board_rank, t.id
    LIMIT @row_limit
) t
CROSS JOIN LATERAL (SELECT x.id, x.tenant_id, x.name, x.objective_id, x.division_id, x.pic_id, x.deleted_at FROM (SELECT 1) one LEFT JOIN kpis x ON x.tenant_id = t.tenant_id AND x.id = t.kpi_id LIMIT 1) k
CROSS JOIN LATERAL (SELECT x.name, x.year, x.deleted_at FROM (SELECT 1) one LEFT JOIN objectives x ON x.tenant_id = k.tenant_id AND x.id = k.objective_id LIMIT 1) o
CROSS JOIN LATERAL (SELECT x.name, x.status FROM (SELECT 1) one LEFT JOIN projects x ON x.tenant_id = t.tenant_id AND x.id = t.project_id LIMIT 1) p
CROSS JOIN LATERAL (SELECT x.display_name, x.tenant_role FROM (SELECT 1) one LEFT JOIN users x ON x.tenant_id = t.tenant_id AND x.id = t.assignee_id LIMIT 1) u
CROSS JOIN LATERAL (SELECT x.role FROM (SELECT 1) one LEFT JOIN division_members x ON x.tenant_id = t.tenant_id AND x.division_id = t.division_id AND x.user_id = t.assignee_id LIMIT 1) adm
ORDER BY t.board_rank, t.id;

-- name: ListTasksByRankBefore :many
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
      AND t.parent_task_id IS NULL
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
      AND NOT (@by_column::boolean AND NOT COALESCE(t.board_column_id, @default_column_id::uuid) = @column_id::uuid)
      AND NOT (@by_archived::boolean AND NOT ((t.archived_at IS NOT NULL) = @archived::boolean))
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND NOT (@by_followed::boolean AND NOT EXISTS (SELECT 1 FROM task_followers tf WHERE tf.tenant_id = t.tenant_id AND tf.user_id = sqlc.narg(follower_id)::uuid AND tf.task_id = t.id AND tf.muted_at IS NULL))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND (t.board_rank, t.id) < (@before_rank::text, @before_id::uuid)
    ORDER BY t.board_rank DESC, t.id DESC
    LIMIT @row_limit
) t
CROSS JOIN LATERAL (SELECT x.id, x.tenant_id, x.name, x.objective_id, x.division_id, x.pic_id, x.deleted_at FROM (SELECT 1) one LEFT JOIN kpis x ON x.tenant_id = t.tenant_id AND x.id = t.kpi_id LIMIT 1) k
CROSS JOIN LATERAL (SELECT x.name, x.year, x.deleted_at FROM (SELECT 1) one LEFT JOIN objectives x ON x.tenant_id = k.tenant_id AND x.id = k.objective_id LIMIT 1) o
CROSS JOIN LATERAL (SELECT x.name, x.status FROM (SELECT 1) one LEFT JOIN projects x ON x.tenant_id = t.tenant_id AND x.id = t.project_id LIMIT 1) p
CROSS JOIN LATERAL (SELECT x.display_name, x.tenant_role FROM (SELECT 1) one LEFT JOIN users x ON x.tenant_id = t.tenant_id AND x.id = t.assignee_id LIMIT 1) u
CROSS JOIN LATERAL (SELECT x.role FROM (SELECT 1) one LEFT JOIN division_members x ON x.tenant_id = t.tenant_id AND x.division_id = t.division_id AND x.user_id = t.assignee_id LIMIT 1) adm
ORDER BY t.board_rank DESC, t.id DESC;

-- name: TaskLockBoardRanks :exec
SELECT pg_advisory_xact_lock(hashtextextended('task_board_rank:' || id::text, 0))
FROM tenants
WHERE id = @tenant_id;

-- name: TaskBoardNeighbors :many
SELECT id, board_rank
FROM tasks
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: TaskRankAbove :one
SELECT board_rank
FROM tasks
WHERE tenant_id = @tenant_id AND board_rank > @rank::text AND id <> @exclude_id
ORDER BY board_rank
LIMIT 1;

-- name: TaskRankBelow :one
SELECT board_rank
FROM tasks
WHERE tenant_id = @tenant_id AND board_rank < @rank::text AND id <> @exclude_id
ORDER BY board_rank DESC
LIMIT 1;

-- name: TaskMoveLock :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.status, t.assignee_id, t.version, t.created_by,
       t.completed_at, t.review_required, t.revision_requested_at, (t.status = 'done' AND NOT task_counts_done(t.status, t.review_required, t.tenant_id, t.id))::boolean AS awaiting_approval, t.board_rank, t.board_column_id, t.archived_at, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role
FROM tasks t
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR UPDATE OF t;

-- name: TaskSetRank :exec
UPDATE tasks
SET board_rank = @board_rank
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: TaskSetStatus :one
UPDATE tasks
SET status = @status,
    completed_at = CASE WHEN @status::text <> 'done' THEN NULL
                        WHEN status = 'done' THEN completed_at
                        ELSE now() END,
    revision_requested_at = CASE WHEN @status::text IN ('review', 'done') THEN NULL ELSE revision_requested_at END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- name: TaskCallerInProject :one
SELECT EXISTS (
    SELECT 1 FROM project_people pp
    WHERE pp.tenant_id = @tenant_id AND pp.project_id = @project_id AND pp.user_id = @user_id
    UNION ALL
    SELECT 1 FROM projects pj
    WHERE pj.tenant_id = @tenant_id AND pj.id = @project_id AND pj.created_by = @user_id AND pj.deleted_at IS NULL
)::boolean AS ok;

-- name: TaskCallerProjects :many
SELECT DISTINCT x.project_id
FROM (
    SELECT pp.project_id FROM project_people pp
    WHERE pp.tenant_id = @tenant_id AND pp.user_id = @user_id AND pp.project_id = ANY(@project_ids::uuid[])
    UNION ALL
    SELECT pj.id FROM projects pj
    WHERE pj.tenant_id = @tenant_id AND pj.created_by = @user_id AND pj.id = ANY(@project_ids::uuid[])
) x;

-- name: TaskReviewRequiredBy :one
SELECT review_required_by
FROM tasks
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: UpdateReviewSubmitNotes :one
UPDATE reviews
SET submit_notes = sqlc.narg(submit_notes)
WHERE tenant_id = @tenant_id AND id = @id AND status = 'pending'
RETURNING id;
