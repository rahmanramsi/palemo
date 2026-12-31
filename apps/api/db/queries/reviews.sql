-- name: ReviewLockTask :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.status, t.assignee_id, t.version, t.created_by,
       t.completed_at, u.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       t.revision_requested_at, t.board_column_id, t.board_rank, t.archived_at, t.archived_by
FROM tasks t
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR UPDATE OF t;

-- name: ReviewDesignatedReviewers :many
SELECT DISTINCT x.user_id
FROM (
    SELECT op.user_id
    FROM kpis k
    JOIN objectives ob ON ob.tenant_id = k.tenant_id AND ob.id = k.objective_id AND ob.deleted_at IS NULL
    JOIN objective_people op ON op.tenant_id = ob.tenant_id AND op.objective_id = ob.id AND op.role = 'reviewer'
    JOIN users u ON u.tenant_id = op.tenant_id AND u.id = op.user_id AND u.deactivated_at IS NULL
    WHERE k.tenant_id = @tenant_id AND k.id = sqlc.narg(kpi_id)::uuid AND k.deleted_at IS NULL
    UNION
    SELECT pp.user_id
    FROM project_people pp
    JOIN projects pj ON pj.tenant_id = pp.tenant_id AND pj.id = pp.project_id AND pj.deleted_at IS NULL
    JOIN users u ON u.tenant_id = pp.tenant_id AND u.id = pp.user_id AND u.deactivated_at IS NULL
    WHERE pp.tenant_id = @tenant_id AND pp.project_id = sqlc.narg(project_id)::uuid AND pp.role = 'reviewer'
) x
ORDER BY x.user_id
LIMIT 50;

-- name: ReviewDivisionSupervisors :many
SELECT dm.user_id
FROM division_members dm
JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id AND u.deactivated_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id AND dm.role = 'supervisor'
ORDER BY dm.user_id
LIMIT 3;

-- name: ReviewUsersWithRole :many
SELECT id
FROM users
WHERE tenant_id = @tenant_id AND tenant_role = @tenant_role::text AND deactivated_at IS NULL
ORDER BY id
LIMIT 3;

-- name: ReviewNextSubmissionNo :one
SELECT (coalesce(max(submission_no), 0) + 1)::integer AS next_no
FROM reviews
WHERE tenant_id = @tenant_id AND task_id = @task_id;

-- name: InsertReview :one
INSERT INTO reviews (tenant_id, task_id, division_id, submission_no, assignee_id, submitted_by,
                     reviewer_pool, submit_notes)
VALUES (@tenant_id, @task_id, @division_id, @submission_no, @assignee_id, @submitted_by,
        @reviewer_pool, sqlc.narg(submit_notes))
RETURNING id;

-- name: InsertReviewReviewers :exec
INSERT INTO review_reviewers (tenant_id, review_id, user_id)
SELECT @tenant_id::uuid, @review_id::uuid, x.user_id
FROM unnest(@user_ids::uuid[]) AS x(user_id);

-- name: ReviewSetTaskStatus :one
UPDATE tasks
SET status = @status,
    completed_at = CASE WHEN @status::text = 'done' THEN now() ELSE NULL END,
    revision_requested_at = CASE WHEN @revision_requested::boolean THEN now()
                                 WHEN @status::text IN ('review', 'done') THEN NULL
                                 ELSE revision_requested_at END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- name: LockReview :one
SELECT status
FROM reviews
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- name: IsDesignatedReviewer :one
SELECT EXISTS (
    SELECT 1 FROM review_reviewers
    WHERE tenant_id = @tenant_id AND review_id = @review_id AND user_id = @user_id
)::boolean AS ok;

-- name: DecideReview :one
UPDATE reviews
SET status = @status,
    notes = sqlc.narg(notes),
    decided_by = @decided_by,
    decided_at = now()
WHERE tenant_id = @tenant_id AND id = @id AND status = 'pending'
RETURNING id;

-- name: UndoReviewDecision :one
UPDATE reviews
SET status = 'pending',
    notes = NULL,
    decided_by = NULL,
    decided_at = NULL
WHERE tenant_id = @tenant_id AND id = @id AND decided_by = @decided_by::uuid
  AND status IN ('approved', 'revision_requested', 'rejected')
RETURNING id;

