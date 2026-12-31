-- name: ListGoalTreeDivisions :many
SELECT d.id, d.name, d.vision, d.task_prefix, d.archived_at,
       coalesce(o.objectives, 0)::integer AS objective_count, coalesce(o.kpis, 0)::integer AS kpi_count
FROM divisions d
LEFT JOIN (
    SELECT ob.division_id, count(*) AS objectives, sum(k.kpis) AS kpis
    FROM objectives ob
    CROSS JOIN LATERAL (
        SELECT count(*) AS kpis FROM kpis kp
        WHERE kp.tenant_id = ob.tenant_id AND kp.objective_id = ob.id AND kp.deleted_at IS NULL
    ) k
    WHERE ob.tenant_id = @tenant_id AND ob.year = @year::smallint AND ob.deleted_at IS NULL
    GROUP BY ob.division_id
) o ON o.division_id = d.id
WHERE d.tenant_id = @tenant_id
  AND d.deleted_at IS NULL
  AND NOT (sqlc.narg(division_id)::uuid IS NULL AND d.archived_at IS NOT NULL)
  AND d.id = coalesce(sqlc.narg(division_id)::uuid, d.id)
ORDER BY d.name, d.id
LIMIT @row_limit;

-- name: ListGoalTreeObjectives :many
SELECT o.id, o.division_id, o.year, o.name, o.mission_id, o.created_by, o.created_at, o.updated_at, o.version,
       (SELECT count(*) FROM kpis k WHERE k.tenant_id = o.tenant_id AND k.objective_id = o.id AND k.deleted_at IS NULL)::integer AS kpi_count
FROM objectives o
WHERE o.tenant_id = @tenant_id
  AND o.division_id = ANY(@division_ids::uuid[])
  AND o.year = @year::smallint
  AND o.deleted_at IS NULL
ORDER BY o.division_id, o.name, o.id
LIMIT @row_limit;
