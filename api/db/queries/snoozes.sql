-- name: LockTaskSnoozes :exec
SELECT (SELECT count(pg_advisory_xact_lock(hashtextextended('task_snooze:' || k.user_id::text || ':' || k.task_id::text, 0)))
        FROM (SELECT x.user_id, y.task_id
              FROM unnest(@user_ids::uuid[]) AS x(user_id)
              CROSS JOIN unnest(@task_ids::uuid[]) AS y(task_id)
              GROUP BY x.user_id, y.task_id
              ORDER BY x.user_id, y.task_id) k)
FROM tenants
WHERE id = @tenant_id;

-- name: LockTaskSnoozePairs :exec
SELECT (SELECT count(pg_advisory_xact_lock(hashtextextended('task_snooze:' || k.user_id::text || ':' || k.task_id::text, 0)))
        FROM (SELECT pu.user_id, pt.task_id
              FROM unnest(@user_ids::uuid[]) WITH ORDINALITY AS pu(user_id, n)
              JOIN unnest(@task_ids::uuid[]) WITH ORDINALITY AS pt(task_id, n) ON pt.n = pu.n
              GROUP BY pu.user_id, pt.task_id
              ORDER BY pu.user_id, pt.task_id) k)
FROM tenants
WHERE id = @tenant_id;

-- name: GetTaskSnoozeForUpdate :one
SELECT id, division_id, until, created_at
FROM task_snoozes
WHERE tenant_id = @tenant_id AND user_id = @user_id AND task_id = @task_id
FOR UPDATE;

-- name: InsertTaskSnooze :one
INSERT INTO task_snoozes (tenant_id, division_id, user_id, task_id, until, read_state_before)
SELECT @tenant_id::uuid, @division_id::uuid, @user_id::uuid, @task_id::uuid, @until::timestamptz,
       coalesce((SELECT jsonb_object_agg(n.id::text, jsonb_build_object('read_at', n.read_at, 'returned_at', n.returned_at))
                 FROM notifications n
                 WHERE n.tenant_id = @tenant_id::uuid AND n.recipient_id = @user_id::uuid AND n.subject_id = @task_id::uuid
                   AND NOT n.archived AND n.snoozed_until IS NULL), '{}'::jsonb)
RETURNING id, until, created_at;

-- name: SnoozeTaskNotifications :exec
UPDATE notifications
SET snoozed_until = CASE WHEN archived THEN NULL ELSE @until::timestamptz END,
    snooze_returned_at = NULL, snoozed_updates = NULL
WHERE tenant_id = @tenant_id AND recipient_id = @user_id AND subject_id = @task_id::uuid
  AND NOT (archived AND snooze_returned_at IS NULL);

-- name: UpdateTaskSnoozeUntil :exec
UPDATE task_snoozes
SET until = @until::timestamptz
WHERE tenant_id = @tenant_id AND user_id = @user_id AND task_id = @task_id;

-- name: UpdateSnoozedNotificationsUntil :exec
UPDATE notifications
SET snoozed_until = @until::timestamptz
WHERE tenant_id = @tenant_id AND recipient_id = @user_id AND subject_id = @task_id::uuid AND snoozed_until IS NOT NULL;

-- name: ReturnSnoozedNotifications :execrows
WITH s AS (
    SELECT ts.read_state_before
    FROM task_snoozes ts
    WHERE ts.tenant_id = @tenant_id AND ts.user_id = @user_id::uuid AND ts.task_id = @task_id::uuid
), x AS (
    SELECT n.id, n.id = first_value(n.id) OVER (ORDER BY n.created_at DESC, n.id DESC) AS latest,
           (SELECT (s.read_state_before -> n.id::text) IS NULL FROM s) AS arrived
    FROM notifications n
    WHERE n.tenant_id = @tenant_id AND n.recipient_id = @user_id::uuid AND n.subject_id = @task_id::uuid
      AND n.snoozed_until IS NOT NULL
), c AS (
    SELECT count(*) FILTER (WHERE coalesce(x.arrived, true))::integer AS updates FROM x
)
UPDATE notifications n
SET snoozed_until = NULL, returned_at = @at::timestamptz, snooze_returned_at = @at::timestamptz, snoozed_updates = c.updates,
    read_at = CASE WHEN x.latest THEN NULL ELSE n.read_at END
FROM x, c
WHERE n.tenant_id = @tenant_id AND n.id = x.id;

-- name: InsertSnoozeReminder :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, snooze_returned_at, snoozed_updates)
SELECT t.tenant_id, @user_id::uuid, 'snooze_reminder', t.id, t.division_id, @source_id::uuid, @at::timestamptz, 0
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @task_id::uuid
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: CancelSnoozedNotifications :exec
UPDATE notifications
SET snoozed_until = NULL, returned_at = now()
WHERE tenant_id = @tenant_id AND recipient_id = ANY(@user_ids::uuid[]) AND subject_id = @task_id::uuid
  AND snoozed_until IS NOT NULL;