-- name: ReviewDecisionTaskEvent :one
SELECT a.before, a.after, a.created_at,
       EXISTS (SELECT 1 FROM audit_events o
               WHERE o.tenant_id = a.tenant_id AND o.entity_type = 'task' AND o.entity_id = a.entity_id
                 AND o.action IN ('task.reorder', 'task.column') AND o.actor_id IS DISTINCT FROM a.actor_id
                 AND o.id > a.id AND o.created_at > a.created_at - interval '1 minute')::boolean AS placed_by_other
FROM audit_events a
WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id::uuid
  AND a.action = 'task.review_decision' AND a.actor_id = @actor_id::uuid
  AND a.before -> 'restore' ->> 'review_id' = (@review_id::uuid)::text
ORDER BY a.created_at DESC, a.id DESC
LIMIT 1;

-- name: UndoReviewTaskStatus :one
UPDATE tasks t
SET status = @status,
    completed_at = sqlc.narg(completed_at)::timestamptz,
    revision_requested_at = sqlc.narg(revision_requested_at)::timestamptz,
    board_column_id = CASE WHEN t.status = @status::text AND @keep_place::boolean THEN t.board_column_id
                           ELSE (SELECT c.id FROM project_board_columns c
                                 WHERE c.tenant_id = t.tenant_id AND c.project_id = t.project_id
                                   AND c.id = sqlc.narg(board_column_id)::uuid AND c.category = @status::text) END,
    board_rank = @board_rank,
    archived_at = CASE WHEN t.archived_at IS NULL THEN sqlc.narg(archived_at)::timestamptz ELSE t.archived_at END,
    archived_by = CASE WHEN t.archived_at IS NULL THEN sqlc.narg(archived_by)::uuid ELSE t.archived_by END,
    version = t.version + 1
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.version = @version AND t.deleted_at IS NULL
RETURNING t.version;

-- name: BoardRankTaken :one
SELECT EXISTS (
    SELECT 1 FROM tasks
    WHERE tenant_id = @tenant_id AND board_rank = @board_rank AND id <> @exclude_id
)::boolean AS taken;

-- name: WithdrawPendingReview :one
UPDATE reviews
SET status = 'withdrawn',
    decided_at = now()
WHERE tenant_id = @tenant_id AND task_id = @task_id AND status = 'pending'
RETURNING id, submission_no;

-- name: GetReviewDetail :one
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.number AS task_number, t.priority AS task_priority, d.task_prefix, t.title AS task_title, t.due_date AS task_due_date, (t.description IS NOT NULL AND btrim(t.description) <> '')::boolean AS task_has_description, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id ORDER BY ta.user_id LIMIT 10)::uuid[] AS task_pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr WHERE tr.tenant_id = t.tenant_id AND tr.task_id = t.id ORDER BY tr.user_id LIMIT 5)::uuid[] AS task_reviewer_ids,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM reviews r
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id AND r.id = @id;

-- name: ListTaskReviews :many
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM reviews r
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
LEFT JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
WHERE r.tenant_id = @tenant_id AND r.task_id = @task_id
ORDER BY r.submission_no DESC
LIMIT 100;

-- name: ListPendingReviews :many
WITH drive AS MATERIALIZED (
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
                                     LIMIT 10000) c) n
), ids AS (
    (SELECT r.id
     FROM review_reviewers rr
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id
           AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
           AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
         OFFSET 0) r
     WHERE (SELECT by_user FROM drive)
       AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE NOT (SELECT by_user FROM drive)
       AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM (SELECT @division_id::uuid AS division_id WHERE @supervises::boolean) AS sd
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
           AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
         ORDER BY r.submitted_at, r.id
         LIMIT @row_limit) dv
     ORDER BY dv.submitted_at, dv.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM task_reviewers tr
     JOIN reviews r ON r.tenant_id = tr.tenant_id AND r.task_id = tr.task_id
     WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id::uuid
       AND r.reviewer_pool = 'task_reviewers' AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.number AS task_number, t.priority AS task_priority, d.task_prefix, t.title AS task_title, t.due_date AS task_due_date, (t.description IS NOT NULL AND btrim(t.description) <> '')::boolean AS task_has_description, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id ORDER BY ta.user_id LIMIT 10)::uuid[] AS task_pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr WHERE tr.tenant_id = t.tenant_id AND tr.task_id = t.id ORDER BY tr.user_id LIMIT 5)::uuid[] AS task_reviewer_ids,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.submitted_at, r.id
LIMIT @row_limit;

