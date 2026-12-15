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
