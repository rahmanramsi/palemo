-- /me review_tasks (AUTHZ-3): the caller can have a review queue through a
-- designated-reviewer role (project_people / objective_people role 'reviewer'
-- on a live project/objective) or a pending review that lists them in
-- review_reviewers. One EXISTS, short-circuits on the first row; the role
-- branches are backed by the (tenant_id, user_id ...) index of their table. Only run by
-- the Me view when the role rule alone is false (not per request).
-- name: UserHasReviewerRole :one
WITH drive AS MATERIALIZED (
    -- Pick the cheaper side for the pending-designation branch, as in
    -- ListPendingReviews: the user's lifetime review_reviewers rows, else the
    -- tenant's pending assigned_reviewers queue. Capped index-only counts (the
    -- queue count stops one past the designation count) keep the cost at
    -- O(min(designations, pending queue)); a user with thousands of decided
    -- designations no longer probes each one on every /me.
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
    -- Pending designation, driven by the user's review_reviewers rows ...
    SELECT 1
    FROM review_reviewers rr
    CROSS JOIN LATERAL (
        SELECT 1 FROM reviews r
        WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id AND r.status = 'pending'
        OFFSET 0) r
    WHERE (SELECT by_user FROM drive)
      AND rr.tenant_id = @tenant_id AND rr.user_id = @user_id
    UNION ALL
    -- ... else by the pending designated queue (review_reviewers rows exist only
    -- for reviewer_pool 'assigned_reviewers') with a review_reviewers PK probe.
    SELECT 1
    FROM reviews r
    WHERE NOT (SELECT by_user FROM drive)
      AND r.tenant_id = @tenant_id AND r.reviewer_pool = 'assigned_reviewers' AND r.status = 'pending'
      AND EXISTS (SELECT 1 FROM review_reviewers rr
                  WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id AND rr.user_id = @user_id
                  OFFSET 0)
)::boolean AS has_reviewer_role;
