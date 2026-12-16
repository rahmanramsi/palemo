-- name: UserHasReviewerRole :one
WITH drive AS MATERIALIZED (
    SELECT n.n < 10000 AND n.n < (SELECT count(*) FROM (SELECT 1 FROM reviews r
                                                         WHERE r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers'
                                                           AND r.status = 'pending'
                                                         ORDER BY r.submitted_at
                                                         LIMIT n.n + 1) c) AS by_user
    FROM (SELECT count(*) AS n FROM (SELECT 1 FROM review_reviewers rr
                                     WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id
                                     LIMIT 10000) c) n
)
SELECT EXISTS (
    SELECT 1
    FROM project_people pp
    JOIN projects p ON p.tenant_id = pp.tenant_id AND p.id = pp.project_id
    WHERE pp.tenant_id = @tenant_id AND pp.user_id = @user_id AND pp.role = 'reviewer'
      AND p.deleted_at IS NULL
    UNION ALL
    SELECT 1
    FROM objective_people op
    JOIN objectives o ON o.tenant_id = op.tenant_id AND o.id = op.objective_id
    WHERE op.tenant_id = @tenant_id AND op.user_id = @user_id AND op.role = 'reviewer'
      AND o.deleted_at IS NULL
    UNION ALL
    SELECT 1
    FROM task_reviewers tr
    JOIN tasks t ON t.tenant_id = tr.tenant_id AND t.id = tr.task_id
    WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id
      AND t.deleted_at IS NULL AND t.status NOT IN ('done', 'rejected', 'cancelled')
    UNION ALL
    SELECT 1
    FROM task_reviewers tr
    JOIN reviews r ON r.tenant_id = tr.tenant_id AND r.task_id = tr.task_id AND r.status = 'pending'
    WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id
    UNION ALL
    SELECT 1
    FROM review_reviewers rr
    CROSS JOIN LATERAL (
        SELECT 1 FROM reviews r
        WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id AND r.status = 'pending'
        OFFSET 0) r
    WHERE (SELECT by_user FROM drive)
      AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id
    UNION ALL
    SELECT 1
    FROM reviews r
    WHERE NOT (SELECT by_user FROM drive)
      AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
      AND EXISTS (SELECT 1 FROM review_reviewers rr
                  WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id
                  OFFSET 0)
)::boolean AS has_reviewer_role;
