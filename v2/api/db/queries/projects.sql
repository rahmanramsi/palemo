-- name: ListProjects :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) > (@after_date::date, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.finish_date, s.id
LIMIT @row_limit;

-- name: ListProjectsBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) < (@before_date::date, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.finish_date DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByStart :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) > (@after_date::date, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.start_date, s.id
LIMIT @row_limit;

-- name: ListProjectsByStartBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) < (@before_date::date, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.start_date DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByName :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) > (@after_name::text, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name, s.id
LIMIT @row_limit;

-- name: ListProjectsByNameBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) < (@before_name::text, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByNameLast :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByCreated :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.created_at, s.id
LIMIT @row_limit;

-- name: ListProjectsByCreatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.created_at DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByUpdated :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.updated_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.updated_at, s.id
LIMIT @row_limit;

-- name: ListProjectsByUpdatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
               (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.updated_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.updated_at DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsPage :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) > (@after_date::date, @after_id::uuid)
    ORDER BY p.finish_date, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.finish_date, s.id;

-- name: ListProjectsPageBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) < (@before_date::date, @before_id::uuid)
    ORDER BY p.finish_date DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.finish_date DESC, s.id DESC;

-- name: ListProjectsPageByStart :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) > (@after_date::date, @after_id::uuid)
    ORDER BY p.start_date, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.start_date, s.id;

-- name: ListProjectsPageByStartBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) < (@before_date::date, @before_id::uuid)
    ORDER BY p.start_date DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.start_date DESC, s.id DESC;

-- name: ListProjectsPageByName :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) > (@after_name::text, @after_id::uuid)
    ORDER BY p.name, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name, s.id;

-- name: ListProjectsPageByNameBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) < (@before_name::text, @before_id::uuid)
    ORDER BY p.name DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name DESC, s.id DESC;

-- name: ListProjectsPageByNameLast :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
    ORDER BY p.name DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name DESC, s.id DESC;

-- name: ListProjectsPageByCreated :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
    ORDER BY p.created_at, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.created_at, s.id;

-- name: ListProjectsPageByCreatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.created_at DESC, s.id DESC;

-- name: ListProjectsPageByUpdated :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.updated_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
    ORDER BY p.updated_at, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.updated_at, s.id;

-- name: ListProjectsPageByUpdatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.status, s.start_date, s.finish_date,
       s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
           p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.division_id = @division_id
      AND p.status = ANY(@statuses::text[])
      AND CASE WHEN @mine::boolean THEN EXISTS (
          SELECT 1 FROM project_people pp
          WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
          ELSE true END
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.updated_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
    ORDER BY p.updated_at DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.updated_at DESC, s.id DESC;

-- name: ListProjectsCompact :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.finish_date, p.id) > (@after_date::date, @after_id::uuid)
ORDER BY p.finish_date, p.id
LIMIT @row_limit;

-- name: ListProjectsCompactBefore :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.finish_date, p.id) < (@before_date::date, @before_id::uuid)
ORDER BY p.finish_date DESC, p.id DESC
LIMIT @row_limit;

-- name: ListProjectsCompactByStart :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.start_date, p.id) > (@after_date::date, @after_id::uuid)
ORDER BY p.start_date, p.id
LIMIT @row_limit;

-- name: ListProjectsCompactByStartBefore :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.start_date, p.id) < (@before_date::date, @before_id::uuid)
ORDER BY p.start_date DESC, p.id DESC
LIMIT @row_limit;

-- name: ListProjectsCompactByName :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.name, p.id) > (@after_name::text, @after_id::uuid)
ORDER BY p.name, p.id
LIMIT @row_limit;

-- name: ListProjectsCompactByNameBefore :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.name, p.id) < (@before_name::text, @before_id::uuid)
ORDER BY p.name DESC, p.id DESC
LIMIT @row_limit;

-- name: ListProjectsCompactByNameLast :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
ORDER BY p.name DESC, p.id DESC
LIMIT @row_limit;

-- name: ListProjectsCompactByCreated :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.created_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY p.created_at, p.id
LIMIT @row_limit;

-- name: ListProjectsCompactByCreatedBefore :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.created_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY p.created_at DESC, p.id DESC
LIMIT @row_limit;

-- name: ListProjectsCompactByUpdated :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.updated_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY p.updated_at, p.id
LIMIT @row_limit;

-- name: ListProjectsCompactByUpdatedBefore :many
SELECT p.id, p.division_id, p.name, p.status, p.start_date, p.finish_date, p.created_at, p.updated_at
FROM projects p
WHERE p.tenant_id = @tenant_id
  AND p.deleted_at IS NULL
  AND p.division_id = @division_id
  AND p.status = ANY(@statuses::text[])
  AND CASE WHEN @mine::boolean THEN EXISTS (
      SELECT 1 FROM project_people pp
      WHERE pp.tenant_id = p.tenant_id AND pp.project_id = p.id AND pp.user_id = @user_id AND pp.is_pic)
      ELSE true END
  AND strpos(lower(p.name), @q::text) > 0
  AND (p.updated_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY p.updated_at DESC, p.id DESC
LIMIT @row_limit;

-- name: GetProject :one
SELECT p.id, p.division_id, p.name, p.description, p.status, p.start_date, p.finish_date,
       p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
       c.tasks_total, c.tasks_done
FROM projects p
CROSS JOIN LATERAL (
    SELECT (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id)))::integer AS tasks_total,
           (count(*) FILTER (WHERE task_counts_total(t.status, t.parent_task_id) AND task_counts_done(t.status, t.review_required, t.tenant_id, t.id)))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
