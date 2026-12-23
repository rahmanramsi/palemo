-- name: InsertRecurringSeries :one
INSERT INTO recurring_series (tenant_id, division_id, kpi_id, project_id, title, description, priority, assignee_ids,
                              reviewer_ids, review_required, frequency, weekdays, month_day, non_working_day_rule,
                              start_date, end_date, due_offset_days, created_by)
VALUES (@tenant_id, @division_id, sqlc.narg(kpi_id), sqlc.narg(project_id), @title, sqlc.narg(description), @priority,
        @assignee_ids::uuid[], @reviewer_ids::uuid[], @review_required, @frequency, @weekdays::smallint[],
        sqlc.narg(month_day), @non_working_day_rule, @start_date, sqlc.narg(end_date), @due_offset_days, @created_by)
RETURNING id;

-- name: CountActiveRecurringSeries :one
SELECT count(*)::integer FROM recurring_series WHERE tenant_id = @tenant_id AND ended_at IS NULL;

-- name: GetRecurringSeries :one
SELECT s.id, s.division_id, s.kpi_id, s.project_id, s.title, s.description, s.priority, s.assignee_ids, s.reviewer_ids,
       s.review_required, s.frequency, s.weekdays, s.month_day, s.non_working_day_rule, s.start_date, s.end_date,
       s.due_offset_days, s.last_occurrence_date, s.created_by, s.created_at, s.updated_at, s.ended_at, s.ended_by,
       s.end_reason, s.version,
       k.name AS kpi_name, p.name AS project_name, coalesce(lt.id, '00000000-0000-0000-0000-000000000000'::uuid) AS latest_task_id
FROM recurring_series s
LEFT JOIN kpis k ON k.tenant_id = s.tenant_id AND k.id = s.kpi_id
LEFT JOIN projects p ON p.tenant_id = s.tenant_id AND p.id = s.project_id
LEFT JOIN LATERAL (SELECT t.id FROM tasks t
                   WHERE t.tenant_id = s.tenant_id AND t.recurring_series_id = s.id AND t.deleted_at IS NULL
                   ORDER BY t.occurrence_date DESC LIMIT 1) lt ON true
WHERE s.tenant_id = @tenant_id AND s.id = @id;

-- name: ListActiveRecurringSeries :many
SELECT s.id, s.division_id, s.kpi_id, s.project_id, s.title, s.description, s.priority, s.assignee_ids, s.reviewer_ids,
       s.review_required, s.frequency, s.weekdays, s.month_day, s.non_working_day_rule, s.start_date, s.end_date,
       s.due_offset_days, s.last_occurrence_date, s.created_by, s.created_at, s.updated_at, s.ended_at, s.ended_by,
       s.end_reason, s.version,
       k.name AS kpi_name, p.name AS project_name, coalesce(lt.id, '00000000-0000-0000-0000-000000000000'::uuid) AS latest_task_id
FROM recurring_series s
JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id AND d.deleted_at IS NULL
LEFT JOIN kpis k ON k.tenant_id = s.tenant_id AND k.id = s.kpi_id
LEFT JOIN projects p ON p.tenant_id = s.tenant_id AND p.id = s.project_id
LEFT JOIN LATERAL (SELECT t.id FROM tasks t
                   WHERE t.tenant_id = s.tenant_id AND t.recurring_series_id = s.id AND t.deleted_at IS NULL
                   ORDER BY t.occurrence_date DESC LIMIT 1) lt ON true
WHERE s.tenant_id = @tenant_id
  AND s.ended_at IS NULL
  AND s.division_id = @division_id
  AND s.project_id IS NOT DISTINCT FROM coalesce(sqlc.narg(project_id)::uuid, s.project_id)
  AND s.kpi_id IS NOT DISTINCT FROM coalesce(sqlc.narg(kpi_id)::uuid, s.kpi_id)
ORDER BY lower(s.title), s.id
LIMIT 500;

-- name: LockRecurringSeries :one
SELECT id, division_id, kpi_id, project_id, title, description, priority, assignee_ids, reviewer_ids, review_required,
       frequency, weekdays, month_day, non_working_day_rule, start_date, end_date, due_offset_days,
       last_occurrence_date, created_by, ended_at, version
FROM recurring_series
WHERE tenant_id = @tenant_id AND id = @id
FOR UPDATE;

-- name: UpdateRecurringSeries :exec
UPDATE recurring_series
SET title = @title, description = sqlc.narg(description), priority = @priority, assignee_ids = @assignee_ids::uuid[],
    reviewer_ids = @reviewer_ids::uuid[], review_required = @review_required, frequency = @frequency,
    weekdays = @weekdays::smallint[], month_day = sqlc.narg(month_day), non_working_day_rule = @non_working_day_rule,
    end_date = sqlc.narg(end_date), due_offset_days = @due_offset_days, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND ended_at IS NULL;

-- name: EndRecurringSeries :execrows
UPDATE recurring_series
SET ended_at = now(), ended_by = sqlc.narg(ended_by), end_reason = @end_reason, version = version + 1
WHERE tenant_id = @tenant_id AND id = @id AND ended_at IS NULL;

-- name: SetRecurringSeriesLastOccurrence :exec
UPDATE recurring_series
SET last_occurrence_date = @occurrence_date
WHERE tenant_id = @tenant_id AND id = @id
  AND coalesce(last_occurrence_date, '-infinity'::date) < @occurrence_date;

