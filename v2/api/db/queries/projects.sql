-- projects queries (owner: projects domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
-- Progress and risk: tasks_total / tasks_done come from one LATERAL aggregate
-- per project row inside the same statement (never a query per row). risk
-- uses the SQL mirror of internal/progress (migration 000008); a project
-- that is not active (completed, cancelled) is on_track. today is always a
-- parameter (organization time zone), never now().
-- Every read/write shares the same column list so the row types convert.
-- W3 list sort/search: one query per sort key and direction so each keeps a
-- plain index-ordered row comparison: ''/ByStart/ByName/ByCreated =
-- (finish_date|start_date|name|created_at, id); After = ascending after the
-- boundary, Before = descending before it, Last = descending first page of
-- sort=-name (dates/timestamps use infinity sentinels). q: lower-cased
-- literal substring ('' = no filter), strpos(lower(name), q) > 0, a filter
-- on the keyset scan. Indexes projects_finish_idx and 000013.

-- name: ListProjects :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) > (@after_date::date, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.finish_date, s.id
LIMIT @row_limit;

-- name: ListProjectsBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) < (@before_date::date, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.finish_date DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByStart :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) > (@after_date::date, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.start_date, s.id
LIMIT @row_limit;

-- name: ListProjectsByStartBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) < (@before_date::date, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.start_date DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByName :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) > (@after_name::text, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name, s.id
LIMIT @row_limit;

-- name: ListProjectsByNameBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) < (@before_name::text, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByNameLast :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.name DESC, s.id DESC
LIMIT @row_limit;

-- name: ListProjectsByCreated :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.created_at, s.id
LIMIT @row_limit;

-- name: ListProjectsByCreatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       s.tasks_total, s.tasks_done, s.risk
FROM (
    SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
           c.tasks_total, c.tasks_done,
           (CASE WHEN p.status <> 'active' THEN 'on_track'
                 ELSE progress_risk(
                     CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                     progress_span_elapsed(p.start_date, p.finish_date, @today::date),
                     @today::date > p.finish_date) END)::text AS risk
    FROM projects p
    CROSS JOIN LATERAL (
        SELECT count(*)::integer AS tasks_total,
               (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
        FROM tasks t
        WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
) s
WHERE s.risk = coalesce(sqlc.narg(risk)::text, s.risk)
ORDER BY s.created_at DESC, s.id DESC
LIMIT @row_limit;

-- Without ?risk=: page first (projects only, index order, at most row_limit rows), then the
-- task counts and risk for that page only. ListProjects/ListProjectsBefore (risk computed
-- for every visible project before the LIMIT) are used only when ?risk= is set.
-- name: ListProjectsPage :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) > (@after_date::date, @after_id::uuid)
    ORDER BY p.finish_date, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.finish_date, s.id;

-- name: ListProjectsPageBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.finish_date, p.id) < (@before_date::date, @before_id::uuid)
    ORDER BY p.finish_date DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.finish_date DESC, s.id DESC;

-- name: ListProjectsPageByStart :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) > (@after_date::date, @after_id::uuid)
    ORDER BY p.start_date, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.start_date, s.id;

-- name: ListProjectsPageByStartBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.start_date, p.id) < (@before_date::date, @before_id::uuid)
    ORDER BY p.start_date DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.start_date DESC, s.id DESC;

-- name: ListProjectsPageByName :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) > (@after_name::text, @after_id::uuid)
    ORDER BY p.name, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name, s.id;

-- name: ListProjectsPageByNameBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.name, p.id) < (@before_name::text, @before_id::uuid)
    ORDER BY p.name DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name DESC, s.id DESC;

-- name: ListProjectsPageByNameLast :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
    ORDER BY p.name DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.name DESC, s.id DESC;

-- name: ListProjectsPageByCreated :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) > (@after_at::timestamptz, @after_id::uuid)
    ORDER BY p.created_at, p.id
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.created_at, s.id;

-- name: ListProjectsPageByCreatedBefore :many
SELECT s.id, s.division_id, s.name, s.description, s.type, s.status, s.start_date, s.finish_date,
       s.template_id, s.completed_at, s.version, s.created_by, s.created_at, s.updated_at,
       c.tasks_total, c.tasks_done,
       (CASE WHEN s.status <> 'active' THEN 'on_track'
             ELSE progress_risk(
                 CASE WHEN c.tasks_total = 0 THEN 0::float8 ELSE c.tasks_done::float8 / c.tasks_total::float8 * 100 END,
                 progress_span_elapsed(s.start_date, s.finish_date, @today::date),
                 @today::date > s.finish_date) END)::text AS risk