WHERE p.tenant_id = @tenant_id
  AND p.id = @id
  AND p.deleted_at IS NULL;

-- name: LockProject :one
SELECT id, division_id, name, description, status, start_date, finish_date, created_by, version, completed_at,
       status_reason, status_changed_by, passed_finish_date
FROM projects
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
FOR UPDATE;

-- name: CreateProject :one
INSERT INTO projects (tenant_id, division_id, name, description, start_date, finish_date,
                      created_by)
VALUES (@tenant_id, @division_id, @name, sqlc.narg(description), @start_date, @finish_date,
        @created_by)
RETURNING id;

-- name: UpdateProject :one
UPDATE projects
SET name         = coalesce(sqlc.narg(name), name),
    description  = CASE WHEN @set_description::boolean THEN sqlc.narg(description) ELSE description END,
    start_date   = coalesce(sqlc.narg(start_date), start_date),
    finish_date  = coalesce(sqlc.narg(finish_date), finish_date),
    status       = coalesce(sqlc.narg(status), status),
    completed_at = CASE WHEN coalesce(sqlc.narg(status), status) = 'completed' THEN coalesce(completed_at, now()) ELSE NULL END,
    status_changed_at = CASE WHEN @status_changed::boolean THEN now() ELSE status_changed_at END,
    status_changed_by = CASE WHEN @status_changed::boolean THEN sqlc.narg(status_changed_by)::uuid ELSE status_changed_by END,
    status_reason     = CASE WHEN @set_status_reason::boolean THEN sqlc.narg(status_reason)::text ELSE status_reason END,
    version      = version + 1
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
  AND version = @version
RETURNING id, version;

-- name: BumpProjectVersion :one
UPDATE projects
SET version = version + 1
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
RETURNING version;

-- name: SoftDeleteProject :execrows
UPDATE projects
SET deleted_at = now(), version = version + 1
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL;

-- name: ProjectHasTasks :one
SELECT EXISTS (
    SELECT 1 FROM tasks
    WHERE tenant_id = @tenant_id
      AND project_id = @project_id
      AND deleted_at IS NULL)::boolean AS has_tasks;

-- name: ListProjectPeople :many
SELECT pp.user_id, u.display_name, u.tenant_role AS user_tenant_role, dm.role AS user_division_role, pp.role, pp.is_pic
FROM project_people pp
JOIN users u ON u.tenant_id = pp.tenant_id AND u.id = pp.user_id
JOIN projects p ON p.tenant_id = pp.tenant_id AND p.id = pp.project_id
LEFT JOIN division_members dm ON dm.tenant_id = pp.tenant_id AND dm.division_id = p.division_id AND dm.user_id = pp.user_id
WHERE pp.tenant_id = @tenant_id
  AND pp.project_id = @project_id
ORDER BY pp.role, u.display_name, pp.user_id
LIMIT 400;

-- name: DeleteProjectPeople :many
DELETE FROM project_people
WHERE tenant_id = @tenant_id
  AND project_id = @project_id
RETURNING user_id, role, is_pic;

-- name: InsertProjectPeople :execrows
INSERT INTO project_people (tenant_id, project_id, user_id, role, is_pic)
SELECT @tenant_id, @project_id, unnest(@user_ids::uuid[]), unnest(@roles::text[]), unnest(@is_pics::boolean[]);

-- name: ProjectAssignableUsers :many
SELECT u.id
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.id = ANY(@user_ids::uuid[])
  AND u.id IN (
      SELECT a.id FROM users a
      WHERE a.tenant_id = @tenant_id AND a.tenant_role IN ('admin', 'manager') AND a.id = ANY(@user_ids::uuid[])
      UNION
      SELECT dm.user_id
      FROM division_members dm
      WHERE dm.tenant_id = @tenant_id AND dm.division_id = @division_id AND dm.user_id = ANY(@user_ids::uuid[]));

-- name: ProjectDivisionExists :one
SELECT EXISTS (
    SELECT 1 FROM divisions
    WHERE tenant_id = @tenant_id
      AND id = @id
      AND deleted_at IS NULL)::boolean AS found;

-- name: ProjectsCompletionBlockers :many
SELECT t.project_id::uuid AS project_id,
       bool_or(task_counts_open(t.status, t.parent_task_id))::boolean AS has_open_tasks,
       bool_or(EXISTS (
           SELECT 1 FROM reviews r
           WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.status = 'pending'))::boolean AS has_pending_reviews
FROM tasks t
WHERE t.tenant_id = @tenant_id
  AND t.project_id = ANY(@project_ids::uuid[])
  AND t.deleted_at IS NULL
  AND t.parent_task_id IS NULL
GROUP BY t.project_id;

-- name: ProjectsStatusMeta :many
SELECT p.id, p.status_changed_at, p.status_changed_by, sb.display_name AS status_changed_by_name,
       p.finish_date, p.finish_date_set_on, p.passed_finish_date, p.status_reason, cb.display_name AS created_by_name
FROM projects p
LEFT JOIN users sb ON sb.tenant_id = p.tenant_id AND sb.id = p.status_changed_by
LEFT JOIN users cb ON cb.tenant_id = p.tenant_id AND cb.id = p.created_by
WHERE p.tenant_id = @tenant_id
  AND p.id = ANY(@ids::uuid[]);
