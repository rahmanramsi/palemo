-- share targets (wave-4 follow-up, listShareTargets). Tenant rules: sqlc.yaml (WHERE tenant_id = $n first, no OR, no block comments).
-- Tenant-wide picker of non-deleted divisions and teams (NOT limited by division visibility):
-- names only. Keyset (name, id) per branch over divisions_tenant_name_id_idx /
-- teams_tenant_name_id_idx (000006), each branch LIMITed, merged and LIMITed again (no OR).
-- with_divisions / with_teams select the branches (?type); by_text + q is the word-prefix name
-- filter (app_prefix_tsquery, 000014; evaluated once as an InitPlan) on the index-ordered walk,
-- bounded by the organization's divisions/teams. Same deleted rule as the share validation
-- (KnowledgeExistingDivisions / KnowledgeExistingTeams). Archived divisions and their teams are
-- left out (migration 000034; existing shares are kept).

-- name: ListShareTargets :many
SELECT b.type, b.id, b.name, b.division_id
FROM (
  (SELECT 'division'::text AS type, d.id, d.name, NULL::uuid AS division_id
   FROM divisions d
   WHERE d.tenant_id = @tenant_id
     AND d.deleted_at IS NULL
     AND @with_divisions::boolean
     AND d.archived_at IS NULL
     AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, d.name) @@ (SELECT app_prefix_tsquery(@q::text))))
     AND (d.name, d.id) > (@after_name::text, @after_id::uuid)
   ORDER BY d.name, d.id
   LIMIT @row_limit)
  UNION ALL
  (SELECT 'team'::text AS type, tm.id, tm.name, tm.division_id
   FROM teams tm
   WHERE tm.tenant_id = @tenant_id
     AND tm.deleted_at IS NULL
     AND @with_teams::boolean
     AND tm.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
     AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, tm.name) @@ (SELECT app_prefix_tsquery(@q::text))))
     AND (tm.name, tm.id) > (@after_name::text, @after_id::uuid)
   ORDER BY tm.name, tm.id
   LIMIT @row_limit)
) b
ORDER BY b.name, b.id
LIMIT @row_limit;

-- name: ListShareTargetsBefore :many
SELECT b.type, b.id, b.name, b.division_id
FROM (
  (SELECT 'division'::text AS type, d.id, d.name, NULL::uuid AS division_id
   FROM divisions d
   WHERE d.tenant_id = @tenant_id
     AND d.deleted_at IS NULL
     AND @with_divisions::boolean
     AND d.archived_at IS NULL
     AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, d.name) @@ (SELECT app_prefix_tsquery(@q::text))))
     AND (d.name, d.id) < (@before_name::text, @before_id::uuid)
   ORDER BY d.name DESC, d.id DESC
   LIMIT @row_limit)
  UNION ALL
  (SELECT 'team'::text AS type, tm.id, tm.name, tm.division_id
   FROM teams tm
   WHERE tm.tenant_id = @tenant_id
     AND tm.deleted_at IS NULL
     AND @with_teams::boolean
     AND tm.division_id <> ALL(ARRAY(SELECT ad.id FROM divisions ad WHERE ad.tenant_id = @tenant_id AND ad.archived_at IS NOT NULL AND ad.deleted_at IS NULL))
     AND NOT (@by_text::boolean AND NOT (to_tsvector('simple'::regconfig, tm.name) @@ (SELECT app_prefix_tsquery(@q::text))))
     AND (tm.name, tm.id) < (@before_name::text, @before_id::uuid)
   ORDER BY tm.name DESC, tm.id DESC
   LIMIT @row_limit)
) b
ORDER BY b.name DESC, b.id DESC
LIMIT @row_limit;

-- Boundary name of a long-name cursor (pagination.KeysetResolve): same tenant + deleted rule.
-- name: ShareTargetName :one
SELECT b.name
FROM (
  SELECT d.name FROM divisions d
  WHERE d.tenant_id = @tenant_id AND d.id = @id AND d.deleted_at IS NULL
  UNION ALL
  SELECT tm.name FROM teams tm
  WHERE tm.tenant_id = @tenant_id AND tm.id = @id AND tm.deleted_at IS NULL
) b
LIMIT 1;
