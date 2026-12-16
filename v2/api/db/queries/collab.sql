-- name: CollabTask :one
SELECT t.id, t.division_id, t.project_id, t.created_by, t.title
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL;

-- name: CollabTasks :many
SELECT t.id, t.division_id, t.project_id, t.created_by, t.title
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[]) AND t.deleted_at IS NULL;

-- name: CollabUserTaskFacts :many
SELECT u.id AS user_id, u.role,
       EXISTS (SELECT 1 FROM division_supervisors ds
               JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL
               WHERE ds.tenant_id = u.tenant_id AND ds.user_id = u.id AND ds.division_id = @division_id::uuid)::boolean AS supervises,
       EXISTS (SELECT 1 FROM team_members tm
               JOIN teams tt ON tt.tenant_id = tm.tenant_id AND tt.id = tm.team_id AND tt.deleted_at IS NULL
               WHERE tm.tenant_id = u.tenant_id AND tm.user_id = u.id AND tt.division_id = @division_id::uuid)::boolean AS division_member,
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
SELECT c.id, c.task_id, c.author_id, u.display_name AS author_name, u.role AS author_role, c.body, c.created_at,
       c.edited_at, c.deleted_at, c.version
FROM task_comments c
JOIN users u ON u.tenant_id = c.tenant_id AND u.id = c.author_id
WHERE c.tenant_id = @tenant_id AND c.task_id = @task_id
  AND (c.created_at, c.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY c.created_at, c.id
LIMIT @row_limit;

-- name: ListTaskCommentsBefore :many
SELECT c.id, c.task_id, c.author_id, u.display_name AS author_name, u.role AS author_role, c.body, c.created_at,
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
SELECT u.id, u.display_name, u.role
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
SELECT u.id, u.display_name, u.role, min(x.rank)::integer AS rank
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
    SELECT tm.user_id, 4 FROM team_members tm
    JOIN teams tt ON tt.tenant_id = tm.tenant_id AND tt.id = tm.team_id AND tt.deleted_at IS NULL
    WHERE tm.tenant_id = @tenant_id AND tt.division_id = @division_id::uuid AND @wide::boolean
    UNION ALL
    SELECT ds.user_id, 4 FROM division_supervisors ds
    WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id::uuid AND @wide::boolean
) x
JOIN users u ON u.tenant_id = @tenant_id AND u.id = x.user_id
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.identity_status = 'active'
  AND u.app_access_status = 'active'
  AND strpos(lower(u.display_name), @q::text) > 0
GROUP BY u.id, u.display_name, u.role
ORDER BY min(x.rank), lower(u.display_name), u.id
LIMIT 60;

-- name: InsertNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, source_id, actor_id)
SELECT @tenant_id::uuid, x.recipient_id, @kind::text, @task_id::uuid, @source_id::uuid, sqlc.narg(actor_id)::uuid
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: ListNotificationGroupsBefore :many
SELECT g.subject_id, g.latest_at, g.unread_count, g.total_count,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.task_id, n.kpi_id, n.division_id,
       n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    SELECT x.subject_id, max(x.created_at)::timestamptz AS latest_at,
           count(*) FILTER (WHERE x.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count
    FROM notifications x
    WHERE x.tenant_id = @tenant_id AND x.recipient_id = @recipient_id
    GROUP BY x.subject_id
) g
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.task_id, y.kpi_id, y.division_id,
           y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
