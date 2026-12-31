-- name: CollabTask :one
SELECT t.id, t.division_id, t.project_id, t.created_by, t.title, t.number, t.status, d.task_prefix
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- name: CollabTasks :many
SELECT t.id, t.division_id, t.project_id, t.created_by, t.title, t.number, t.status, d.task_prefix
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[]) AND t.deleted_at IS NULL;

-- name: CollabUserTaskFacts :many
SELECT u.id AS user_id, u.tenant_role,
       EXISTS (SELECT 1 FROM division_members ds
               WHERE ds.tenant_id = u.tenant_id AND ds.user_id = u.id AND ds.division_id = @division_id::uuid
                 AND ds.role = 'supervisor')::boolean AS supervises,
       EXISTS (SELECT 1 FROM division_members dm
               WHERE dm.tenant_id = u.tenant_id AND dm.user_id = u.id AND dm.division_id = @division_id::uuid)::boolean AS division_member,
       EXISTS (SELECT 1 FROM project_people pp
               WHERE pp.tenant_id = u.tenant_id AND pp.user_id = u.id AND pp.project_id = sqlc.narg(project_id)::uuid
               UNION ALL
               SELECT 1 FROM projects pj
               WHERE pj.tenant_id = u.tenant_id AND pj.id = sqlc.narg(project_id)::uuid AND pj.created_by = u.id AND pj.deleted_at IS NULL)::boolean AS project_member,
       EXISTS (SELECT 1 FROM task_assignees a
               WHERE a.tenant_id = u.tenant_id AND a.task_id = @task_id::uuid AND a.user_id = u.id)::boolean AS is_pic,
       EXISTS (SELECT 1 FROM task_reviewers r
               WHERE r.tenant_id = u.tenant_id AND r.task_id = @task_id::uuid AND r.user_id = u.id)::boolean AS is_reviewer,
       EXISTS (SELECT 1 FROM reviews rv
               WHERE rv.tenant_id = u.tenant_id AND rv.task_id = @task_id::uuid AND rv.submitted_by = u.id)::boolean AS is_submitter,
       EXISTS (SELECT 1 FROM reviews rv
               WHERE rv.tenant_id = u.tenant_id AND rv.task_id = @task_id::uuid AND rv.decided_by = u.id)::boolean AS is_decider
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.id = ANY(@user_ids::uuid[])
  AND u.deactivated_at IS NULL
  AND u.identity_status = 'active'
  AND u.app_access_status = 'active';

-- name: CollabCallerTaskFlags :many
SELECT t.id,
       EXISTS (SELECT 1 FROM task_assignees a
               WHERE a.tenant_id = t.tenant_id AND a.task_id = t.id AND a.user_id = @user_id::uuid)::boolean AS is_pic,
       EXISTS (SELECT 1 FROM task_reviewers r
               WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.user_id = @user_id::uuid)::boolean AS is_reviewer,
       EXISTS (SELECT 1 FROM reviews rv
               WHERE rv.tenant_id = t.tenant_id AND rv.task_id = t.id AND rv.submitted_by = @user_id::uuid)::boolean AS is_submitter,
       EXISTS (SELECT 1 FROM reviews rv
               WHERE rv.tenant_id = t.tenant_id AND rv.task_id = t.id AND rv.decided_by = @user_id::uuid)::boolean AS is_decider
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[]) AND t.deleted_at IS NULL;

-- name: InsertTaskComment :one
INSERT INTO task_comments (tenant_id, task_id, author_id, body)
VALUES (@tenant_id, @task_id, @author_id, @body)
RETURNING id, task_id, author_id, body, created_at, edited_at, deleted_at, version;

-- name: LockTaskComment :one
SELECT id, task_id, author_id, body, created_at, edited_at, deleted_at, version
FROM task_comments
WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id
FOR UPDATE;

-- name: GetTaskComment :one
SELECT id, task_id, author_id, body, created_at, edited_at, deleted_at, version
FROM task_comments
WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id;

-- name: UpdateTaskCommentBody :one
UPDATE task_comments
SET body = @body, edited_at = now(), version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL
RETURNING id, task_id, author_id, body, created_at, edited_at, deleted_at, version;

-- name: SoftDeleteTaskComment :exec
UPDATE task_comments
SET body = '', deleted_at = now(), deleted_by = @deleted_by, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND deleted_at IS NULL;

-- name: ListTaskCommentsAfter :many
SELECT c.id, c.task_id, c.author_id, u.display_name AS author_name, u.tenant_role AS author_tenant_role, c.body, c.created_at,
       c.edited_at, c.deleted_at, c.version