FROM (
    SELECT p.tenant_id, p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
           p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL AND @hide_archived::boolean))
      AND p.deleted_at IS NULL
      AND p.division_id = ANY(coalesce(sqlc.narg(division_ids)::uuid[], ARRAY[p.division_id]))
      AND p.status = coalesce(sqlc.narg(status)::text, p.status)
      AND strpos(lower(p.name), @q::text) > 0
      AND (p.created_at, p.id) < (@before_at::timestamptz, @before_id::uuid)
    ORDER BY p.created_at DESC, p.id DESC
    LIMIT @row_limit
) s
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = s.tenant_id AND t.project_id = s.id AND t.deleted_at IS NULL) c
ORDER BY s.created_at DESC, s.id DESC;

-- name: GetProject :one
SELECT p.id, p.division_id, p.name, p.description, p.type, p.status, p.start_date, p.finish_date,
       p.template_id, p.completed_at, p.version, p.created_by, p.created_at, p.updated_at,
       c.tasks_total, c.tasks_done
FROM projects p
CROSS JOIN LATERAL (
    SELECT count(*)::integer AS tasks_total,
           (count(*) FILTER (WHERE t.status = 'done'))::integer AS tasks_done
    FROM tasks t
    WHERE t.tenant_id = p.tenant_id AND t.project_id = p.id AND t.deleted_at IS NULL) c
WHERE p.tenant_id = @tenant_id
  AND p.id = @id
  AND p.deleted_at IS NULL;

-- Row lock for If-Match writes (update, delete, people).
-- name: LockProject :one
SELECT id, division_id, name, description, type, status, start_date, finish_date, created_by, version, completed_at,
       status_reason, status_changed_by
FROM projects
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
FOR UPDATE;

-- name: CreateProject :one
INSERT INTO projects (tenant_id, division_id, name, description, type, start_date, finish_date,
                      template_id, source, created_by)
VALUES (@tenant_id, @division_id, @name, sqlc.narg(description), sqlc.narg(type), @start_date, @finish_date,
        sqlc.narg(template_id), @source, @created_by)
RETURNING id;

-- PATCH after LockProject + version check. NULL name/dates/status = unchanged;
-- set_* flags write the nullable members (NULL clears). completed_at is kept
-- only while the status stays completed.
-- name: UpdateProject :one
UPDATE projects
SET name         = coalesce(sqlc.narg(name), name),
    description  = CASE WHEN @set_description::boolean THEN sqlc.narg(description) ELSE description END,
    type         = CASE WHEN @set_type::boolean THEN sqlc.narg(type) ELSE type END,
    start_date   = coalesce(sqlc.narg(start_date), start_date),
    finish_date  = coalesce(sqlc.narg(finish_date), finish_date),
    status       = coalesce(sqlc.narg(status), status),
    -- completed_at: set when the project becomes completed, kept while it stays
    -- completed, cleared otherwise (reopen/cancel).
    completed_at = CASE WHEN coalesce(sqlc.narg(status), status) = 'completed' THEN coalesce(completed_at, now()) ELSE NULL END,
    -- status who/when/why (000027): the service decides (it holds the row lock and the
    -- current status): status_changed = the status really changes; set_status_reason writes
    -- status_reason (NULL clears it).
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

-- Tasks copied from a template (createProject with template_id), one
-- statement for the whole structure (bounded by the template limits).
-- The arrays are parallel; empty description = NULL.
-- name: InsertProjectTasks :many
INSERT INTO tasks (tenant_id, division_id, project_id, title, description, start_date, due_date, position, created_by)
SELECT @tenant_id, @division_id, @project_id,
       unnest(@titles::text[]), nullif(unnest(@descriptions::text[]), ''),
       unnest(@start_dates::date[]), unnest(@due_dates::date[]), unnest(@positions::integer[]), @created_by
RETURNING id, position;

-- name: InsertProjectChecklistItems :execrows
INSERT INTO checklist_items (tenant_id, task_id, title, position)
SELECT @tenant_id, unnest(@task_ids::uuid[]), unnest(@titles::text[]), unnest(@positions::integer[]);