WHERE g.unread_count >= @min_unread::integer
  AND (g.latest_at, g.subject_id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY g.latest_at DESC, g.subject_id DESC
LIMIT @row_limit;

-- name: ListNotificationGroupsAfter :many
SELECT g.subject_id, g.latest_at, g.unread_count, g.total_count,
       n.id, n.kind, n.source_id, n.actor_id, n.created_at, n.read_at, n.task_id, n.kpi_id, n.division_id,
       n.digest_scope, n.task_status, n.overdue_count, n.review_count
FROM (
    SELECT x.subject_id, max(x.created_at)::timestamptz AS latest_at,
           count(*) FILTER (WHERE x.read_at IS NULL)::integer AS unread_count, count(*)::integer AS total_count
    FROM notifications x
    WHERE x.tenant_id = @tenant_id AND x.recipient_id = @recipient_id
    GROUP BY x.subject_id
) g
CROSS JOIN LATERAL (
    SELECT y.id, y.kind, y.source_id, y.actor_id, y.created_at, y.read_at, y.task_id, y.kpi_id, y.division_id,
           y.digest_scope, y.task_status, y.overdue_count, y.review_count
    FROM notifications y
    WHERE y.tenant_id = @tenant_id AND y.recipient_id = @recipient_id AND y.subject_id = g.subject_id
    ORDER BY y.created_at DESC, y.id DESC
    LIMIT 1
) n
WHERE g.unread_count >= @min_unread::integer
  AND (g.latest_at, g.subject_id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY g.latest_at, g.subject_id
LIMIT @row_limit;

-- name: NotificationGroupLatestAt :one
SELECT max(created_at)::timestamptz AS latest_at
FROM notifications
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND subject_id = @subject_id::uuid;

-- name: ListUnreadNotificationSubjects :many
SELECT id, subject_id, task_id, kpi_id, division_id, digest_scope
FROM notifications
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND read_at IS NULL
ORDER BY created_at DESC
LIMIT 100;

-- name: MarkNotificationsReadForSubjects :exec
UPDATE notifications
SET read_at = now()
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND subject_id = ANY(@subject_ids::uuid[]) AND read_at IS NULL;

-- name: MarkAllNotificationsRead :exec
UPDATE notifications
SET read_at = now()
WHERE tenant_id = @tenant_id AND recipient_id = @recipient_id AND read_at IS NULL;

-- name: PurgeReadNotifications :execrows
DELETE FROM notifications
WHERE id IN (
    SELECT n.id FROM notifications n
    WHERE n.tenant_id = @tenant_id AND n.read_at IS NOT NULL AND n.created_at < @before::timestamptz
    LIMIT @batch_size);

-- name: PurgeOldNotifications :execrows
DELETE FROM notifications
WHERE id IN (
    SELECT n.id FROM notifications n
    WHERE n.tenant_id = @tenant_id AND n.created_at < @before::timestamptz
    LIMIT @batch_size);

-- name: GetActiveSessionByID :one
SELECT id
FROM sessions
WHERE tenant_id = @tenant_id AND id = @id AND user_id = @user_id
  AND revoked_at IS NULL AND idle_expires_at > now() AND expires_at > now();

-- name: ListTaskCommentMentions :many
SELECT m.comment_id, m.user_id, u.display_name, u.role
FROM task_comment_mentions m
JOIN users u ON u.tenant_id = m.tenant_id AND u.id = m.user_id
WHERE m.tenant_id = @tenant_id AND m.comment_id = ANY(@comment_ids::uuid[])
ORDER BY m.comment_id, m.created_at, m.user_id;

-- name: InsertDueSoonNotifications :execrows
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, source_id)
SELECT t.tenant_id, a.user_id,
       CASE WHEN t.due_date = @today::date THEN 'due_today' ELSE 'due_tomorrow' END,
       t.id,
       md5(concat_ws(':', t.id::text, t.due_date::text, CASE WHEN t.due_date = @today::date THEN 'due_today' ELSE 'due_tomorrow' END))::uuid
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
JOIN task_assignees a ON a.tenant_id = t.tenant_id AND a.task_id = t.id
JOIN users u ON u.tenant_id = a.tenant_id AND u.id = a.user_id AND u.deactivated_at IS NULL
     AND u.identity_status = 'active' AND u.app_access_status = 'active'
WHERE t.tenant_id = @tenant_id
  AND t.deleted_at IS NULL
  AND t.archived_at IS NULL
  AND t.status IN ('todo', 'in_progress', 'review')
  AND t.due_date BETWEEN @today::date AND @tomorrow::date
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: InsertTaskStatusNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, task_id, source_id, actor_id, task_status)
SELECT @tenant_id::uuid, x.recipient_id, 'task_status_changed', @task_id::uuid, @source_id::uuid, sqlc.narg(actor_id)::uuid,
       @task_status::text
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;