-- name: ListPendingReviewsBefore :many
WITH drive AS MATERIALIZED (
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
                                     LIMIT 10000) c) n
), ids AS (
    (SELECT r.id
     FROM review_reviewers rr
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id
           AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
           AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
         OFFSET 0) r
     WHERE (SELECT by_user FROM drive)
       AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE NOT (SELECT by_user FROM drive)
       AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM (SELECT @division_id::uuid AS division_id WHERE @supervises::boolean) AS sd
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
           AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
         ORDER BY r.submitted_at DESC, r.id DESC
         LIMIT @row_limit) dv
     ORDER BY dv.submitted_at DESC, dv.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM task_reviewers tr
     JOIN reviews r ON r.tenant_id = tr.tenant_id AND r.task_id = tr.task_id
     WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id::uuid
       AND r.reviewer_pool = 'task_reviewers' AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.number AS task_number, t.priority AS task_priority, d.task_prefix, t.title AS task_title, t.due_date AS task_due_date, (t.description IS NOT NULL AND btrim(t.description) <> '')::boolean AS task_has_description, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id ORDER BY ta.user_id LIMIT 10)::uuid[] AS task_pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr WHERE tr.tenant_id = t.tenant_id AND tr.task_id = t.id ORDER BY tr.user_id LIMIT 5)::uuid[] AS task_reviewer_ids,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.submitted_at DESC, r.id DESC
LIMIT @row_limit;

-- name: CountPendingReviews :one
WITH drive AS MATERIALIZED (
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
                                     LIMIT 10000) c) n
), ids AS (
    (SELECT r.id
     FROM review_reviewers rr
     CROSS JOIN LATERAL (
         SELECT r.id
         FROM reviews r
         WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id
           AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
         OFFSET 0) r
     WHERE (SELECT by_user FROM drive)
       AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE NOT (SELECT by_user FROM drive)
       AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM (SELECT @division_id::uuid AS division_id WHERE @supervises::boolean) AS sd
     CROSS JOIN LATERAL (
         SELECT r.id
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
           AND r.division_id = @division_id
         LIMIT @row_limit) dv
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM task_reviewers tr
     JOIN reviews r ON r.tenant_id = tr.tenant_id AND r.task_id = tr.task_id
     WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id::uuid
       AND r.reviewer_pool = 'task_reviewers' AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
       AND r.division_id = @division_id
     LIMIT @row_limit)
)
SELECT count(*)::int AS n
FROM (SELECT 1
      FROM ids
      JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
      JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
      WHERE r.tenant_id = @tenant_id
      LIMIT @row_limit) c;

-- name: ListOtherDivisionsWithPendingReview :many
WITH waiting AS (
    SELECT r.division_id, r.task_id
    FROM divisions sd
    CROSS JOIN LATERAL (
        SELECT r.division_id, r.task_id
        FROM reviews r
        JOIN tasks st ON st.tenant_id = r.tenant_id AND st.id = r.task_id AND st.deleted_at IS NULL
        WHERE r.tenant_id = sd.tenant_id AND r.reviewer_pool = 'supervisors' AND r.status = 'pending'
          AND r.division_id = sd.id
          AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
          AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
        LIMIT 1) r
    WHERE sd.tenant_id = @tenant_id AND sd.id = ANY(@supervised_division_ids::uuid[])
    UNION ALL
    SELECT r.division_id, r.task_id
    FROM task_reviewers tr
    JOIN reviews r ON r.tenant_id = tr.tenant_id AND r.task_id = tr.task_id
    WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id::uuid
      AND r.reviewer_pool = 'task_reviewers' AND r.status = 'pending'
      AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
    UNION ALL
    SELECT r.division_id, r.task_id
    FROM reviews r
    WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
      AND EXISTS (SELECT 1 FROM review_reviewers rr
                  WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid)
      AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
    UNION ALL
    SELECT r.division_id, r.task_id
    FROM reviews r
    WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text AND r.status = 'pending'
      AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM task_assignees xa WHERE xa.tenant_id = r.tenant_id AND xa.task_id = r.task_id AND xa.user_id = @user_id::uuid)
)
SELECT d.id
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.deleted_at IS NULL AND d.archived_at IS NULL AND d.id <> @active_division_id::uuid
  AND NOT (NOT @sees_all_divisions::boolean AND d.id <> ALL(@member_division_ids::uuid[]))
  AND EXISTS (SELECT 1
              FROM waiting w
              JOIN tasks t ON t.tenant_id = d.tenant_id AND t.id = w.task_id AND t.deleted_at IS NULL
              WHERE w.division_id = d.id)
