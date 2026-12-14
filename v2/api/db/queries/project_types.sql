-- Wave 5 (integrate): listProjectTypes — distinct project types for the durations dashboard
-- filter and the project type suggestions. Projects use the read visibility predicate
-- (authz.ReadableDivisions, written as
-- NOT (restricted AND division_id <> ALL(ids)) because OR is banned); templates are tenant-wide
-- (readable by every tenant user). @q is lower-cased and trimmed by the handler ('' = no
-- filter). Bounded by @row_limit; projects_type_idx (000020) serves the projects arm.

-- name: ListProjectTypes :many
SELECT x.project_type::text AS project_type
FROM (
    SELECT p.type AS project_type
    FROM projects p
    WHERE p.tenant_id = @tenant_id
      AND p.deleted_at IS NULL
      AND p.type IS NOT NULL
      AND NOT (@restricted::boolean AND p.division_id <> ALL(@division_ids::uuid[]))
      AND strpos(lower(p.type), @q::text) > 0
    UNION
    SELECT pt.project_type
    FROM project_templates pt
    WHERE pt.tenant_id = @tenant_id
      AND pt.deleted_at IS NULL
      AND pt.project_type IS NOT NULL
      AND strpos(lower(pt.project_type), @q::text) > 0
) x
ORDER BY lower(x.project_type), x.project_type
LIMIT @row_limit;
