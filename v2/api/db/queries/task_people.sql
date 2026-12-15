-- name: TaskAssigneesFor :many
SELECT ta.task_id, ta.user_id, u.display_name, u.role, ta.is_primary
FROM task_assignees ta
JOIN users u ON u.tenant_id = ta.tenant_id AND u.id = ta.user_id
WHERE ta.tenant_id = @tenant_id
  AND ta.task_id = ANY(@task_ids::uuid[])
ORDER BY ta.task_id, ta.is_primary DESC, ta.position, u.display_name, ta.user_id
LIMIT 1100;

-- name: TaskAssigneeIDs :one
SELECT ARRAY(SELECT ta.user_id FROM task_assignees ta
             WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id
             ORDER BY ta.is_primary DESC, ta.position, ta.user_id
             LIMIT 10)::uuid[] AS user_ids
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id;

-- name: DeleteTaskSecondaryAssignees :many
DELETE FROM task_assignees
WHERE tenant_id = @tenant_id
  AND task_id = @task_id
  AND NOT is_primary
RETURNING user_id;

-- name: InsertTaskSecondaryAssignees :execrows
INSERT INTO task_assignees (tenant_id, task_id, user_id, is_primary, position)
SELECT @tenant_id::uuid, t.id, x.user_id, false, (array_position(@user_ids::uuid[], x.user_id) - 1)::smallint
FROM tasks t
CROSS JOIN unnest(@user_ids::uuid[]) AS x(user_id)
WHERE t.tenant_id = @tenant_id
  AND t.id = @task_id
  AND t.assignee_id IS NOT NULL
  AND x.user_id <> t.assignee_id
ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;

-- name: TaskUsersInDivision :many
SELECT u.id
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.id = ANY(@user_ids::uuid[])
  AND u.id IN (
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams tt ON tt.tenant_id = tm.tenant_id AND tt.id = tm.team_id AND tt.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND tt.division_id = @division_id AND tm.user_id = ANY(@user_ids::uuid[])
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      JOIN users s ON s.tenant_id = ds.tenant_id AND s.id = ds.user_id AND s.role = 'supervisor'
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id AND ds.user_id = ANY(@user_ids::uuid[]));

-- name: TaskReviewerIDs :many
SELECT tr.user_id
FROM task_reviewers tr
WHERE tr.tenant_id = @tenant_id
  AND tr.task_id = @task_id
ORDER BY tr.position, tr.user_id
LIMIT 5;

-- name: DeleteTaskReviewers :many
DELETE FROM task_reviewers
WHERE tenant_id = @tenant_id
  AND task_id = @task_id
RETURNING user_id;

-- name: InsertTaskReviewers :execrows
INSERT INTO task_reviewers (tenant_id, task_id, user_id, position)
SELECT @tenant_id::uuid, @task_id::uuid, x.user_id, (array_position(@user_ids::uuid[], x.user_id) - 1)::smallint
FROM unnest(@user_ids::uuid[]) AS x(user_id);

-- name: PeopleByIDs :many
SELECT u.id, u.display_name, u.role
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.id = ANY(@ids::uuid[])
ORDER BY u.display_name, u.id
LIMIT 100;

-- name: PendingReviewForTask :one
SELECT r.id, r.reviewer_pool, r.submitted_by
FROM reviews r
WHERE r.tenant_id = @tenant_id
  AND r.task_id = @task_id
  AND r.status = 'pending'
FOR UPDATE;

-- name: SetPendingReviewPool :execrows
UPDATE reviews
SET reviewer_pool = @reviewer_pool
WHERE tenant_id = @tenant_id
  AND id = @id
  AND status = 'pending';

-- name: InsertReviewReviewersMissing :exec
INSERT INTO review_reviewers (tenant_id, review_id, user_id)
SELECT @tenant_id::uuid, @review_id::uuid, x.user_id
FROM unnest(@user_ids::uuid[]) AS x(user_id)
ON CONFLICT (tenant_id, review_id, user_id) DO NOTHING;

-- name: KpiPicsFor :many
SELECT kp.kpi_id, kp.user_id, u.display_name, u.role, kp.is_primary
FROM kpi_pics kp
JOIN users u ON u.tenant_id = kp.tenant_id AND u.id = kp.user_id
WHERE kp.tenant_id = @tenant_id
  AND kp.kpi_id = ANY(@kpi_ids::uuid[])
ORDER BY kp.kpi_id, kp.is_primary DESC, kp.position, u.display_name, kp.user_id
LIMIT 5100;

-- name: KpiPicIDs :one
SELECT ARRAY(SELECT kp.user_id FROM kpi_pics kp
             WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id
             ORDER BY kp.is_primary DESC, kp.position, kp.user_id
             LIMIT 10)::uuid[] AS user_ids
FROM kpis k
WHERE k.tenant_id = @tenant_id AND k.id = @id;

-- name: IsKpiPic :one
SELECT EXISTS (
    SELECT 1 FROM kpi_pics kp
    WHERE kp.tenant_id = @tenant_id AND kp.kpi_id = @kpi_id AND kp.user_id = @user_id
)::boolean AS ok;

-- name: DeleteKpiSecondaryPics :many
DELETE FROM kpi_pics
WHERE tenant_id = @tenant_id
  AND kpi_id = @kpi_id
  AND NOT is_primary
RETURNING user_id;

-- name: InsertKpiSecondaryPics :execrows
INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, is_primary, position)
SELECT @tenant_id::uuid, k.id, x.user_id, false, (array_position(@user_ids::uuid[], x.user_id) - 1)::smallint
FROM kpis k
CROSS JOIN unnest(@user_ids::uuid[]) AS x(user_id)
WHERE k.tenant_id = @tenant_id
  AND k.id = @kpi_id
  AND k.pic_id IS NOT NULL
  AND x.user_id <> k.pic_id
ON CONFLICT (tenant_id, kpi_id, user_id) DO NOTHING;

-- name: ProjectPicsFor :many
SELECT pp.project_id, pp.user_id, u.display_name, u.role
FROM project_people pp
JOIN users u ON u.tenant_id = pp.tenant_id AND u.id = pp.user_id
WHERE pp.tenant_id = @tenant_id
  AND pp.project_id = ANY(@project_ids::uuid[])
  AND pp.is_pic
ORDER BY pp.project_id, u.display_name, pp.user_id
LIMIT 2000;
