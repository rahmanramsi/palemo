-- name: TimeAutoCloseStale :one
UPDATE time_entries e
SET ended_at = e.started_at + interval '12 hours', auto_closed = true
FROM tasks t
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.ended_at IS NULL
  AND e.started_at <= now() - interval '12 hours'
  AND t.tenant_id = e.tenant_id
  AND t.id = e.task_id
RETURNING e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at, t.title AS task_title;

-- name: TimeGetActive :one
SELECT e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at,
       t.title AS task_title, now()::timestamptz AS server_time
FROM time_entries e
JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.ended_at IS NULL;

-- name: TimeTaskForStart :one
SELECT t.id, t.division_id, t.assignee_id, t.status, t.title, t.project_id, p.status AS project_status,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id ORDER BY ta.user_id LIMIT 10)::uuid[] AS pic_ids
FROM tasks t
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
WHERE t.tenant_id = @tenant_id
  AND t.id = @id
  AND t.deleted_at IS NULL
FOR SHARE OF t;

-- name: TimeLockProjectForStart :one
SELECT status FROM projects
WHERE tenant_id = @tenant_id AND id = @id
FOR SHARE;

-- name: TimeInsert :one
INSERT INTO time_entries (tenant_id, user_id, task_id)
VALUES (@tenant_id, @user_id, @task_id)
RETURNING id, user_id, task_id, started_at, ended_at, auto_closed, created_at;

-- name: TimeStop :one
UPDATE time_entries e
SET ended_at = GREATEST(now(), e.started_at + interval '1 microsecond')
FROM tasks t
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.ended_at IS NULL
  AND t.tenant_id = e.tenant_id
  AND t.id = e.task_id
RETURNING e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at, t.title AS task_title;

-- name: TimeStopForTask :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
WHERE e.tenant_id = @tenant_id
  AND e.task_id = @task_id
  AND e.ended_at IS NULL
RETURNING e.id, e.user_id, e.started_at, e.ended_at, e.auto_closed;

-- name: TimeStopForTaskExcept :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
WHERE e.tenant_id = @tenant_id
  AND e.task_id = @task_id
  AND e.ended_at IS NULL
  AND e.user_id <> ALL(@keep_user_ids::uuid[])
RETURNING e.id, e.user_id, e.started_at, e.ended_at, e.auto_closed;

-- name: TimeListMine :many
SELECT e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at,
       t.title AS task_title
FROM time_entries e
JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.started_at >= @from_at::timestamptz
  AND e.started_at < @to_at::timestamptz
  AND (e.started_at, e.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY e.started_at DESC, e.id DESC
LIMIT @row_limit;

-- name: TimeListMineBefore :many
SELECT e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at,
       t.title AS task_title
FROM time_entries e
JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.started_at >= @from_at::timestamptz
  AND e.started_at < @to_at::timestamptz
  AND (e.started_at, e.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY e.started_at, e.id
LIMIT @row_limit;

-- name: TimeListMineByTask :many
SELECT e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at,
       t.title AS task_title
FROM time_entries e
JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.task_id = @task_id
  AND e.started_at >= @from_at::timestamptz
  AND e.started_at < @to_at::timestamptz
  AND (e.started_at, e.id) < (@after_at::timestamptz, @after_id::uuid)
ORDER BY e.started_at DESC, e.id DESC
LIMIT @row_limit;

-- name: TimeListMineByTaskBefore :many
SELECT e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed, e.created_at,
       t.title AS task_title
FROM time_entries e
JOIN tasks t ON t.tenant_id = e.tenant_id AND t.id = e.task_id
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.task_id = @task_id
  AND e.started_at >= @from_at::timestamptz
  AND e.started_at < @to_at::timestamptz
  AND (e.started_at, e.id) > (@before_at::timestamptz, @before_id::uuid)
ORDER BY e.started_at, e.id
LIMIT @row_limit;

-- name: TimeStopForProject :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
FROM tasks t
WHERE e.tenant_id = @tenant_id
  AND e.ended_at IS NULL
  AND t.tenant_id = e.tenant_id
  AND t.id = e.task_id
  AND t.project_id = @project_id
RETURNING e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed;

-- name: TimeStopForUser :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.ended_at IS NULL
RETURNING e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed;