-- People of a project (bounded by PeoplePut maxItems 200).
-- name: ListProjectPeople :many
SELECT pp.user_id, u.display_name, u.role AS user_role, pp.role
FROM project_people pp
JOIN users u ON u.tenant_id = pp.tenant_id AND u.id = pp.user_id
WHERE pp.tenant_id = @tenant_id
  AND pp.project_id = @project_id
ORDER BY pp.role, u.display_name, pp.user_id
LIMIT 400;

-- name: DeleteProjectPeople :many
DELETE FROM project_people
WHERE tenant_id = @tenant_id
  AND project_id = @project_id
RETURNING user_id, role;

-- name: InsertProjectPeople :execrows
INSERT INTO project_people (tenant_id, project_id, user_id, role)
SELECT @tenant_id, @project_id, unnest(@user_ids::uuid[]), unnest(@roles::text[]);

-- Users of ids that may be assigned to a project of division_id: active
-- users of this tenant who are admin or manager, a team member of the
-- division, or a supervisor of the division (role supervisor).
-- name: ProjectAssignableUsers :many
SELECT u.id
FROM users u
WHERE u.tenant_id = @tenant_id
  AND u.deactivated_at IS NULL
  AND u.id = ANY(@user_ids::uuid[])
  AND u.id IN (
      SELECT a.id FROM users a
      WHERE a.tenant_id = @tenant_id AND a.role IN ('admin', 'manager') AND a.id = ANY(@user_ids::uuid[])
      UNION
      SELECT tm.user_id
      FROM team_members tm
      JOIN teams t ON t.tenant_id = tm.tenant_id AND t.id = tm.team_id AND t.deleted_at IS NULL
      WHERE tm.tenant_id = @tenant_id AND t.division_id = @division_id
      UNION
      SELECT ds.user_id
      FROM division_supervisors ds
      JOIN users s ON s.tenant_id = ds.tenant_id AND s.id = ds.user_id AND s.role = 'supervisor'
      WHERE ds.tenant_id = @tenant_id AND ds.division_id = @division_id);

-- name: ProjectDivisionExists :one
SELECT EXISTS (
    SELECT 1 FROM divisions
    WHERE tenant_id = @tenant_id
      AND id = @id
      AND deleted_at IS NULL)::boolean AS found;

-- What blocks completing or closing projects (PATCH status completed|cancelled → 409
-- project_has_pending_reviews / project_has_open_tasks; ProjectPermissions.can_complete): per
-- project, whether a live task is open (not done/rejected) and whether a live task has a pending
-- review. One aggregate for a whole list page (project_ids bounded by the page limit; indexes
-- tasks_project_idx, reviews_task_pending_uidx). Projects without live tasks return no row
-- (nothing blocks them). Under the project row lock (LockProject) the answer is stable: task
-- create/update/submit take FOR SHARE on the project (TaskProjectParent).
-- name: ProjectsCompletionBlockers :many
SELECT t.project_id::uuid AS project_id,
       bool_or(t.status NOT IN ('done', 'rejected'))::boolean AS has_open_tasks,
       bool_or(EXISTS (
           SELECT 1 FROM reviews r
           WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id AND r.status = 'pending'))::boolean AS has_pending_reviews
FROM tasks t
WHERE t.tenant_id = @tenant_id
  AND t.project_id = ANY(@project_ids::uuid[])
  AND t.deleted_at IS NULL
GROUP BY t.project_id;

-- Per-page project facts that the list/detail rows do not carry (000027): who/when/why of the
-- last status change and the creator's name, for a whole page in ONE statement (no N+1).
-- Users are joined on the (tenant_id, id) key; a missing user yields NULL names.
-- name: ProjectsStatusMeta :many
SELECT p.id, p.status_changed_at, p.status_changed_by, sb.display_name AS status_changed_by_name,
       p.status_reason, cb.display_name AS created_by_name
FROM projects p
LEFT JOIN users sb ON sb.tenant_id = p.tenant_id AND sb.id = p.status_changed_by
LEFT JOIN users cb ON cb.tenant_id = p.tenant_id AND cb.id = p.created_by
WHERE p.tenant_id = @tenant_id
  AND p.id = ANY(@ids::uuid[]);
