-- time_entries queries (wave 4). Owner: see handoff. Tenant rules: sqlc.yaml (WHERE tenant_id = $n first, no OR, no block comments).

-- Lazy 12 h auto-close of the caller's running entry (unique partial index time_entries_one_active_uidx).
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

-- Facts for startTimer; the task row is share-locked so its status/assignee cannot change mid-start.
-- project_status here is unlocked: startTimer re-reads it with TimeLockProjectForStart.
-- name: TimeTaskForStart :one
SELECT t.id, t.division_id, t.assignee_id, t.status, t.title, t.project_id, p.status AS project_status
FROM tasks t
LEFT JOIN projects p ON p.tenant_id = t.tenant_id AND p.id = t.project_id
WHERE t.tenant_id = @tenant_id
  AND t.id = @id
  AND t.deleted_at IS NULL
FOR SHARE OF t;

-- Share-locks the task's project for startTimer so a concurrent close
-- (LockProject FOR UPDATE → TimeStopForProject) either finishes first (the
-- start then sees the closed status) or waits for the start to commit (its
-- timer is then stopped by the close). The close never locks task rows, so
-- task-then-project order cannot deadlock with it.
-- name: TimeLockProjectForStart :one
SELECT status FROM projects
WHERE tenant_id = @tenant_id AND id = @id
FOR SHARE;

-- name: TimeInsert :one
INSERT INTO time_entries (tenant_id, user_id, task_id)
VALUES (@tenant_id, @user_id, @task_id)
RETURNING id, user_id, task_id, started_at, ended_at, auto_closed, created_at;

-- Stop at the DB clock. The lazy auto-close runs first in the same transaction (same now()),
-- so now() < started_at + 12h here; GREATEST keeps ended_at > started_at (CHECK).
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

-- Server-side stop of every running entry on a task when tracking it is no longer allowed (task
-- approved/rejected, reassigned or deleted). Same clock rules as TimeStop/auto-close; index
-- time_entries_task_idx. At most one running entry per user, in practice the assignee's.
-- name: TimeStopForTask :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
WHERE e.tenant_id = @tenant_id
  AND e.task_id = @task_id
  AND e.ended_at IS NULL
RETURNING e.id, e.user_id, e.started_at, e.ended_at, e.auto_closed;

-- listMyTimeEntries, all tasks (index time_entries_user_started_idx), started_at DESC, id DESC.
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

-- listMyTimeEntries?task_id= (index time_entries_user_task_started_idx).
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

-- Server-side stop of every running entry on the tasks of a project being closed (completed or
-- cancelled), same clock rules as TimeStopForTask. Bounded: at most one running entry per user
-- (time_entries_one_active_uidx, partial on ended_at IS NULL).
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

-- Server-side stop of a user's running entry when the user is deactivated (admin updateUser,
-- Ecopa access revoked / identity disabled or deleted). Same clock rules as TimeStopForTask.
-- At most one row (time_entries_one_active_uidx).
-- name: TimeStopForUser :many
UPDATE time_entries e
SET ended_at = LEAST(GREATEST(now(), e.started_at + interval '1 microsecond'), e.started_at + interval '12 hours'),
    auto_closed = (now() >= e.started_at + interval '12 hours')
WHERE e.tenant_id = @tenant_id
  AND e.user_id = @user_id
  AND e.ended_at IS NULL
RETURNING e.id, e.user_id, e.task_id, e.started_at, e.ended_at, e.auto_closed;
