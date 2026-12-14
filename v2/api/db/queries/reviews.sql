-- reviews queries (wave 4, PLAN phase 3: review gate, Q4 routing, J-S5 J-S6 J-V1 J-V2 J-M3).
-- Owner: reviews agent. Tenant rules: sqlc.yaml (WHERE tenant_id = $n first, no OR, no block comments).
-- Lock order everywhere: task row (FOR UPDATE) before its review row.

-- Task row for submit/decide, with the CURRENT assignee role (routing input). Only t is locked.
-- name: ReviewLockTask :one
SELECT t.id, t.division_id, t.kpi_id, t.project_id, t.status, t.assignee_id, t.version, t.created_by,
       t.completed_at, u.role AS assignee_role
FROM tasks t
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR UPDATE OF t;

-- Designated reviewers (Q4 rule 1): reviewer role on the task's objective (via its KPI) or
-- project, active users only. Bounded (Review.reviewers maxItems 50).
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

-- Current active supervisors of a division (Q4 rule 2). The routing excludes at most two ids
-- (assignee, submitter), so three rows are enough to know whether the pool is non-empty.
-- name: ReviewDivisionSupervisors :many
SELECT ds.user_id
FROM division_supervisors ds
JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id AND u.deactivated_at IS NULL AND u.role = 'supervisor'
WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id
ORDER BY ds.user_id
LIMIT 3;

-- Active users of a role (managers / admins pools, Q4 rules 3-4); index users_tenant_role_idx.
-- name: ReviewUsersWithRole :many
SELECT id
FROM users
WHERE tenant_id = @tenant_id AND role = @role AND deactivated_at IS NULL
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

-- Snapshot of the designated reviewers (append-only).
-- name: InsertReviewReviewers :exec
INSERT INTO review_reviewers (tenant_id, review_id, user_id)
SELECT @tenant_id::uuid, @review_id::uuid, x.user_id
FROM unnest(@user_ids::uuid[]) AS x(user_id);

-- Task status change by the review gate (the caller holds ReviewLockTask). completed_at is set
-- only for done (tasks CHECK). Zero rows = stale version.
-- name: ReviewSetTaskStatus :one
UPDATE tasks
SET status = @status,
    completed_at = CASE WHEN @status::text = 'done' THEN now() ELSE NULL END,
    version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND version = @version AND deleted_at IS NULL
RETURNING version;

-- First decision wins (shared queues): the decider locks the row and re-reads its status.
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

-- One review with task context (getReview, decide pre-read). Hidden when the task is deleted.
-- name: GetReviewDetail :one
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.title AS task_title, t.due_date AS task_due_date, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.role AS assignee_role,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM reviews r
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id AND r.id = @id;

-- J-S6 review history of one task, newest first, bounded (TaskDetail.reviews).
-- name: ListTaskReviews :many
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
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