-- name: InsertKpiNotifications :exec
INSERT INTO notifications (tenant_id, recipient_id, kind, kpi_id, source_id, actor_id)
SELECT @tenant_id::uuid, x.recipient_id, @kind::text, @kpi_id::uuid, @source_id::uuid, sqlc.narg(actor_id)::uuid
FROM unnest(@recipient_ids::uuid[]) AS x(recipient_id)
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
SELECT f.user_id, u.display_name, u.role, f.reason, f.added_by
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
    SELECT t.division_id, count(*)::integer AS n
    FROM tasks t
    JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE t.tenant_id = @tenant_id
      AND t.deleted_at IS NULL
      AND t.status IN ('todo', 'in_progress', 'review')
      AND NOT EXISTS (SELECT 1 FROM projects cp WHERE cp.tenant_id = t.tenant_id AND cp.id = t.project_id AND cp.status <> 'active')
      AND t.due_date < @today::date
    GROUP BY t.division_id
), pending AS (
    SELECT r.id, r.division_id, r.reviewer_pool, r.task_id, r.assignee_id, r.submitted_by
    FROM reviews r
    JOIN divisions d ON d.tenant_id = r.tenant_id AND d.id = r.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
    WHERE r.tenant_id = @tenant_id AND r.status = 'pending'
), people AS (
    SELECT u.id, u.role
    FROM users u
    WHERE u.tenant_id = @tenant_id
      AND u.role IN ('supervisor', 'manager')
      AND u.deactivated_at IS NULL
      AND u.identity_status = 'active'
      AND u.app_access_status = 'active'
), recipients AS (
    SELECT ds.user_id, ds.division_id, 'division'::text AS scope
    FROM division_supervisors ds
    JOIN people pp ON pp.id = ds.user_id AND pp.role = 'supervisor'
    JOIN divisions d ON d.tenant_id = ds.tenant_id AND d.id = ds.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
    WHERE ds.tenant_id = @tenant_id
    UNION ALL
    SELECT pp.id, NULL::uuid, 'organization'::text
    FROM people pp
    WHERE pp.role = 'manager'
), counts AS (
    SELECT rc.user_id, rc.division_id, rc.scope,
           (CASE WHEN rc.scope = 'division'
                 THEN coalesce((SELECT o.n FROM overdue o WHERE o.division_id = rc.division_id), 0)
                 ELSE coalesce((SELECT sum(o.n) FROM overdue o), 0) END)::integer AS overdue_count,
           (SELECT count(*)
            FROM pending pr
            WHERE pr.division_id = coalesce(rc.division_id, pr.division_id)
              AND pr.assignee_id <> rc.user_id
              AND pr.submitted_by <> rc.user_id
              AND NOT EXISTS (SELECT 1 FROM task_assignees xa
                              WHERE xa.tenant_id = @tenant_id AND xa.task_id = pr.task_id AND xa.user_id = rc.user_id)
              AND (CASE pr.reviewer_pool
                       WHEN 'division_supervisors' THEN rc.scope = 'division'
                       WHEN 'managers' THEN rc.scope = 'organization'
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
       md5(concat_ws(':', 'team_digest', c.user_id::text, (@today::date)::text, c.scope, coalesce(c.division_id::text, '')))::uuid,
       c.division_id, c.scope, c.overdue_count, c.review_count
FROM counts c
WHERE c.overdue_count + c.review_count > 0
ON CONFLICT (tenant_id, recipient_id, kind, source_id) DO NOTHING;
