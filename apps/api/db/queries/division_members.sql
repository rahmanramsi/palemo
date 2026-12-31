-- name: ReleasePendingReviewsOfMember :many
SELECT r.id, r.task_id, r.reviewer_pool, r.submitted_by, r.submitted_at
FROM reviews r
WHERE r.tenant_id = @tenant_id
  AND r.division_id = @division_id
  AND r.status = 'pending'
  AND (r.submitted_at, r.id) > (@after_submitted_at::timestamptz, @after_id::uuid)
  AND r.id IN (
      SELECT rr.review_id
      FROM review_reviewers rr
      WHERE rr.tenant_id = @tenant_id AND rr.user_id = @user_id
      UNION
      SELECT pr.id
      FROM task_reviewers tr
      JOIN reviews pr ON pr.tenant_id = tr.tenant_id AND pr.task_id = tr.task_id
           AND pr.status = 'pending' AND pr.reviewer_pool = 'task_reviewers'
      WHERE tr.tenant_id = @tenant_id AND tr.user_id = @user_id AND pr.division_id = @division_id
      UNION
      SELECT sr.id
      FROM reviews sr
      WHERE sr.tenant_id = @tenant_id AND sr.division_id = @division_id
        AND sr.status = 'pending' AND sr.reviewer_pool = 'supervisors' AND @was_supervisor::boolean)
ORDER BY r.submitted_at, r.id
LIMIT 1000
FOR UPDATE OF r;

-- name: ReleaseTaskPrimaryAssignee :many
UPDATE tasks t
SET assignee_id = (SELECT ta.user_id
                   FROM task_assignees ta
                   WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND ta.user_id <> @user_id::uuid
                   ORDER BY ta.position, ta.user_id
                   LIMIT 1),
    version = t.version + 1
WHERE t.tenant_id = @tenant_id
  AND t.id IN (SELECT pa.task_id
               FROM task_assignees pa
               WHERE pa.tenant_id = @tenant_id AND pa.user_id = @user_id::uuid AND pa.is_primary)
  AND t.division_id = @division_id
  AND t.assignee_id = @user_id::uuid
  AND t.deleted_at IS NULL
RETURNING t.id, t.assignee_id;

-- name: ReleaseTaskSecondaryAssignees :many
DELETE FROM task_assignees ta
USING tasks t
WHERE ta.tenant_id = @tenant_id
  AND t.tenant_id = ta.tenant_id
  AND t.id = ta.task_id
  AND t.division_id = @division_id
  AND ta.user_id = @user_id
RETURNING ta.task_id;

-- name: KeepFormerTaskAssignees :execrows
INSERT INTO task_former_assignees (tenant_id, task_id, user_id, removed_by)
SELECT ta.tenant_id, ta.task_id, ta.user_id, sqlc.narg(removed_by)::uuid
FROM task_assignees ta
JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
WHERE ta.tenant_id = @tenant_id AND t.division_id = @division_id AND ta.user_id = @user_id
  AND t.project_id IS NOT NULL AND t.deleted_at IS NULL
  AND task_earns_project_points(t.status, t.review_required, t.tenant_id, t.id, t.parent_task_id)
ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;

-- name: KeepFormerKpiPics :execrows
INSERT INTO kpi_former_pics (tenant_id, kpi_id, user_id, removed_by)
SELECT kp.tenant_id, kp.kpi_id, kp.user_id, sqlc.narg(removed_by)::uuid
FROM kpi_pics kp
JOIN kpis k ON k.tenant_id = kp.tenant_id AND k.id = kp.kpi_id
WHERE kp.tenant_id = @tenant_id AND k.division_id = @division_id AND kp.user_id = @user_id
ON CONFLICT (tenant_id, kpi_id, user_id) DO NOTHING;

-- name: ReleaseKpiPrimaryPic :many
UPDATE kpis k
SET pic_id = (SELECT kp.user_id
              FROM kpi_pics kp
              WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id AND kp.user_id <> @user_id::uuid
              ORDER BY kp.position, kp.user_id
              LIMIT 1),
    version = k.version + 1
WHERE k.tenant_id = @tenant_id
  AND k.division_id = @division_id
  AND k.pic_id = @user_id::uuid
  AND k.deleted_at IS NULL
RETURNING k.id, k.pic_id;

-- name: ReleaseKpiSecondaryPics :many
DELETE FROM kpi_pics kp
USING kpis k
WHERE kp.tenant_id = @tenant_id
  AND k.tenant_id = kp.tenant_id
  AND k.id = kp.kpi_id
  AND k.division_id = @division_id
  AND kp.user_id = @user_id
RETURNING kp.kpi_id;