ORDER BY d.id
LIMIT @row_limit;

-- name: ListDecidedReviews :many
WITH r AS MATERIALIZED (
    SELECT x.tenant_id, x.id, x.task_id, x.division_id, x.submission_no, x.assignee_id, x.submitted_by, x.submitted_at,
           x.reviewer_pool, x.status, x.notes, x.submit_notes, x.decided_by, x.decided_at,
           t.number, t.priority, t.title, t.due_date, t.description, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
           t.division_id AS task_division_id
    FROM reviews x
    JOIN LATERAL (SELECT xt.number, xt.priority, xt.title, xt.due_date, xt.description, xt.kpi_id, xt.project_id, xt.assignee_id, xt.division_id
                  FROM tasks xt
                  WHERE xt.tenant_id = x.tenant_id AND xt.id = x.task_id AND xt.deleted_at IS NULL
                  LIMIT 1) t ON true
    WHERE x.tenant_id = @tenant_id AND x.decided_by = @user_id::uuid
      AND x.division_id = @division_id
      AND (x.decided_at, x.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
    ORDER BY x.decided_at DESC, x.id DESC
    LIMIT @row_limit
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             CROSS JOIN LATERAL (SELECT u.id, u.display_name FROM users u
                                 WHERE u.tenant_id = rr.tenant_id AND u.id = rr.user_id LIMIT 1) ru
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             CROSS JOIN LATERAL (SELECT u.id, u.display_name FROM users u
                                 WHERE u.tenant_id = rr.tenant_id AND u.id = rr.user_id LIMIT 1) ru
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       r.number AS task_number, r.priority AS task_priority, d.task_prefix, r.title AS task_title, r.due_date AS task_due_date, (r.description IS NOT NULL AND btrim(r.description) <> '')::boolean AS task_has_description, r.kpi_id, r.project_id, r.task_assignee_id,
       d.name AS division_name, ko.kpi_name, ko.objective_id, ko.objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = r.tenant_id AND ta.task_id = r.task_id ORDER BY ta.user_id LIMIT 10)::uuid[] AS task_pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr WHERE tr.tenant_id = r.tenant_id AND tr.task_id = r.task_id ORDER BY tr.user_id LIMIT 5)::uuid[] AS task_reviewer_ids,
       ko.objective_year AS kpi_objective_year, (ko.kpi_deleted_at IS NULL AND ko.objective_deleted_at IS NULL) AS kpi_objective_live
FROM r
JOIN divisions d ON d.tenant_id = r.tenant_id AND d.id = r.task_division_id
CROSS JOIN LATERAL (SELECT k.name AS kpi_name, k.objective_id, k.deleted_at AS kpi_deleted_at,
                           o.name AS objective_name, o.year AS objective_year, o.deleted_at AS objective_deleted_at
                    FROM (SELECT 1) one
                    LEFT JOIN kpis k ON k.tenant_id = r.tenant_id AND k.id = r.kpi_id
                    LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
                    LIMIT 1) ko
LEFT JOIN projects p ON p.tenant_id = r.tenant_id AND p.id = r.project_id
LEFT JOIN users au ON au.tenant_id = r.tenant_id AND au.id = r.task_assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = r.tenant_id AND adm.division_id = r.task_division_id AND adm.user_id = r.task_assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
ORDER BY r.decided_at DESC, r.id DESC
LIMIT @row_limit;