-- name: UndoSnoozedNotifications :exec
UPDATE notifications n
SET snoozed_until = NULL,
    read_at = CASE WHEN (s.read_state_before -> n.id::text) IS NULL THEN n.read_at
                   ELSE (s.read_state_before -> n.id::text ->> 'read_at')::timestamptz END,
    returned_at = CASE WHEN (s.read_state_before -> n.id::text) IS NULL THEN n.returned_at
                       ELSE (s.read_state_before -> n.id::text ->> 'returned_at')::timestamptz END
FROM task_snoozes s
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @user_id::uuid AND n.subject_id = @task_id::uuid
  AND n.snoozed_until IS NOT NULL
  AND s.tenant_id = @tenant_id AND s.user_id = @user_id::uuid AND s.task_id = @task_id::uuid;

-- name: DeleteTaskSnoozesForUsers :execrows
DELETE FROM task_snoozes
WHERE tenant_id = @tenant_id AND user_id = ANY(@user_ids::uuid[]) AND task_id = @task_id::uuid;

-- name: ListUserSnoozedTaskIDs :many
SELECT task_id
FROM task_snoozes
WHERE tenant_id = @tenant_id AND user_id = @user_id AND division_id = @division_id AND task_id = ANY(@task_ids::uuid[])
ORDER BY task_id;

-- name: EndUserTaskSnoozes :execrows
DELETE FROM task_snoozes
WHERE tenant_id = @tenant_id AND user_id = @user_id AND division_id = @division_id AND task_id = ANY(@task_ids::uuid[]);

-- name: UnsnoozeUserTaskNotifications :exec
UPDATE notifications
SET snoozed_until = NULL
WHERE tenant_id = @tenant_id AND recipient_id = @user_id AND subject_id = ANY(@task_ids::uuid[]) AND division_id = @division_id::uuid
  AND snoozed_until IS NOT NULL;

-- name: GetTaskSnooze :one
SELECT s.task_id, s.until, s.created_at, c.unread_count, c.total_count
FROM task_snoozes s
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE n.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count
    FROM notifications n
    WHERE n.tenant_id = s.tenant_id AND n.recipient_id = s.user_id AND n.subject_id = s.task_id AND n.snoozed_until IS NOT NULL
) c
WHERE s.tenant_id = @tenant_id AND s.user_id = @user_id AND s.division_id = @division_id AND s.task_id = @task_id;

-- name: ListTaskSnoozesAfter :many
SELECT s.task_id, s.until, s.created_at, c.unread_count, c.total_count
FROM task_snoozes s
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE n.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count
    FROM notifications n
    WHERE n.tenant_id = s.tenant_id AND n.recipient_id = s.user_id AND n.subject_id = s.task_id AND n.snoozed_until IS NOT NULL
) c
WHERE s.tenant_id = @tenant_id AND s.user_id = @user_id AND s.division_id = @division_id
  AND s.until >= @after_at::timestamptz AND (s.until, s.task_id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY s.until, s.task_id
LIMIT @row_limit;

-- name: ListTaskSnoozesBefore :many
SELECT s.task_id, s.until, s.created_at, c.unread_count, c.total_count
FROM task_snoozes s
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE n.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count
    FROM notifications n
    WHERE n.tenant_id = s.tenant_id AND n.recipient_id = s.user_id AND n.subject_id = s.task_id AND n.snoozed_until IS NOT NULL
) c
WHERE s.tenant_id = @tenant_id AND s.user_id = @user_id AND s.division_id = @division_id
  AND s.until <= @before_at::timestamptz AND (s.until, s.task_id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY s.until DESC, s.task_id DESC
LIMIT @row_limit;

-- name: TaskSnoozeKey :one
SELECT until
FROM task_snoozes
WHERE tenant_id = @tenant_id AND user_id = @user_id AND division_id = @division_id AND task_id = @task_id;

-- name: ListLatestSnoozedNotifications :many
SELECT DISTINCT ON (n.subject_id) n.subject_id::uuid AS task_id, n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at,
       n.returned_at, n.snoozed_until, n.task_status
FROM notifications n
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @user_id AND n.subject_id = ANY(@task_ids::uuid[])
  AND n.snoozed_until IS NOT NULL
ORDER BY n.subject_id, n.created_at DESC, n.id DESC;

-- name: ListDueTaskSnoozes :many
SELECT user_id, task_id
FROM task_snoozes
WHERE tenant_id = @tenant_id AND until <= @now::timestamptz
ORDER BY until, user_id, task_id
LIMIT @row_limit;

-- name: AnyDueTaskSnooze :one
SELECT EXISTS (SELECT 1 FROM task_snoozes s WHERE s.tenant_id = @tenant_id AND s.until <= now())::boolean
FROM tenants
WHERE id = @tenant_id;

-- name: ReleaseOrphanSnoozedNotifications :execrows
UPDATE notifications n
SET snoozed_until = NULL, returned_at = n.snoozed_until
WHERE n.tenant_id = @tenant_id AND n.snoozed_until <= @now::timestamptz
  AND NOT EXISTS (SELECT 1 FROM task_snoozes s WHERE s.tenant_id = n.tenant_id AND s.user_id = n.recipient_id
                  AND s.task_id = n.subject_id);