-- name: ReleaseTaskReviewers :many
DELETE FROM task_reviewers tr
USING tasks t
WHERE tr.tenant_id = @tenant_id
  AND t.tenant_id = tr.tenant_id
  AND t.id = tr.task_id
  AND t.division_id = @division_id
  AND tr.user_id = @user_id
RETURNING tr.task_id;

-- name: ReleaseTeamMembers :many
DELETE FROM team_members
WHERE tenant_id = @tenant_id
  AND division_id = @division_id
  AND user_id = @user_id
RETURNING team_id;

-- name: ReleaseObjectivePeople :many
DELETE FROM objective_people op
USING objectives o
WHERE op.tenant_id = @tenant_id
  AND o.tenant_id = op.tenant_id
  AND o.id = op.objective_id
  AND o.division_id = @division_id
  AND op.user_id = @user_id
RETURNING op.objective_id, op.role;

-- name: ReleaseProjectPeople :many
DELETE FROM project_people pp
USING projects p
WHERE pp.tenant_id = @tenant_id
  AND p.tenant_id = pp.tenant_id
  AND p.id = pp.project_id
  AND p.division_id = @division_id
  AND pp.user_id = @user_id
RETURNING pp.project_id, pp.role, pp.is_pic;

-- name: ReleaseRerouteInputs :many
SELECT t.id, t.kpi_id, t.project_id, t.assignee_id,
       u.tenant_role AS assignee_tenant_role, dm.role AS assignee_division_role,
       ARRAY(SELECT ta.user_id FROM task_assignees ta
             WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id
             ORDER BY ta.is_primary DESC, ta.position, ta.user_id
             LIMIT 10)::uuid[] AS pic_ids,
       ARRAY(SELECT tr.user_id FROM task_reviewers tr
             WHERE tr.tenant_id = t.tenant_id AND tr.task_id = t.id
             ORDER BY tr.position, tr.user_id
             LIMIT 5)::uuid[] AS reviewer_ids,
       ARRAY(SELECT x.user_id
             FROM (
                 SELECT op.user_id
                 FROM kpis k
                 JOIN objectives ob ON ob.tenant_id = k.tenant_id AND ob.id = k.objective_id AND ob.deleted_at IS NULL
                 JOIN objective_people op ON op.tenant_id = ob.tenant_id AND op.objective_id = ob.id AND op.role = 'reviewer'
                 JOIN users ou ON ou.tenant_id = op.tenant_id AND ou.id = op.user_id AND ou.deactivated_at IS NULL
                 WHERE k.tenant_id = t.tenant_id AND k.id = t.kpi_id AND k.deleted_at IS NULL
                 UNION
                 SELECT pp.user_id
                 FROM project_people pp
                 JOIN projects pj ON pj.tenant_id = pp.tenant_id AND pj.id = pp.project_id AND pj.deleted_at IS NULL
                 JOIN users pu ON pu.tenant_id = pp.tenant_id AND pu.id = pp.user_id AND pu.deactivated_at IS NULL
                 WHERE pp.tenant_id = t.tenant_id AND pp.project_id = t.project_id AND pp.role = 'reviewer'
             ) x
             ORDER BY x.user_id
             LIMIT 50)::uuid[] AS designated_ids
FROM tasks t
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members dm ON dm.tenant_id = t.tenant_id AND dm.division_id = t.division_id AND dm.user_id = t.assignee_id
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.id = ANY(@task_ids::uuid[])
  AND t.deleted_at IS NULL
ORDER BY t.id
LIMIT 1000;

-- name: ReleaseAddReviewReviewers :exec
INSERT INTO review_reviewers (tenant_id, review_id, user_id)
SELECT @tenant_id::uuid, i.review_id, x.user_id
FROM unnest(@review_ids::uuid[]) WITH ORDINALITY AS i(review_id, n)
JOIN unnest(@user_ids::uuid[]) WITH ORDINALITY AS x(user_id, n) ON x.n = i.n
JOIN reviews r ON r.tenant_id = @tenant_id::uuid AND r.id = i.review_id
     AND r.division_id = @division_id::uuid AND r.status = 'pending'
ON CONFLICT (tenant_id, review_id, user_id) DO NOTHING;

-- name: ReleaseSetReviewPools :many
UPDATE reviews r
SET reviewer_pool = x.pool
FROM unnest(@review_ids::uuid[]) WITH ORDINALITY AS i(review_id, n)
JOIN unnest(@pools::text[]) WITH ORDINALITY AS x(pool, n) ON x.n = i.n
WHERE r.tenant_id = @tenant_id
  AND r.division_id = @division_id
  AND r.id = i.review_id
  AND r.status = 'pending'
  AND r.reviewer_pool <> x.pool
RETURNING r.id;