-- name: ListDecidedReviewsBefore :many
WITH r AS MATERIALIZED (
    SELECT x.tenant_id, x.id, x.task_id, x.division_id, x.submission_no, x.assignee_id, x.submitted_by, x.submitted_at,
           x.reviewer_pool, x.status, x.notes, x.submit_notes, x.decided_by, x.decided_at,
           t.number, t.priority, t.title, t.due_date, t.description, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
           t.division_id AS task_division_id
    FROM reviews x
    JOIN LATERAL (SELECT xt.number, xt.priority, xt.title, xt.due_date, xt.description, xt.kpi_id, xt.project_id, xt.assignee_id, xt.division_id
                  FROM tasks xt
                  WHERE xt.tenant_id = x.tenant_id AND xt.id = x.task_id AND xt.deleted_at IS NULL
                  LIMIT 1) t ON true
    WHERE x.tenant_id = @tenant_id AND x.decided_by = @user_id::uuid
      AND x.division_id = @division_id
      AND (x.decided_at, x.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
    ORDER BY x.decided_at, x.id
    LIMIT @row_limit
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             CROSS JOIN LATERAL (SELECT u.id, u.display_name FROM users u
                                 WHERE u.tenant_id = rr.tenant_id AND u.id = rr.user_id LIMIT 1) ru
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM (SELECT x.tenant_id, x.user_id FROM review_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.review_id = r.id AND r.reviewer_pool <> 'task_reviewers'
                   UNION ALL
                   SELECT x.tenant_id, x.user_id FROM task_reviewers x
                   WHERE x.tenant_id = r.tenant_id AND x.task_id = r.task_id AND r.reviewer_pool = 'task_reviewers') rr
             CROSS JOIN LATERAL (SELECT u.id, u.display_name FROM users u
                                 WHERE u.tenant_id = rr.tenant_id AND u.id = rr.user_id LIMIT 1) ru
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       r.number AS task_number, r.priority AS task_priority, d.task_prefix, r.title AS task_title, r.due_date AS task_due_date, (r.description IS NOT NULL AND btrim(r.description) <> '')::boolean AS task_has_description, r.kpi_id, r.project_id, r.task_assignee_id,
       d.name AS division_name, ko.kpi_name, ko.objective_id, ko.objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.tenant_role AS assignee_tenant_role, adm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = r.tenant_id AND ta.task_id = r.task_id ORDER BY ta.user_id LIMIT 10)::uuid[] AS task_pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr WHERE tr.tenant_id = r.tenant_id AND tr.task_id = r.task_id ORDER BY tr.user_id LIMIT 5)::uuid[] AS task_reviewer_ids,
       ko.objective_year AS kpi_objective_year, (ko.kpi_deleted_at IS NULL AND ko.objective_deleted_at IS NULL) AS kpi_objective_live
FROM r
JOIN divisions d ON d.tenant_id = r.tenant_id AND d.id = r.task_division_id
CROSS JOIN LATERAL (SELECT k.name AS kpi_name, k.objective_id, k.deleted_at AS kpi_deleted_at,
                           o.name AS objective_name, o.year AS objective_year, o.deleted_at AS objective_deleted_at
                    FROM (SELECT 1) one
                    LEFT JOIN kpis k ON k.tenant_id = r.tenant_id AND k.id = r.kpi_id
                    LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
                    LIMIT 1) ko
LEFT JOIN projects p ON p.tenant_id = r.tenant_id AND p.id = r.project_id
LEFT JOIN users au ON au.tenant_id = r.tenant_id AND au.id = r.task_assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = r.tenant_id AND adm.division_id = r.task_division_id AND adm.user_id = r.task_assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
ORDER BY r.decided_at, r.id
LIMIT @row_limit;

-- name: ReviewKpiObjectiveYear :one
SELECT o.year
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @kpi_id AND k.deleted_at IS NULL;

-- name: LatestReviewStatus :one
SELECT status
FROM reviews
WHERE tenant_id = @tenant_id AND task_id = @task_id
ORDER BY submission_no DESC
LIMIT 1;

-- name: ApprovedWorkChanged :one
SELECT EXISTS (
    SELECT 1
    FROM (
        SELECT r.decided_at
        FROM reviews r
        WHERE r.tenant_id = @tenant_id AND r.task_id = @task_id
        ORDER BY r.submission_no DESC
        LIMIT 1
    ) approved
    CROSS JOIN unnest(ARRAY['title', 'description_sha256', 'assignee_ids', 'project_id', 'kpi_id']) AS field(name)
    CROSS JOIN LATERAL (
        SELECT a.before -> field.name AS value
        FROM audit_events a
        WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id AND a.action = 'task.update'
          AND a.created_at > approved.decided_at AND jsonb_exists(a.after, field.name)
        ORDER BY a.created_at, a.id
        LIMIT 1
    ) was
    CROSS JOIN LATERAL (
        SELECT a.after -> field.name AS value
        FROM audit_events a
        WHERE a.tenant_id = @tenant_id AND a.entity_type = 'task' AND a.entity_id = @task_id AND a.action = 'task.update'
          AND a.created_at > approved.decided_at AND jsonb_exists(a.after, field.name)
        ORDER BY a.created_at DESC, a.id DESC
        LIMIT 1
    ) is_now
    WHERE was.value IS DISTINCT FROM is_now.value
)::boolean;

-- name: ReviewBoardNeighbors :many
SELECT id, board_rank
FROM tasks
WHERE tenant_id = @tenant_id AND division_id = @division_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL
LIMIT 2;
