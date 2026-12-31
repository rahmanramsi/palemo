-- name: SearchTaskByKey :many
SELECT t.id, t.number, d.task_prefix, t.title, t.status, t.division_id, d.name AS division_name
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.number = @number::bigint AND d.task_prefix = @task_prefix::text
  AND t.deleted_at IS NULL AND t.parent_task_id IS NULL
  AND CASE WHEN @all_divisions::boolean THEN true ELSE t.division_id = ANY(@division_ids::uuid[]) END
LIMIT @row_limit;

-- name: SearchTasksByIDs :many
SELECT t.id, t.number, d.task_prefix, t.title, t.status, t.division_id, d.name AS division_name
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@match_ids::uuid[])
  AND t.deleted_at IS NULL AND t.parent_task_id IS NULL
  AND CASE WHEN @all_divisions::boolean THEN true ELSE t.division_id = ANY(@division_ids::uuid[]) END
ORDER BY t.status IN ('done', 'rejected'), t.updated_at DESC, t.id DESC
LIMIT @row_limit;

-- name: SearchTasksInDivisions :many
SELECT t.id, t.number, d.task_prefix, t.title, t.status, t.division_id, d.name AS division_name
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.division_id = ANY(@division_ids::uuid[])
  AND t.deleted_at IS NULL AND t.parent_task_id IS NULL
  AND to_tsvector('simple'::regconfig, t.title) @@ app_prefix_tsquery(@q::text)
ORDER BY t.status IN ('done', 'rejected'), t.updated_at DESC, t.id DESC
LIMIT @row_limit;

-- name: SearchProjects :many
SELECT p.id, p.name, p.status, p.division_id, d.name AS division_name
FROM projects p
JOIN divisions d ON d.tenant_id = p.tenant_id AND d.id = p.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE p.tenant_id = @tenant_id AND p.deleted_at IS NULL
  AND CASE WHEN @all_divisions::boolean THEN true ELSE p.division_id = ANY(@division_ids::uuid[]) END
  AND strpos(lower(p.name), @q::text) > 0
ORDER BY p.status <> 'active', p.name, p.id
LIMIT @row_limit;

-- name: SearchKpis :many
SELECT k.id, k.name, k.objective_id, o.year, k.division_id, d.name AS division_name
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.deleted_at IS NULL
  AND CASE WHEN @all_divisions::boolean THEN true ELSE k.division_id = ANY(@division_ids::uuid[]) END
  AND strpos(lower(k.name), @q::text) > 0
ORDER BY o.year DESC, k.name, k.id
LIMIT @row_limit;

-- name: SearchPeopleDivisions :many
SELECT DISTINCT ON (dm.user_id) dm.user_id, d.id AS division_id, d.name AS division_name
FROM division_members dm
JOIN divisions d ON d.tenant_id = dm.tenant_id AND d.id = dm.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE dm.tenant_id = @tenant_id AND dm.user_id = ANY(@user_ids::uuid[])
  AND CASE WHEN @all_divisions::boolean THEN true ELSE dm.division_id = ANY(@division_ids::uuid[]) END
ORDER BY dm.user_id, d.name, d.id;

-- name: SearchKnowledge :many
SELECT k.id, k.title, k.kind, k.status, k.division_id, d.name AS division_name
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.deleted_at IS NULL
  AND CASE WHEN strpos(lower(k.title), @q::text) > 0 THEN true ELSE k.id = ANY(@match_ids::uuid[]) END
  AND CASE WHEN @all_divisions::boolean THEN NOT (k.status = 'draft' AND k.author_id <> @viewer_id::uuid)
           WHEN k.division_id = ANY(@division_ids::uuid[]) THEN NOT (k.status = 'draft' AND k.author_id <> @viewer_id::uuid)
           ELSE k.status = 'published' AND k.id IN (
               SELECT s.item_id
               FROM knowledge_shares s
               JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
               JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
               WHERE s.tenant_id = @tenant_id
               UNION
               SELECT s.item_id
               FROM knowledge_shares s
               JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
               JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
               WHERE s.tenant_id = @tenant_id) END
ORDER BY strpos(lower(k.title), @q::text) = 0, k.updated_at DESC, k.id DESC
LIMIT @row_limit;

-- name: SearchReadableKnowledge :many
SELECT k.id, k.title, k.kind, k.status, k.division_id, d.name AS division_name
FROM knowledge_items k
JOIN divisions d ON d.tenant_id = k.tenant_id AND d.id = k.division_id AND d.deleted_at IS NULL AND d.archived_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.deleted_at IS NULL
  AND k.id IN (
      SELECT o.id
      FROM knowledge_items o
      WHERE o.tenant_id = @tenant_id AND o.division_id = ANY(@division_ids::uuid[]) AND o.deleted_at IS NULL
        AND NOT (o.status = 'draft' AND o.author_id <> @viewer_id::uuid)
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id AND i.status = 'published'
      JOIN division_members vm ON vm.tenant_id = s.tenant_id AND vm.division_id = s.division_id AND vm.user_id = @viewer_id::uuid
      JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id AND sd.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id
      UNION
      SELECT s.item_id
      FROM knowledge_shares s
      JOIN knowledge_items i ON i.tenant_id = s.tenant_id AND i.id = s.item_id AND i.status = 'published'
      JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id AND tm.user_id = @viewer_id::uuid
      JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id AND st.deleted_at IS NULL
      WHERE s.tenant_id = @tenant_id)
  AND CASE WHEN strpos(lower(k.title), @q::text) > 0 THEN true
           ELSE k.search_vector @@ websearch_to_tsquery('simple', @search_text::text) END
ORDER BY strpos(lower(k.title), @q::text) = 0, k.updated_at DESC, k.id DESC
LIMIT @row_limit;