-- Review queue (J-V1, J-M3): pending reviews the caller is currently eligible for, oldest first.
-- Three disjoint, index-backed branches (a review sits in exactly one pool): designated
-- (review_reviewers_user_idx), division supervisors (reviews_pending_division_idx, one ordered
-- index walk per supervised division, merged; pass the caller's divisions or an empty array), managers/admins (reviews_pending_pool_idx;
-- pass 'managers', 'admins' or '' for none). The caller's own work is never listed.
-- name: ListPendingReviews :many
WITH drive AS MATERIALIZED (
    -- Designated reviews can be found from either side: the user's
    -- review_reviewers rows (review_reviewers_user_idx + PK probe), else the
    -- tenant's pending assigned_reviewers queue (reviews_pending_pool_idx, in
    -- keyset order, + review_reviewers PK probe). Two capped index-only counts
    -- pick the smaller side, so the cost follows min(user's designations,
    -- pending queue): a user with no designations reads nothing, a user with
    -- thousands of decided designations does not walk them all when the queue
    -- is short, and a short designation list is not hidden behind a long queue.
    -- The queue count stops one past the designation count, so the gate
    -- itself costs O(min) index-only entries. Both sides past the cap: drive
    -- from the queue (ordered, stops at LIMIT).
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
                                     LIMIT 10000) c) n
), ids AS (
    -- Designated reviews, driven by the user's review_reviewers rows with a
    -- per-row PK probe (LATERAL keeps the drive side fixed).
    (SELECT r.id
     FROM review_reviewers rr
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id
           AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
           AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
         OFFSET 0) r
     WHERE (SELECT by_user FROM drive)
       AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
    UNION ALL
    -- Designated reviews, driven by the pending queue with a per-row PK probe.
    -- OFFSET 0 keeps EXISTS a per-row subplan (no join pull-up).
    (SELECT r.id
     FROM reviews r
     WHERE NOT (SELECT by_user FROM drive)
       AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
       AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM unnest(@division_ids::uuid[]) AS sd(division_id)
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'division_supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
           AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
         ORDER BY r.submitted_at, r.id
         LIMIT @row_limit) dv
     ORDER BY dv.submitted_at, dv.id
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
       AND (r.submitted_at, r.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at, r.id
     LIMIT @row_limit)
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.title AS task_title, t.due_date AS task_due_date, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.role AS assignee_role,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.submitted_at, r.id
LIMIT @row_limit;

-- name: ListPendingReviewsBefore :many
WITH drive AS MATERIALIZED (
    -- Designated reviews can be found from either side: the user's
    -- review_reviewers rows (review_reviewers_user_idx + PK probe), else the
    -- tenant's pending assigned_reviewers queue (reviews_pending_pool_idx, in
    -- keyset order, + review_reviewers PK probe). Two capped index-only counts
    -- pick the smaller side, so the cost follows min(user's designations,
    -- pending queue): a user with no designations reads nothing, a user with
    -- thousands of decided designations does not walk them all when the queue
    -- is short, and a short designation list is not hidden behind a long queue.
    -- The queue count stops one past the designation count, so the gate
    -- itself costs O(min) index-only entries. Both sides past the cap: drive
    -- from the queue (ordered, stops at LIMIT).
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
                                     LIMIT 10000) c) n
), ids AS (
    -- Designated reviews, driven by the user's review_reviewers rows with a
    -- per-row PK probe (LATERAL keeps the drive side fixed).
    (SELECT r.id
     FROM review_reviewers rr
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id
           AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
           AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
         OFFSET 0) r
     WHERE (SELECT by_user FROM drive)
       AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id::uuid
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
    UNION ALL
    -- Designated reviews, driven by the pending queue with a per-row PK probe.
    -- OFFSET 0 keeps EXISTS a per-row subplan (no join pull-up).
    (SELECT r.id
     FROM reviews r
     WHERE NOT (SELECT by_user FROM drive)
       AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
       AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM unnest(@division_ids::uuid[]) AS sd(division_id)
     CROSS JOIN LATERAL (
         SELECT r.id, r.submitted_at
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'division_supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
           AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
         ORDER BY r.submitted_at DESC, r.id DESC
         LIMIT @row_limit) dv
     ORDER BY dv.submitted_at DESC, dv.id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
       AND (r.submitted_at, r.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
     ORDER BY r.submitted_at DESC, r.id DESC
     LIMIT @row_limit)
)
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.title AS task_title, t.due_date AS task_due_date, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.role AS assignee_role,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.submitted_at DESC, r.id DESC
LIMIT @row_limit;

-- /me pending_reviews_count (K-UX10): pending reviews the caller can decide, by
-- the same branches as ListPendingReviews (designated via the same drive gate,
-- supervised divisions, managers/admins pool; never the caller's own work; live
-- task only). Each branch and the total are capped at @row_limit (the web shows
-- "99+"), so the cost is bounded by min(designations, queue) + 3 x cap index rows.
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
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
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
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
       AND EXISTS (SELECT 1 FROM review_reviewers rr
                   WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id::uuid
                   OFFSET 0)
     LIMIT @row_limit)
    UNION ALL
    (SELECT dv.id
     FROM unnest(@division_ids::uuid[]) AS sd(division_id)
     CROSS JOIN LATERAL (
         SELECT r.id
         FROM reviews r
         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'division_supervisors'
           AND r.division_id = sd.division_id
           AND r.status = 'pending'
           AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
           AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
         LIMIT @row_limit) dv
     LIMIT @row_limit)
    UNION ALL
    (SELECT r.id
     FROM reviews r
     WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = @role_pool::text
       AND r.status = 'pending'
       AND r.assignee_id <> @user_id::uuid AND r.submitted_by <> @user_id::uuid
       AND r.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
     LIMIT @row_limit)
)
SELECT count(*)::int AS n
FROM (SELECT 1
      FROM ids
      JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
      JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
      WHERE r.tenant_id = @tenant_id
      LIMIT @row_limit) c;

