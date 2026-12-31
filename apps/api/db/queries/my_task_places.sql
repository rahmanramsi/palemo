-- name: ListTasksByIDs :many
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
      AND t.id = ANY(@ids::uuid[])
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
    LIMIT 400
) t
LEFT JOIN kpis k ON k.tenant_id = t.tenant_id AND k.id = t.kpi_id
LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
LEFT JOIN users u ON u.tenant_id = t.tenant_id AND u.id = t.assignee_id
LEFT JOIN division_members adm ON adm.tenant_id = t.tenant_id AND adm.division_id = t.division_id AND adm.user_id = t.assignee_id
ORDER BY t.board_rank, t.id;

-- name: LockMyTaskPlaces :exec
SELECT pg_advisory_xact_lock(hashtextextended('my_task_places:' || u.id::text || ':' || d.id::text, 0))
FROM users u
JOIN divisions d ON d.tenant_id = u.tenant_id AND d.id = @division_id
WHERE u.tenant_id = @tenant_id AND u.id = @user_id;

-- name: CountMyTaskGroups :many
SELECT coalesce(mp.task_group, 'new')::text AS task_group, count(*)::integer AS total
FROM task_assignees ta
JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
WHERE ta.tenant_id = @tenant_id
  AND ta.user_id = @user_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND task_is_open(t.status)
  AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
  AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
  AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
GROUP BY 1;

-- name: ListMyTaskPlaces :many
SELECT y.task_id, y.task_group, y.position, y.version
FROM (
    SELECT x.task_id, x.task_group, x.position, x.version,
           row_number() OVER (PARTITION BY x.task_group ORDER BY x.position, x.task_id) AS n
    FROM (
    SELECT t.id AS task_id, coalesce(mp.task_group, 'new')::text AS task_group, coalesce(mp.position, -t.number)::float8 AS position,
           coalesce(mp.version, 1)::integer AS version
    FROM task_assignees ta
    JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
    WHERE ta.tenant_id = @tenant_id
      AND ta.user_id = @user_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND task_is_open(t.status)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND NOT (@by_project::boolean AND t.project_id IS DISTINCT FROM sqlc.narg(project_id)::uuid)
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND coalesce(mp.task_group, 'new') = ANY(@groups::text[])
    ) x
    WHERE (x.position, x.task_id) > (@after_position::float8, @after_id::uuid)
) y
WHERE y.n <= @row_limit::integer
ORDER BY y.task_group, y.n;

-- name: MyTaskPlacesByIDs :many
SELECT t.id AS task_id, coalesce(mp.task_group, 'new')::text AS task_group, coalesce(mp.position, -t.number)::float8 AS position,
       coalesce(mp.version, 1)::integer AS version, mp.position AS saved_position,
       mp.previous_group, mp.previous_position
FROM task_assignees ta
JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
WHERE ta.tenant_id = @tenant_id
  AND ta.user_id = @user_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND task_is_open(t.status)
  AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
  AND t.id = ANY(@ids::uuid[]);

-- name: MyTaskPlaceBelow :one
SELECT x.task_id, x.position
FROM (
    SELECT t.id AS task_id, coalesce(mp.position, -t.number)::float8 AS position
    FROM task_assignees ta
    JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
    WHERE ta.tenant_id = @tenant_id
      AND ta.user_id = @user_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND task_is_open(t.status)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND coalesce(mp.task_group, 'new') = @task_group::text
      AND t.id <> @exclude_id
) x
WHERE (x.position, x.task_id) > (@position::float8, @task_id::uuid)
ORDER BY x.position, x.task_id
LIMIT 1;

-- name: MyTaskPlaceAbove :one
SELECT x.task_id, x.position
FROM (
    SELECT t.id AS task_id, coalesce(mp.position, -t.number)::float8 AS position
    FROM task_assignees ta
    JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
    WHERE ta.tenant_id = @tenant_id
      AND ta.user_id = @user_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND task_is_open(t.status)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND coalesce(mp.task_group, 'new') = @task_group::text
      AND t.id <> @exclude_id
) x
WHERE (x.position, x.task_id) < (@position::float8, @task_id::uuid)
ORDER BY x.position DESC, x.task_id DESC
LIMIT 1;

-- name: SaveMyTaskPlace :one
INSERT INTO my_task_places (tenant_id, user_id, task_id, task_group, position, previous_group, previous_position, version)
VALUES (@tenant_id, @user_id, @task_id, @task_group, sqlc.narg(place_position)::float8, sqlc.narg(previous_group)::text,
        sqlc.narg(previous_position)::float8, @next_version::integer)
ON CONFLICT (tenant_id, user_id, task_id) DO UPDATE
SET task_group = excluded.task_group, position = excluded.position, previous_group = excluded.previous_group,
    previous_position = excluded.previous_position, version = excluded.version, updated_at = now()
RETURNING version;

-- name: RenumberMyTaskGroup :execrows
INSERT INTO my_task_places (tenant_id, user_id, task_id, task_group, position)
SELECT @tenant_id::uuid, @user_id::uuid, x.task_id, @task_group::text, row_number() OVER (ORDER BY x.position, x.task_id)
FROM (
    SELECT t.id AS task_id, coalesce(mp.position, -t.number)::float8 AS position
    FROM task_assignees ta
    JOIN tasks t ON t.tenant_id = ta.tenant_id AND t.id = ta.task_id
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
    LEFT JOIN my_task_places mp ON mp.tenant_id = ta.tenant_id AND mp.user_id = ta.user_id AND mp.task_id = ta.task_id
    WHERE ta.tenant_id = @tenant_id
      AND ta.user_id = @user_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND task_is_open(t.status)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND coalesce(mp.task_group, 'new') = @task_group::text
) x
ON CONFLICT (tenant_id, user_id, task_id) DO UPDATE
SET position = excluded.position;

-- name: ForgetMyTaskUndoIn :execrows
UPDATE my_task_places mp
SET previous_group = NULL, previous_position = NULL
WHERE mp.tenant_id = @tenant_id AND mp.user_id = @user_id AND mp.previous_group = @task_group::text
  AND EXISTS (SELECT 1 FROM tasks t
              WHERE t.tenant_id = mp.tenant_id AND t.id = mp.task_id AND t.division_id = @division_id);