FROM task_comments c
JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.task_id = @task_id
  AND (c.created_at, c.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY c.created_at, c.id
LIMIT @row_limit;

-- name: ListTaskCommentsBefore :many
SELECT c.id, c.task_id, c.author_id, u.display_name AS author_name, u.tenant_role AS author_tenant_role, c.body, c.created_at,
       c.edited_at, c.deleted_at, c.version
FROM task_comments c
JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.task_id = @task_id
  AND (c.created_at, c.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY c.created_at DESC, c.id DESC
LIMIT @row_limit;

-- name: TaskCommentCreatedAt :one
SELECT created_at FROM task_comments WHERE tenant_id = @tenant_id AND task_id = @task_id AND id = @id;

-- name: InsertTaskCommentRevision :exec
INSERT INTO task_comment_revisions (tenant_id, comment_id, body, edited_by)
VALUES (@tenant_id, @comment_id, @body, @edited_by);

-- name: ListTaskCommentRevisions :many
SELECT id, body, created_at
FROM task_comment_revisions
WHERE tenant_id = @tenant_id AND comment_id = @comment_id
ORDER BY created_at DESC, id DESC
LIMIT 50;

-- name: DeleteTaskCommentRevisions :exec
DELETE FROM task_comment_revisions WHERE tenant_id = @tenant_id AND comment_id = @comment_id;

-- name: ListTaskCommentMentionIDs :many
SELECT user_id FROM task_comment_mentions WHERE tenant_id = @tenant_id AND comment_id = @comment_id;

-- name: InsertTaskCommentMentions :exec
INSERT INTO task_comment_mentions (tenant_id, comment_id, user_id)
SELECT @tenant_id::uuid, @comment_id::uuid, x.user_id
FROM unnest(@user_ids::uuid[]) AS x(user_id)
ON CONFLICT (tenant_id, comment_id, user_id) DO NOTHING;

-- name: DeleteTaskCommentMentions :exec
DELETE FROM task_comment_mentions WHERE tenant_id = @tenant_id AND comment_id = @comment_id;

-- name: CollabUserNames :many
SELECT u.id, u.display_name, u.tenant_role
FROM users u
WHERE u.tenant_id = @tenant_id AND u.id = ANY(@ids::uuid[]);

-- name: GetTaskFollower :one
SELECT reason, muted_at
FROM task_followers
WHERE tenant_id = @tenant_id AND task_id = @task_id AND user_id = @user_id;

-- name: FollowTaskResuming :exec
INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
SELECT @tenant_id::uuid, @task_id::uuid, x.user_id, @reason::text
FROM unnest(@user_ids::uuid[]) AS x(user_id)
ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET muted_at = NULL;

-- name: MuteTaskFollow :exec
INSERT INTO task_followers (tenant_id, task_id, user_id, reason, muted_at)
VALUES (@tenant_id, @task_id, @user_id, 'manual', now())
ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET muted_at = coalesce(task_followers.muted_at, now());

-- name: ActiveTaskFollowerIDs :many
SELECT user_id
FROM task_followers
WHERE tenant_id = @tenant_id AND task_id = @task_id AND muted_at IS NULL
ORDER BY user_id
LIMIT 500;

-- name: MentionCandidatePool :many
SELECT u.id, u.display_name, u.tenant_role, min(x.rank)::integer AS rank
FROM (
    SELECT a.user_id, 1 AS rank FROM task_assignees a WHERE a.tenant_id = @tenant_id AND a.task_id = @task_id
    UNION ALL
    SELECT r.user_id, 2 FROM task_reviewers r WHERE r.tenant_id = @tenant_id AND r.task_id = @task_id
    UNION ALL
    SELECT f.user_id, 3 FROM task_followers f WHERE f.tenant_id = @tenant_id AND f.task_id = @task_id
    UNION ALL
    SELECT t.created_by, 3 FROM tasks t WHERE t.tenant_id = @tenant_id AND t.id = @task_id
    UNION ALL
    SELECT pp.user_id, 4 FROM project_people pp
    WHERE pp.tenant_id = @tenant_id AND pp.project_id = sqlc.narg(project_id)::uuid AND @wide::boolean
    UNION ALL
    SELECT dm.user_id, 4 FROM division_members dm
    WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id::uuid AND @wide::boolean
) x
JOIN users u ON u.tenant_id = @tenant_id AND u.id = x.user_id
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.identity_status = 'active'
  AND u.app_access_status = 'active'
  AND strpos(lower(u.display_name), @q::text) > 0
GROUP BY u.id, u.display_name, u.tenant_role
ORDER BY min(x.rank), lower(u.display_name), u.id
LIMIT 60;

-- name: InsertNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, actor_id, snoozed_until)
SELECT t.tenant_id, x.recipient_id, @kind::text, t.id, t.division_id, @source_id::uuid, sqlc.narg(actor_id)::uuid,
       (SELECT z.until FROM task_snoozes z WHERE z.tenant_id = t.tenant_id AND z.user_id = x.recipient_id AND z.task_id = t.id)
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
JOIN tasks t ON t.tenant_id = @tenant_id::uuid AND t.id = @task_id::uuid
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: ListNotificationGroupsBefore :many
SELECT g.subject_id, c.latest_at, g.sort_at, c.unread_count, c.total_count, mk.snooze_returned_at, mk.snoozed_updates,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.archived_at, n.returned_at, n.task_id, n.kpi_id,
       n.division_id, n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    (SELECT d.subject_id, d.received_at AS sort_at
     FROM notifications d
     WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
       AND NOT d.archived AND d.snoozed_until IS NULL
       AND NOT EXISTS (SELECT 1 FROM task_snoozes sz WHERE sz.tenant_id = d.tenant_id AND sz.user_id = d.recipient_id
                       AND sz.task_id = d.subject_id)
       AND d.received_at <= @before_at::timestamptz AND (d.received_at, d.subject_id) < (@before_at::timestamptz, @before_id::uuid)
       AND NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = d.tenant_id AND z.recipient_id = d.recipient_id
                       AND z.subject_id = d.subject_id AND NOT z.archived
                       AND (z.received_at, z.id) > (d.received_at, d.id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = d.subject_id
                       AND NOT u.archived AND u.read_at IS NULL))
     ORDER BY d.received_at DESC, d.subject_id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT o.subject_id, o.received_at AS sort_at
     FROM notifications o
     WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL AND o.digest_scope = 'organization'
       AND NOT o.archived
       AND o.received_at <= @before_at::timestamptz AND (o.received_at, o.subject_id) < (@before_at::timestamptz, @before_id::uuid)
       AND NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = o.tenant_id AND z.recipient_id = o.recipient_id
                       AND z.subject_id = o.subject_id AND NOT z.archived
                       AND (z.received_at, z.id) > (o.received_at, o.id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = o.subject_id
                       AND NOT u.archived AND u.read_at IS NULL))
     ORDER BY o.received_at DESC, o.subject_id DESC
     LIMIT @row_limit)
) g
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE c.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count,
           max(c.received_at)::timestamptz AS latest_at
    FROM notifications c
    WHERE c.tenant_id = @tenant_id AND c.recipient_id = @recipient_id AND c.subject_id = g.subject_id
      AND NOT c.archived
) c
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.archived_at, y.returned_at, y.task_id, y.kpi_id,
           y.division_id, y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
      AND NOT y.archived
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
LEFT JOIN LATERAL (
    SELECT m.snooze_returned_at, m.snoozed_updates
    FROM notifications m
    WHERE m.tenant_id = @tenant_id AND m.recipient_id = @recipient_id AND m.subject_id = g.subject_id
      AND NOT m.archived AND m.snooze_returned_at IS NOT NULL
    ORDER BY m.snooze_returned_at DESC, m.id DESC
    LIMIT 1
) mk ON true
ORDER BY g.sort_at DESC, g.subject_id DESC
LIMIT @row_limit;