-- name: ListRecurringDivisions :many
SELECT d.id
FROM divisions d
WHERE d.tenant_id = @tenant_id
  AND EXISTS (SELECT 1 FROM recurring_series s
              WHERE s.tenant_id = d.tenant_id AND s.division_id = d.id AND s.ended_at IS NULL)
ORDER BY d.id
LIMIT 1000;

-- name: LockDivisionRecurringSeries :one
SELECT id, division_id, kpi_id, project_id, title, description, priority, assignee_ids, reviewer_ids, review_required,
       frequency, weekdays, month_day, non_working_day_rule, start_date, end_date, due_offset_days,
       last_occurrence_date, created_by, ended_at, version
FROM recurring_series
WHERE tenant_id = @tenant_id AND division_id = @division_id AND id = @id
FOR UPDATE;

-- name: DueRecurringSeries :many
SELECT id, frequency, weekdays, month_day, non_working_day_rule, start_date, end_date, last_occurrence_date
FROM recurring_series
WHERE tenant_id = @tenant_id
  AND division_id = @division_id
  AND ended_at IS NULL
  AND start_date <= @today
  AND coalesce(last_occurrence_date, '-infinity'::date) < @today
ORDER BY id
LIMIT 500;

-- name: EndRecurringSeriesOfClosedProjects :many
UPDATE recurring_series s
SET ended_at = now(), end_reason = 'project_closed', version = s.version + 1
FROM projects p
WHERE s.tenant_id = @tenant_id AND s.division_id = @division_id AND s.ended_at IS NULL AND s.project_id IS NOT NULL
  AND p.tenant_id = s.tenant_id AND p.id = s.project_id
  AND NOT (p.status = 'active' AND p.deleted_at IS NULL)
RETURNING s.id, p.status AS project_status;

-- name: EndRecurringSeriesOfRemovedKpis :many
UPDATE recurring_series s
SET ended_at = now(), end_reason = 'parent_removed', version = s.version + 1
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
WHERE s.tenant_id = @tenant_id AND s.division_id = @division_id AND s.ended_at IS NULL AND s.kpi_id IS NOT NULL
  AND k.tenant_id = s.tenant_id AND k.id = s.kpi_id
  AND NOT (k.deleted_at IS NULL AND o.deleted_at IS NULL)
RETURNING s.id;

-- name: EndRecurringSeriesOfArchivedDivisions :many
UPDATE recurring_series s
SET ended_at = now(), end_reason = 'division_archived', version = s.version + 1
FROM divisions d
WHERE s.tenant_id = @tenant_id AND s.division_id = @division_id AND s.ended_at IS NULL
  AND d.tenant_id = s.tenant_id AND d.id = s.division_id
  AND NOT (d.deleted_at IS NULL AND d.archived_at IS NULL)
RETURNING s.id;

-- name: EndRecurringSeriesPastEndDate :many
UPDATE recurring_series
SET ended_at = now(), end_reason = 'end_date', version = version + 1
WHERE tenant_id = @tenant_id AND division_id = @division_id AND ended_at IS NULL AND end_date < @today
RETURNING id;

-- name: RecurringParentState :one
SELECT (d.deleted_at IS NULL AND d.archived_at IS NULL)::boolean AS division_live,
       coalesce((SELECT p.status = 'active' AND p.deleted_at IS NULL FROM projects p
                 WHERE p.tenant_id = @tenant_id AND p.id = sqlc.narg(project_id)::uuid), true)::boolean AS project_open,
       coalesce((SELECT k.deleted_at IS NULL AND o.deleted_at IS NULL FROM kpis k
                 JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
                 WHERE k.tenant_id = @tenant_id AND k.id = sqlc.narg(kpi_id)::uuid), true)::boolean AS kpi_live
FROM divisions d
WHERE d.tenant_id = @tenant_id AND d.id = @division_id;

-- name: CreateOccurrenceTask :one
INSERT INTO tasks (tenant_id, division_id, kpi_id, project_id, title, description, assignee_id, priority, due_date,
                   position, created_by, review_required, review_required_by, status, recurring_series_id,
                   occurrence_date, number)
VALUES (@tenant_id, @division_id, sqlc.narg(kpi_id), sqlc.narg(project_id), @title, sqlc.narg(description),
        sqlc.narg(assignee_id), @priority, @due_date, @position, @created_by, @review_required,
        sqlc.narg(review_required_by), 'todo', @recurring_series_id, @occurrence_date, @number)
ON CONFLICT (tenant_id, recurring_series_id, occurrence_date) WHERE recurring_series_id IS NOT NULL DO NOTHING
RETURNING id;

-- name: TaskRecurrence :one
SELECT s.id, t.occurrence_date, s.frequency, s.weekdays, s.month_day, s.non_working_day_rule,
       (s.ended_at IS NULL)::boolean AS active
FROM tasks t
JOIN recurring_series s ON s.tenant_id = t.tenant_id AND s.id = t.recurring_series_id
WHERE t.tenant_id = @tenant_id AND t.id = @task_id;

-- name: GetTenantTimezone :one
SELECT timezone FROM tenants WHERE id = @tenant_id;
