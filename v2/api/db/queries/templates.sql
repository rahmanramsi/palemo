-- templates queries (owner: projects domain agent, wave 3). Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
-- Project templates are tenant-wide (no division). structure_json holds
-- {"duration_days": n, "tasks": [{title, description, offset_start_days,
-- offset_due_days, checklist: [..]}]} (validated and bounded by the API).
-- Lists read only the summary members, never the whole structure.
-- Keyset on (name, id); *Before variants return DESC order.

-- name: ListProjectTemplates :many
SELECT id, name, description, project_type,
       coalesce((structure_json->>'duration_days')::integer, 0)::integer AS duration_days,
       coalesce(jsonb_array_length(structure_json->'tasks'), 0)::integer AS task_count,
       version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) > (@after_name::text, @after_id::uuid)
ORDER BY name, id
LIMIT @row_limit;

-- name: ListProjectTemplatesBefore :many
SELECT id, name, description, project_type,
       coalesce((structure_json->>'duration_days')::integer, 0)::integer AS duration_days,
       coalesce(jsonb_array_length(structure_json->'tasks'), 0)::integer AS task_count,
       version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND strpos(lower(name), @q::text) > 0
  AND (name, id) < (@before_name::text, @before_id::uuid)
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListProjectTemplatesLast :many
SELECT id, name, description, project_type,
       coalesce((structure_json->>'duration_days')::integer, 0)::integer AS duration_days,
       coalesce(jsonb_array_length(structure_json->'tasks'), 0)::integer AS task_count,
       version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND strpos(lower(name), @q::text) > 0
ORDER BY name DESC, id DESC
LIMIT @row_limit;

-- name: ListProjectTemplatesByCreated :many
SELECT id, name, description, project_type,
       coalesce((structure_json->>'duration_days')::integer, 0)::integer AS duration_days,
       coalesce(jsonb_array_length(structure_json->'tasks'), 0)::integer AS task_count,
       version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) > (@after_at::timestamptz, @after_id::uuid)
ORDER BY created_at, id
LIMIT @row_limit;

-- name: ListProjectTemplatesByCreatedBefore :many
SELECT id, name, description, project_type,
       coalesce((structure_json->>'duration_days')::integer, 0)::integer AS duration_days,
       coalesce(jsonb_array_length(structure_json->'tasks'), 0)::integer AS task_count,
       version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND deleted_at IS NULL
  AND strpos(lower(name), @q::text) > 0
  AND (created_at, id) < (@before_at::timestamptz, @before_id::uuid)
ORDER BY created_at DESC, id DESC
LIMIT @row_limit;

-- name: GetProjectTemplateName :one
SELECT name
FROM project_templates
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL;

-- name: GetProjectTemplate :one
SELECT id, name, description, project_type, structure_json, version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL;

-- name: CreateProjectTemplate :one
INSERT INTO project_templates (tenant_id, name, description, project_type, structure_json, created_by)
VALUES (@tenant_id, @name, sqlc.narg(description), sqlc.narg(project_type), @structure_json, @created_by)
RETURNING id, name, description, project_type, structure_json, version, created_at, updated_at;

-- Soft delete. version NULL = no If-Match (unconditional).
-- name: DeleteProjectTemplate :one
UPDATE project_templates
SET deleted_at = now(), version = version + 1
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
  AND version = coalesce(sqlc.narg(version)::integer, version)
RETURNING id, version;

-- Row lock for PATCH /project-templates/{id} (If-Match: compare version
-- under the lock, then UpdateProjectTemplate). Zero rows = not found.
-- name: LockProjectTemplate :one
SELECT id, name, description, project_type, structure_json, version, created_at, updated_at
FROM project_templates
WHERE tenant_id = @tenant_id
  AND id = @id
  AND deleted_at IS NULL
FOR UPDATE;

-- Full replacement of the editable members (the service merges the PATCH
-- onto the locked row). Duplicate name -> 23505 project_templates_tenant_name_uidx.
-- Zero rows = stale version.
-- name: UpdateProjectTemplate :one
UPDATE project_templates
SET name = @name,
    description = sqlc.narg(description),
    project_type = sqlc.narg(project_type),
    structure_json = @structure_json,
    version = version + 1
WHERE tenant_id = @tenant_id
  AND id = @id
  AND version = @version
  AND deleted_at IS NULL
RETURNING id, name, description, project_type, structure_json, version, created_at, updated_at;