-- name: ListNotificationGroupsAfter :many
SELECT g.subject_id, c.latest_at, g.sort_at, c.unread_count, c.total_count, mk.snooze_returned_at, mk.snoozed_updates,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.archived_at, n.returned_at, n.task_id, n.kpi_id,
       n.division_id, n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    (SELECT d.subject_id, d.received_at AS sort_at
     FROM notifications d
     WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
       AND NOT d.archived AND d.snoozed_until IS NULL
       AND NOT EXISTS (SELECT 1 FROM task_snoozes sz WHERE sz.tenant_id = d.tenant_id AND sz.user_id = d.recipient_id
                       AND sz.task_id = d.subject_id)
       AND d.received_at >= @after_at::timestamptz AND (d.received_at, d.subject_id) > (@after_at::timestamptz, @after_id::uuid)
       AND NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = d.tenant_id AND z.recipient_id = d.recipient_id
                       AND z.subject_id = d.subject_id AND NOT z.archived
                       AND (z.received_at, z.id) > (d.received_at, d.id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = d.subject_id
                       AND NOT u.archived AND u.read_at IS NULL))
     ORDER BY d.received_at, d.subject_id
     LIMIT @row_limit)
    UNION ALL
    (SELECT o.subject_id, o.received_at AS sort_at
     FROM notifications o
     WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL AND o.digest_scope = 'organization'
       AND NOT o.archived
       AND o.received_at >= @after_at::timestamptz AND (o.received_at, o.subject_id) > (@after_at::timestamptz, @after_id::uuid)
       AND NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = o.tenant_id AND z.recipient_id = o.recipient_id
                       AND z.subject_id = o.subject_id AND NOT z.archived
                       AND (z.received_at, z.id) > (o.received_at, o.id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = o.subject_id
                       AND NOT u.archived AND u.read_at IS NULL))
     ORDER BY o.received_at, o.subject_id
     LIMIT @row_limit)
) g
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE c.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count,
           max(c.received_at)::timestamptz AS latest_at
    FROM notifications c
    WHERE c.tenant_id = @tenant_id AND c.recipient_id = @recipient_id AND c.subject_id = g.subject_id
      AND NOT c.archived
) c
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.archived_at, y.returned_at, y.task_id, y.kpi_id,
           y.division_id, y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
      AND NOT y.archived
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
LEFT JOIN LATERAL (
    SELECT m.snooze_returned_at, m.snoozed_updates
    FROM notifications m
    WHERE m.tenant_id = @tenant_id AND m.recipient_id = @recipient_id AND m.subject_id = g.subject_id
      AND NOT m.archived AND m.snooze_returned_at IS NOT NULL
    ORDER BY m.snooze_returned_at DESC, m.id DESC
    LIMIT 1
) mk ON true
ORDER BY g.sort_at, g.subject_id
LIMIT @row_limit;

-- name: ListArchivedNotificationGroupsBefore :many
SELECT g.subject_id, c.latest_at, g.sort_at, c.unread_count, c.total_count, mk.snooze_returned_at, mk.snoozed_updates,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.archived_at, n.returned_at, n.task_id, n.kpi_id,
       n.division_id, n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    (SELECT d.subject_id, d.archived_at AS sort_at
     FROM (SELECT r.id, r.tenant_id, r.recipient_id, r.subject_id, r.task_id, r.archived_at
           FROM notifications r
           WHERE r.tenant_id = @tenant_id AND r.recipient_id = @recipient_id AND r.division_id = @division_id::uuid
             AND r.archived_at IS NOT NULL
             AND r.archived_at <= @before_at::timestamptz AND (r.archived_at, r.subject_id) < (@before_at::timestamptz, @before_id::uuid)) d
     WHERE (SELECT NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = d.tenant_id AND z.recipient_id = d.recipient_id
                       AND z.subject_id = d.subject_id AND z.archived
                       AND (z.archived_at, z.id) > (d.archived_at, d.id)))
       AND (SELECT NOT EXISTS (SELECT 1 FROM notifications x WHERE x.tenant_id = d.tenant_id
                       AND x.recipient_id = d.recipient_id AND x.subject_id = d.subject_id AND NOT x.archived))
       AND (SELECT NOT EXISTS (SELECT 1 FROM task_snoozes sz WHERE sz.tenant_id = d.tenant_id AND sz.user_id = d.recipient_id
                       AND sz.task_id = d.subject_id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = d.subject_id
                       AND u.archived AND u.read_at IS NULL))
     ORDER BY d.archived_at DESC, d.subject_id DESC
     LIMIT @row_limit)
    UNION ALL
    (SELECT o.subject_id, o.archived_at AS sort_at
     FROM (SELECT r.id, r.tenant_id, r.recipient_id, r.subject_id, r.task_id, r.archived_at
           FROM notifications r
           WHERE r.tenant_id = @tenant_id AND r.recipient_id = @recipient_id AND r.division_id IS NULL AND r.digest_scope = 'organization'
             AND r.archived_at IS NOT NULL
             AND r.archived_at <= @before_at::timestamptz AND (r.archived_at, r.subject_id) < (@before_at::timestamptz, @before_id::uuid)) o
     WHERE (SELECT NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = o.tenant_id AND z.recipient_id = o.recipient_id
                       AND z.subject_id = o.subject_id AND z.archived
                       AND (z.archived_at, z.id) > (o.archived_at, o.id)))
       AND (SELECT NOT EXISTS (SELECT 1 FROM notifications x WHERE x.tenant_id = o.tenant_id
                       AND x.recipient_id = o.recipient_id AND x.subject_id = o.subject_id AND NOT x.archived))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = o.subject_id
                       AND u.archived AND u.read_at IS NULL))
     ORDER BY o.archived_at DESC, o.subject_id DESC
     LIMIT @row_limit)
) g
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE c.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count,
           max(c.received_at)::timestamptz AS latest_at
    FROM notifications c
    WHERE c.tenant_id = @tenant_id AND c.recipient_id = @recipient_id AND c.subject_id = g.subject_id
      AND c.archived
) c
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.archived_at, y.returned_at, y.task_id, y.kpi_id,
           y.division_id, y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
      AND y.archived
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
LEFT JOIN LATERAL (
    SELECT m.snooze_returned_at, m.snoozed_updates
    FROM notifications m
    WHERE m.tenant_id = @tenant_id AND m.recipient_id = @recipient_id AND m.subject_id = g.subject_id
      AND m.archived AND m.snooze_returned_at IS NOT NULL
    ORDER BY m.snooze_returned_at DESC, m.id DESC
    LIMIT 1
) mk ON true
ORDER BY g.sort_at DESC, g.subject_id DESC
LIMIT @row_limit;

