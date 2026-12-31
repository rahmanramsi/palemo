-- name: ListTimelineTasks :many
SELECT t.id, t.board_rank
FROM tasks t
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.project_id = @project_id::uuid
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.status = ANY(@statuses::text[])
  AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
  AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees fa WHERE fa.tenant_id = t.tenant_id AND fa.task_id = t.id AND fa.user_id = sqlc.narg(assignee_id)::uuid))
  AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
  AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND t.due_date IS NOT NULL
  AND t.due_date >= @range_from::date
  AND coalesce(t.start_date, t.due_date) <= @range_to::date
  AND (t.board_rank, t.id) > (@after_rank::text, @after_id::uuid)
ORDER BY t.board_rank, t.id
LIMIT @row_limit;

-- name: ListTimelineRows :many
SELECT x.task_id, x.group_key, x.row_index
FROM (
    SELECT t.id AS task_id, (CASE WHEN @by_people::boolean THEN coalesce(ta.user_id::text, 'none') ELSE t.status END)::text AS group_key,
           (row_number() OVER (PARTITION BY CASE WHEN @by_people::boolean THEN coalesce(ta.user_id::text, 'none') ELSE t.status END ORDER BY t.board_rank, t.id) - 1)::integer AS row_index
    FROM tasks t
    LEFT JOIN task_assignees ta ON ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND @by_people::boolean
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.project_id = @project_id::uuid
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees fa WHERE fa.tenant_id = t.tenant_id AND fa.task_id = t.id AND fa.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND t.due_date IS NOT NULL
) x
WHERE x.task_id = ANY(@page_ids::uuid[])
ORDER BY x.group_key, x.row_index
LIMIT 5000;

-- name: ListTimelineGroups :many
SELECT g.group_key, g.total, g.first_date, g.last_date, u.id AS user_id, u.display_name, u.tenant_role
FROM (
    SELECT (CASE WHEN @by_people::boolean THEN coalesce(ta.user_id::text, 'none') ELSE t.status END)::text AS group_key, ta.user_id, count(*)::integer AS total,
           min(least(t.start_date, t.due_date))::date AS first_date, max(t.due_date)::date AS last_date
    FROM tasks t
    LEFT JOIN task_assignees ta ON ta.tenant_id = t.tenant_id AND ta.task_id = t.id AND @by_people::boolean
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.project_id = @project_id::uuid
      AND t.deleted_at IS NULL
      AND t.archived_at IS NULL
      AND t.parent_task_id IS NULL
      AND t.status = ANY(@statuses::text[])
      AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
      AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
      AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
      AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees fa WHERE fa.tenant_id = t.tenant_id AND fa.task_id = t.id AND fa.user_id = sqlc.narg(assignee_id)::uuid))
      AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
      AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
      AND t.due_sort BETWEEN @due_from::date AND @due_to::date
      AND t.due_date IS NOT NULL
    GROUP BY 1, 2
) g
LEFT JOIN users u ON u.tenant_id = @tenant_id AND u.id = g.user_id
ORDER BY (g.user_id IS NULL), u.display_name, g.group_key
LIMIT 1000;

-- name: CountTimelineUndated :one
SELECT count(*)::integer
FROM tasks t
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.project_id = @project_id::uuid
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND t.parent_task_id IS NULL
  AND t.status = ANY(@statuses::text[])
  AND NOT (@only_open::boolean AND NOT task_is_open(t.status))
  AND NOT (@by_ids::boolean AND NOT t.id = ANY(@match_ids::uuid[]))
  AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, t.title) @@ (SELECT app_prefix_tsquery(@q::text))))
  AND NOT (@by_assignee::boolean AND NOT EXISTS (SELECT 1 FROM task_assignees fa WHERE fa.tenant_id = t.tenant_id AND fa.task_id = t.id AND fa.user_id = sqlc.narg(assignee_id)::uuid))
  AND NOT (@unassigned::boolean AND EXISTS (SELECT 1 FROM task_assignees ua WHERE ua.tenant_id = t.tenant_id AND ua.task_id = t.id))
  AND NOT (@by_label::boolean AND NOT EXISTS (SELECT 1 FROM task_label_links tl WHERE tl.tenant_id = t.tenant_id AND tl.task_id = t.id AND tl.label_id = sqlc.narg(label_id)::uuid))
  AND t.due_sort BETWEEN @due_from::date AND @due_to::date
  AND t.due_date IS NULL;