-- Reviews the caller decided, newest decision first (reviews_decided_by_idx). The live-task
-- check sits inside the keyset scan so LIMIT counts only rows that are returned (a deleted
-- task must not end paging early).
-- name: ListDecidedReviews :many
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.title AS task_title, t.due_date AS task_due_date, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.role AS assignee_role,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM (SELECT x.id
      FROM reviews x
      WHERE x.tenant_id = @tenant_id AND x.decided_by = @user_id::uuid
        AND x.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
        AND (x.decided_at, x.id) < (@boundary_at::timestamptz, @boundary_id::uuid)
        AND EXISTS (SELECT 1 FROM tasks xt
                    WHERE xt.tenant_id = x.tenant_id AND xt.id = x.task_id AND xt.deleted_at IS NULL)
      ORDER BY x.decided_at DESC, x.id DESC
      LIMIT @row_limit) ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.decided_at DESC, r.id DESC
LIMIT @row_limit;

-- name: ListDecidedReviewsBefore :many
SELECT r.id, r.task_id, r.division_id, r.submission_no, r.assignee_id, r.submitted_by, r.submitted_at,
       r.reviewer_pool, r.status, r.notes, r.submit_notes, r.decided_by, r.decided_at,
       su.display_name AS submitter_name, du.display_name AS decider_name,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids,
       ARRAY(SELECT ru.display_name FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::text[] AS reviewer_names,
       t.title AS task_title, t.due_date AS task_due_date, t.kpi_id, t.project_id, t.assignee_id AS task_assignee_id,
       d.name AS division_name, k.name AS kpi_name, k.objective_id, o.name AS objective_name, p.name AS project_name, p.status AS project_status,
       au.display_name AS assignee_name, au.role AS assignee_role,
       o.year AS kpi_objective_year, (k.deleted_at IS NULL AND o.deleted_at IS NULL) AS kpi_objective_live
FROM (SELECT x.id
      FROM reviews x
      WHERE x.tenant_id = @tenant_id AND x.decided_by = @user_id::uuid
        AND x.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
        AND (x.decided_at, x.id) > (@boundary_at::timestamptz, @boundary_id::uuid)
        AND EXISTS (SELECT 1 FROM tasks xt
                    WHERE xt.tenant_id = x.tenant_id AND xt.id = x.task_id AND xt.deleted_at IS NULL)
      ORDER BY x.decided_at, x.id
      LIMIT @row_limit) ids
JOIN reviews r ON r.tenant_id = @tenant_id AND r.id = ids.id
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users au ON au.tenant_id = t.tenant_id AND au.id = t.assignee_id
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
LEFT JOIN users du ON du.tenant_id = r.tenant_id AND du.id = r.decided_by
WHERE r.tenant_id = @tenant_id
ORDER BY r.decided_at, r.id
LIMIT @row_limit;

-- Year of the objective above a task's KPI (decideReview approve: past-year KPI → admin only).
-- No rows when the KPI or its objective is deleted.
-- name: ReviewKpiObjectiveYear :one
SELECT o.year
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @kpi_id AND k.deleted_at IS NULL;