-- name: ListArchivedNotificationGroupsAfter :many
SELECT g.subject_id, c.latest_at, g.sort_at, c.unread_count, c.total_count, mk.snooze_returned_at, mk.snoozed_updates,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.archived_at, n.returned_at, n.task_id, n.kpi_id,
       n.division_id, n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    (SELECT d.subject_id, d.archived_at AS sort_at
     FROM (SELECT r.id, r.tenant_id, r.recipient_id, r.subject_id, r.task_id, r.archived_at
           FROM notifications r
           WHERE r.tenant_id = @tenant_id AND r.recipient_id = @recipient_id AND r.division_id = @division_id::uuid
             AND r.archived_at IS NOT NULL
             AND r.archived_at >= @after_at::timestamptz AND (r.archived_at, r.subject_id) > (@after_at::timestamptz, @after_id::uuid)) d
     WHERE (SELECT NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = d.tenant_id AND z.recipient_id = d.recipient_id
                       AND z.subject_id = d.subject_id AND z.archived
                       AND (z.archived_at, z.id) > (d.archived_at, d.id)))
       AND (SELECT NOT EXISTS (SELECT 1 FROM notifications x WHERE x.tenant_id = d.tenant_id
                       AND x.recipient_id = d.recipient_id AND x.subject_id = d.subject_id AND NOT x.archived))
       AND (SELECT NOT EXISTS (SELECT 1 FROM task_snoozes sz WHERE sz.tenant_id = d.tenant_id AND sz.user_id = d.recipient_id
                       AND sz.task_id = d.subject_id))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = d.subject_id
                       AND u.archived AND u.read_at IS NULL))
     ORDER BY d.archived_at, d.subject_id
     LIMIT @row_limit)
    UNION ALL
    (SELECT o.subject_id, o.archived_at AS sort_at
     FROM (SELECT r.id, r.tenant_id, r.recipient_id, r.subject_id, r.task_id, r.archived_at
           FROM notifications r
           WHERE r.tenant_id = @tenant_id AND r.recipient_id = @recipient_id AND r.division_id IS NULL AND r.digest_scope = 'organization'
             AND r.archived_at IS NOT NULL
             AND r.archived_at >= @after_at::timestamptz AND (r.archived_at, r.subject_id) > (@after_at::timestamptz, @after_id::uuid)) o
     WHERE (SELECT NOT EXISTS (SELECT 1 FROM notifications z WHERE z.tenant_id = o.tenant_id AND z.recipient_id = o.recipient_id
                       AND z.subject_id = o.subject_id AND z.archived
                       AND (z.archived_at, z.id) > (o.archived_at, o.id)))
       AND (SELECT NOT EXISTS (SELECT 1 FROM notifications x WHERE x.tenant_id = o.tenant_id
                       AND x.recipient_id = o.recipient_id AND x.subject_id = o.subject_id AND NOT x.archived))
       AND NOT (@unread_only::boolean AND NOT EXISTS (SELECT 1 FROM notifications u WHERE u.tenant_id = @tenant_id
                       AND u.recipient_id = @recipient_id AND u.subject_id = o.subject_id
                       AND u.archived AND u.read_at IS NULL))
     ORDER BY o.archived_at, o.subject_id
     LIMIT @row_limit)
) g
CROSS JOIN LATERAL (
    SELECT count(*) FILTER (WHERE c.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count,
           max(c.received_at)::timestamptz AS latest_at
    FROM notifications c
    WHERE c.tenant_id = @tenant_id AND c.recipient_id = @recipient_id AND c.subject_id = g.subject_id
      AND c.archived
) c
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.archived_at, y.returned_at, y.task_id, y.kpi_id,
           y.division_id, y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
      AND y.archived
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
LEFT JOIN LATERAL (
    SELECT m.snooze_returned_at, m.snoozed_updates
    FROM notifications m
    WHERE m.tenant_id = @tenant_id AND m.recipient_id = @recipient_id AND m.subject_id = g.subject_id
      AND m.archived AND m.snooze_returned_at IS NOT NULL
    ORDER BY m.snooze_returned_at DESC, m.id DESC
    LIMIT 1
) mk ON true
ORDER BY g.sort_at, g.subject_id
LIMIT @row_limit;

-- name: ListUnreadNotificationSubjects :many
SELECT x.subject_id, x.task_id, x.kpi_id, x.division_id, x.digest_scope, max(x.received_at)::timestamptz AS latest_at
FROM (
    SELECT d.subject_id, d.task_id, d.kpi_id, d.division_id, d.digest_scope, d.received_at
    FROM notifications d
    WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.read_at IS NULL AND d.archived_at IS NULL
      AND d.division_id = @division_id::uuid AND d.snoozed_until IS NULL
    UNION ALL
    SELECT o.subject_id, o.task_id, o.kpi_id, o.division_id, o.digest_scope, o.received_at
    FROM notifications o
    WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.read_at IS NULL AND o.archived_at IS NULL
      AND o.division_id IS NULL AND o.digest_scope = 'organization'
) x
GROUP BY x.subject_id, x.task_id, x.kpi_id, x.division_id, x.digest_scope
ORDER BY latest_at DESC, x.subject_id DESC
LIMIT @row_limit;

-- name: ListOtherDivisionsWithUnread :many
SELECT d.id
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.deleted_at IS NULL AND d.archived_at IS NULL AND d.id <> @active_division_id::uuid
  AND NOT (NOT @sees_all_divisions::boolean AND d.id <> ALL(@member_division_ids::uuid[]))
  AND EXISTS (
      SELECT 1
      FROM notifications n
      LEFT JOIN tasks t ON t.tenant_id = n.tenant_id AND t.id = n.task_id AND t.deleted_at IS NULL
      LEFT JOIN kpis k ON k.tenant_id = n.tenant_id AND k.id = n.kpi_id AND k.deleted_at IS NULL
      LEFT JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
      WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.division_id = d.id
        AND n.read_at IS NULL AND n.archived_at IS NULL AND n.snoozed_until IS NULL
        AND NOT (coalesce(n.task_id, n.kpi_id) IS NOT NULL AND t.id IS NULL AND o.id IS NULL)
  )
ORDER BY d.id
LIMIT @row_limit;

-- name: MarkNotificationsReadForSubjects :exec
UPDATE notifications
SET read_at = coalesce(read_at, now()), snooze_returned_at = NULL, snoozed_updates = NULL
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND subject_id = ANY(@subject_ids::uuid[])
  AND NOT (read_at IS NOT NULL AND snooze_returned_at IS NULL);

-- name: MarkLatestNotificationsUnread :exec
UPDATE notifications n
SET read_at = NULL
FROM (
    SELECT DISTINCT ON (x.subject_id) x.id
    FROM notifications x
    WHERE x.tenant_id = @tenant_id AND x.recipient_id = @recipient_id AND x.subject_id = ANY(@subject_ids::uuid[])
      AND coalesce(x.division_id, CASE WHEN x.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid
    ORDER BY x.subject_id, (x.archived_at IS NULL) DESC, x.created_at DESC, x.id DESC
) l
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.id = l.id AND n.read_at IS NOT NULL;

-- name: ArchiveNotificationSubjects :exec
UPDATE notifications
SET archived_at = coalesce(sqlc.narg(archived_at)::timestamptz, now()), snoozed_until = NULL, snooze_returned_at = NULL, snoozed_updates = NULL
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND subject_id = ANY(@subject_ids::uuid[]) AND NOT archived
  AND coalesce(division_id, CASE WHEN digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid;

-- name: UnarchiveNotificationSubjects :exec
UPDATE notifications n
SET archived_at = NULL, returned_at = now(),
    snoozed_until = (SELECT s.until FROM task_snoozes s WHERE s.tenant_id = n.tenant_id AND s.user_id = n.recipient_id
                     AND s.task_id = n.subject_id)
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.subject_id = ANY(@subject_ids::uuid[]) AND n.archived
  AND coalesce(n.division_id, CASE WHEN n.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid;

-- name: CountBulkNotificationSubjects :one
SELECT count(*)::integer
FROM (
    SELECT DISTINCT n.subject_id
    FROM (
        SELECT d.subject_id
        FROM notifications d
        WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
          AND NOT d.archived AND d.snoozed_until IS NULL AND d.received_at <= @cutoff::timestamptz
        UNION ALL
        SELECT o.subject_id
        FROM notifications o
        WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL
          AND o.digest_scope = 'organization' AND NOT o.archived AND o.received_at <= @cutoff::timestamptz
    ) n
    LIMIT @row_limit
) s;

-- name: CountBulkUnreadNotificationSubjects :one
SELECT count(*)::integer
FROM (
    SELECT DISTINCT n.subject_id
    FROM (
        SELECT d.subject_id
        FROM notifications d
        WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
          AND d.read_at IS NULL AND d.archived_at IS NULL AND d.snoozed_until IS NULL AND d.received_at <= @cutoff::timestamptz
        UNION ALL
        SELECT o.subject_id
        FROM notifications o
        WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL
          AND o.digest_scope = 'organization' AND o.read_at IS NULL AND o.archived_at IS NULL
          AND o.received_at <= @cutoff::timestamptz
    ) n
    LIMIT @row_limit
) s;

-- name: BulkReadNotifications :execrows
WITH s AS (
    SELECT DISTINCT n.subject_id
    FROM (
        SELECT d.subject_id
        FROM notifications d
        WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
          AND d.read_at IS NULL AND d.archived_at IS NULL AND d.snoozed_until IS NULL AND d.received_at <= @cutoff::timestamptz
        UNION ALL
        SELECT o.subject_id
        FROM notifications o
        WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL
          AND o.digest_scope = 'organization' AND o.read_at IS NULL AND o.archived_at IS NULL
          AND o.received_at <= @cutoff::timestamptz
    ) n
    LIMIT @batch_size
)
UPDATE notifications n
SET read_at = now(), snooze_returned_at = NULL, snoozed_updates = NULL
FROM s
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.subject_id = s.subject_id
  AND coalesce(n.division_id, CASE WHEN n.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid
  AND NOT n.archived AND n.snoozed_until IS NULL AND n.received_at <= @cutoff::timestamptz AND n.read_at IS NULL;

-- name: BulkArchiveNotifications :execrows
WITH s AS (
    SELECT DISTINCT n.subject_id
    FROM (
        SELECT d.subject_id
        FROM notifications d
        WHERE d.tenant_id = @tenant_id AND d.recipient_id = @recipient_id AND d.division_id = @division_id::uuid
          AND NOT d.archived AND d.snoozed_until IS NULL AND d.received_at <= @cutoff::timestamptz
        UNION ALL
        SELECT o.subject_id
        FROM notifications o
        WHERE o.tenant_id = @tenant_id AND o.recipient_id = @recipient_id AND o.division_id IS NULL
          AND o.digest_scope = 'organization' AND NOT o.archived AND o.received_at <= @cutoff::timestamptz
    ) n
    LIMIT @batch_size
)
UPDATE notifications n
SET archived_at = @cutoff::timestamptz, snooze_returned_at = NULL, snoozed_updates = NULL
FROM s
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.subject_id = s.subject_id
  AND coalesce(n.division_id, CASE WHEN n.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid
  AND NOT n.archived AND n.snoozed_until IS NULL AND n.received_at <= @cutoff::timestamptz;

-- name: ListOverfullInboxes :many
SELECT n.recipient_id, n.division_id::uuid AS division_id
FROM notifications n
WHERE n.tenant_id = @tenant_id AND NOT n.archived AND n.snoozed_until IS NULL AND n.division_id IS NOT NULL
GROUP BY n.recipient_id, n.division_id
HAVING count(*) > @max_active::bigint
ORDER BY n.recipient_id, n.division_id
LIMIT @row_limit;

-- name: ArchiveInboxOverflow :execrows
UPDATE notifications n
SET archived_at = now()
WHERE n.tenant_id = @tenant_id AND n.id = ANY(ARRAY(
    SELECT x.id
    FROM notifications x
    WHERE x.tenant_id = @tenant_id AND x.recipient_id = @recipient_id AND x.division_id = @division_id::uuid
      AND NOT x.archived AND x.snoozed_until IS NULL
    ORDER BY x.received_at DESC, x.subject_id DESC, x.id DESC
    OFFSET @max_active::bigint
    LIMIT @batch_size
));

-- name: PurgeReadNotifications :execrows
DELETE FROM notifications
WHERE id IN (
    SELECT n.id FROM notifications n
    WHERE n.tenant_id = @tenant_id AND n.read_at IS NOT NULL AND n.created_at < @before::timestamptz AND n.received_at < @before::timestamptz
      AND n.snoozed_until IS NULL
    LIMIT @batch_size);

-- name: PurgeOldNotifications :execrows
DELETE FROM notifications
WHERE id IN (
    SELECT n.id FROM notifications n
    WHERE n.tenant_id = @tenant_id AND n.created_at < @before::timestamptz AND n.received_at < @before::timestamptz
      AND n.snoozed_until IS NULL
    LIMIT @batch_size);

-- name: GetActiveSessionByID :one
SELECT id
FROM sessions
WHERE tenant_id = @tenant_id AND id = @id AND user_id = @user_id
  AND revoked_at IS NULL AND idle_expires_at > now() AND expires_at > now();

-- name: ListTaskCommentMentions :many
SELECT m.comment_id, m.user_id, u.display_name, u.tenant_role
FROM task_comment_mentions m
JOIN users u ON u.tenant_id = m.tenant_id AND u.id = m.user_id
WHERE m.tenant_id = @tenant_id AND m.comment_id = ANY(@comment_ids::uuid[])
ORDER BY m.comment_id, m.created_at, m.user_id;

-- name: ListDueSoonPairs :many
SELECT a.user_id, t.id AS task_id
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN task_assignees a ON a.tenant_id = t.tenant_id AND a.task_id = t.id
JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.user_id AND u.deactivated_at IS NULL
     AND u.identity_status = 'active' AND u.app_access_status = 'active'
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND task_is_open(t.status)
  AND task_in_due_scope(t.parent_task_id)
  AND t.due_date BETWEEN @today::date AND @tomorrow::date
  AND (a.user_id, t.id) > (@after_user_id::uuid, @after_task_id::uuid)
ORDER BY a.user_id, t.id
LIMIT @row_limit;

-- name: InsertDueSoonNotifications :execrows
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, snoozed_until)
SELECT t.tenant_id, a.user_id,
       CASE WHEN t.due_date = @today::date THEN 'due_today' ELSE 'due_tomorrow' END,
       t.id, t.division_id,
       md5(concat_ws(':', t.id::text, t.due_date::text, CASE WHEN t.due_date = @today::date THEN 'due_today' ELSE 'due_tomorrow' END))::uuid,
       (SELECT z.until FROM task_snoozes z WHERE z.tenant_id = t.tenant_id AND z.user_id = a.user_id AND z.task_id = t.id)
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN task_assignees a ON a.tenant_id = t.tenant_id AND a.task_id = t.id
JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.user_id AND u.deactivated_at IS NULL
     AND u.identity_status = 'active' AND u.app_access_status = 'active'
WHERE t.tenant_id = @tenant_id
  AND t.division_id = @division_id
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND task_is_open(t.status)
  AND task_in_due_scope(t.parent_task_id)
  AND t.due_date BETWEEN @today::date AND @tomorrow::date
  AND (a.user_id, t.id) IN (SELECT pu.user_id, pt.task_id
                            FROM unnest(@user_ids::uuid[]) WITH ORDINALITY AS pu(user_id, n)
                            JOIN unnest(@task_ids::uuid[]) WITH ORDINALITY AS pt(task_id, n) ON pt.n = pu.n)
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: InsertTaskStatusNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, division_id, source_id, actor_id, task_status, snoozed_until)
SELECT t.tenant_id, x.recipient_id, 'task_status_changed', t.id, t.division_id, @source_id::uuid, sqlc.narg(actor_id)::uuid,
       @task_status::text, (SELECT z.until FROM task_snoozes z WHERE z.tenant_id = t.tenant_id AND z.user_id = x.recipient_id AND z.task_id = t.id)
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
JOIN tasks t ON t.tenant_id = @tenant_id::uuid AND t.id = @task_id::uuid
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: InsertKpiNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, kpi_id, division_id, source_id, actor_id)
SELECT k.tenant_id, x.recipient_id, @kind::text, k.id, k.division_id, @source_id::uuid, sqlc.narg(actor_id)::uuid
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
JOIN kpis k ON k.tenant_id = @tenant_id::uuid AND k.id = @kpi_id::uuid
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: CollabKpiPicIDs :many
SELECT kp.user_id
FROM kpi_pics kp
JOIN kpis k ON k.tenant_id = kp.tenant_id AND k.id = kp.kpi_id AND k.deleted_at IS NULL
JOIN users u ON u.tenant_id = kp.tenant_id AND u.id = kp.user_id AND u.deactivated_at IS NULL
     AND u.identity_status = 'active' AND u.app_access_status = 'active'
WHERE kp.tenant_id = @tenant_id AND kp.kpi_id = @kpi_id
ORDER BY kp.user_id
LIMIT 10;

-- name: CollabKpis :many
SELECT k.id, k.name, k.division_id,
       EXISTS (SELECT 1 FROM kpi_pics kp
               WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id AND kp.user_id = @user_id::uuid)::boolean AS is_pic
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;

-- name: CollabDivisions :many
SELECT d.id, d.name
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = ANY(@ids::uuid[]) AND d.deleted_at IS NULL;

-- name: ExplicitTaskFollowerIDs :many
SELECT user_id
FROM task_followers
WHERE tenant_id = @tenant_id AND task_id = @task_id AND muted_at IS NULL AND reason IN ('manual', 'added')
ORDER BY user_id
LIMIT 500;

-- name: ListTaskFollowers :many
SELECT f.user_id, u.display_name, u.tenant_role, f.reason, f.added_by
FROM task_followers f
JOIN users u ON u.tenant_id = f.tenant_id AND u.id = f.user_id AND u.deactivated_at IS NULL
     AND u.identity_status = 'active' AND u.app_access_status = 'active'
WHERE f.tenant_id = @tenant_id AND f.task_id = @task_id AND f.muted_at IS NULL
ORDER BY lower(u.display_name), u.id
LIMIT 200;

-- name: AddTaskFollower :exec
INSERT INTO task_followers (tenant_id, task_id, user_id, reason, added_by)
VALUES (@tenant_id, @task_id, @user_id, 'added', @added_by)
ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE
SET reason = CASE WHEN task_followers.reason = 'manual' AND task_followers.muted_at IS NULL THEN 'manual' ELSE 'added' END,
    added_by = CASE WHEN task_followers.reason = 'manual' AND task_followers.muted_at IS NULL THEN NULL ELSE EXCLUDED.added_by END,
    muted_at = NULL;

-- name: RemoveTaskFollower :execrows
UPDATE task_followers
SET muted_at = now()
WHERE tenant_id = @tenant_id AND task_id = @task_id AND user_id = @user_id AND muted_at IS NULL;

-- name: InsertTeamDigestNotifications :execrows
WITH overdue AS (
    SELECT count(*)::integer AS n
    FROM tasks t
    WHERE t.tenant_id = @tenant_id
      AND t.division_id = @division_id
      AND t.deleted_at IS NULL
      AND task_is_open(t.status)
      AND task_in_due_scope(t.parent_task_id)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND t.due_date < @today::date
), pending AS (
    SELECT r.id, r.reviewer_pool, r.task_id, r.assignee_id, r.submitted_by
    FROM reviews r
    JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
    WHERE r.tenant_id = @tenant_id AND r.division_id = @division_id AND r.status = 'pending'
), recipients AS (
    SELECT dm.user_id
    FROM division_members dm
    JOIN users u ON u.tenant_id = dm.tenant_id AND u.id = dm.user_id
         AND u.deactivated_at IS NULL AND u.identity_status = 'active' AND u.app_access_status = 'active'
    JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id AND dm.role = 'supervisor'
), counts AS (
    SELECT rc.user_id,
           (SELECT o.n FROM overdue o)::integer AS overdue_count,
           (SELECT count(*)
            FROM pending pr
            WHERE pr.assignee_id <> rc.user_id
              AND pr.submitted_by <> rc.user_id
              AND NOT EXISTS (SELECT 1 FROM task_assignees xa
                              WHERE xa.tenant_id = @tenant_id AND xa.task_id = pr.task_id AND xa.user_id = rc.user_id)
              AND (CASE pr.reviewer_pool
                       WHEN 'supervisors' THEN true
                       WHEN 'assigned_reviewers' THEN EXISTS (SELECT 1 FROM review_reviewers rr
                                                              WHERE rr.tenant_id = @tenant_id AND rr.review_id = pr.id AND rr.user_id = rc.user_id)
                       WHEN 'task_reviewers' THEN EXISTS (SELECT 1 FROM task_reviewers tr
                                                          WHERE tr.tenant_id = @tenant_id AND tr.task_id = pr.task_id AND tr.user_id = rc.user_id)
                       ELSE false
                   END))::integer AS review_count
    FROM recipients rc
)
INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
SELECT @tenant_id::uuid, c.user_id, 'team_digest',
       md5(concat_ws(':', 'team_digest', c.user_id::text, (@today::date)::text, 'division', (@division_id::uuid)::text))::uuid,
       @division_id::uuid, 'division', c.overdue_count, c.review_count
FROM counts c
WHERE c.overdue_count + c.review_count > 0
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: InsertManagerDigestNotifications :execrows
WITH overdue AS (
    SELECT count(*)::integer AS n
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.deleted_at IS NULL
      AND task_is_open(t.status)
      AND task_in_due_scope(t.parent_task_id)
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND t.due_date < @today::date
), pending AS (
    SELECT r.id, r.reviewer_pool, r.task_id, r.assignee_id, r.submitted_by
    FROM reviews r
    JOIN divisions d ON d.tenant_id = r.tenant_id AND d.id = r.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
    WHERE r.tenant_id = @tenant_id AND r.status = 'pending'
), recipients AS (
    SELECT u.id AS user_id
    FROM users u
    WHERE u.tenant_id = @tenant_id
      AND u.tenant_role = 'manager'
      AND u.deactivated_at IS NULL
      AND u.identity_status = 'active'
      AND u.app_access_status = 'active'
), counts AS (
    SELECT rc.user_id,
           (SELECT o.n FROM overdue o)::integer AS overdue_count,
           (SELECT count(*)
            FROM pending pr
            WHERE pr.assignee_id <> rc.user_id
              AND pr.submitted_by <> rc.user_id
              AND NOT EXISTS (SELECT 1 FROM task_assignees xa
                              WHERE xa.tenant_id = @tenant_id AND xa.task_id = pr.task_id AND xa.user_id = rc.user_id)
              AND (CASE pr.reviewer_pool
                       WHEN 'managers' THEN true
                       WHEN 'assigned_reviewers' THEN EXISTS (SELECT 1 FROM review_reviewers rr
                                                              WHERE rr.tenant_id = @tenant_id AND rr.review_id = pr.id AND rr.user_id = rc.user_id)
                       WHEN 'task_reviewers' THEN EXISTS (SELECT 1 FROM task_reviewers tr
                                                          WHERE tr.tenant_id = @tenant_id AND tr.task_id = pr.task_id AND tr.user_id = rc.user_id)
                       ELSE false
                   END))::integer AS review_count
    FROM recipients rc
)
INSERT INTO notifications (tenant_id, recipient_id, kind, source_id, division_id, digest_scope, overdue_count, review_count)
SELECT @tenant_id::uuid, c.user_id, 'team_digest',
       md5(concat_ws(':', 'team_digest', c.user_id::text, (@today::date)::text, 'organization', ''))::uuid,
       NULL::uuid, 'organization', c.overdue_count, c.review_count
FROM counts c
WHERE c.overdue_count + c.review_count > 0
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: ListDigestDivisions :many
SELECT DISTINCT dm.division_id
FROM division_members dm
JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.role = 'supervisor'
ORDER BY dm.division_id
LIMIT 1000;

-- name: ListLiveDivisionIDs :many
SELECT d.id
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
ORDER BY d.id
LIMIT 1000;

-- name: MuteTaskFollowsAt :exec
INSERT INTO task_followers (tenant_id, task_id, user_id, reason, muted_at)
SELECT @tenant_id::uuid, x.task_id, @user_id::uuid, 'manual', @muted_at::timestamptz
FROM unnest(@task_ids::uuid[]) AS x(task_id)
ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET muted_at = coalesce(task_followers.muted_at, EXCLUDED.muted_at);

-- name: DeleteUndoneTaskFollow :exec
DELETE FROM task_followers
WHERE tenant_id = @tenant_id AND task_id = @task_id AND user_id = @user_id AND reason = 'manual' AND muted_at = @muted_at::timestamptz;

-- name: UnmuteUndoneTaskFollow :exec
UPDATE task_followers
SET muted_at = NULL
WHERE tenant_id = @tenant_id AND task_id = @task_id AND user_id = @user_id AND muted_at = @muted_at::timestamptz;

-- name: ListLiveSubtaskIDs :many
SELECT t.id
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.parent_task_id = @parent_id::uuid AND t.division_id = @division_id::uuid AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
ORDER BY t.id
LIMIT @row_limit;

-- name: ListUndoArchiveSubjects :many
SELECT DISTINCT n.subject_id::uuid AS subject_id
FROM notifications n
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.archived_at = @archived_at::timestamptz
  AND coalesce(n.division_id, CASE WHEN n.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid
  AND NOT (cardinality(@subject_ids::uuid[]) > 0 AND n.subject_id <> ALL(@subject_ids::uuid[]))
  AND n.subject_id > @after_id::uuid
ORDER BY 1
LIMIT @row_limit;

-- name: UndoArchiveNotifications :execrows
UPDATE notifications n
SET archived_at = NULL,
    snoozed_until = (SELECT s.until FROM task_snoozes s WHERE s.tenant_id = n.tenant_id AND s.user_id = n.recipient_id
                     AND s.task_id = n.subject_id)
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @recipient_id AND n.archived_at = @archived_at::timestamptz
  AND n.subject_id = ANY(@subject_ids::uuid[])
  AND coalesce(n.division_id, CASE WHEN n.digest_scope = 'organization' THEN @division_id::uuid END) = @division_id::uuid;

-- name: LockInboxBulk :exec
SELECT (SELECT count(pg_advisory_xact_lock(hashtextextended('inbox_bulk:' || k.user_id::text || ':' || k.division_id::text, 0)))
        FROM (SELECT @user_id::uuid AS user_id, @division_id::uuid AS division_id) k)
FROM tenants
WHERE id = @tenant_id;

-- name: HoldTaskForDecisionNotice :exec
SELECT t.id
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id
FOR KEY SHARE;

-- name: ReviewStatusForNotice :one
SELECT r.status
FROM reviews r
WHERE r.tenant_id = @tenant_id AND r.id = @id;

-- name: DeleteReviewDecisionNotifications :execrows
DELETE FROM notifications
WHERE tenant_id = @tenant_id AND task_id = @task_id::uuid AND source_id = @review_id::uuid
  AND kind IN ('review_approved', 'review_revision_requested', 'review_rejected', 'task_status_changed');

-- name: UnreadReviewRequestIDs :many
SELECT n.source_id
FROM notifications n
WHERE n.tenant_id = @tenant_id AND n.recipient_id = @viewer_id::uuid AND n.kind = 'review_requested'
  AND n.source_id = ANY(@review_ids::uuid[]) AND n.read_at IS NULL AND NOT n.archived AND n.snoozed_until IS NULL;

-- name: ReviewNotesForNotices :many
SELECT r.id, r.task_id, r.status, false AS requested, left(r.notes, 1000)::text AS note
FROM reviews r
WHERE r.tenant_id = @tenant_id AND r.id = ANY(@decided_ids::uuid[]) AND r.notes <> ''
UNION ALL
SELECT r.id, r.task_id, r.status, true AS requested, left(r.submit_notes, 1000)::text AS note
FROM reviews r
WHERE r.tenant_id = @tenant_id AND r.id = ANY(@requested_ids::uuid[]) AND r.submit_notes <> '';
