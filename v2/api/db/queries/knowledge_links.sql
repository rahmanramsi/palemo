-- name: KnowledgeLinkReadableItem :one
SELECT k.id, k.title, k.kind, k.division_id, k.content_format
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = @id
  AND k.deleted_at IS NULL
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND k.division_id <> ALL(@division_ids::uuid[])
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND s.division_id = ANY(@division_ids::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid));

-- name: KnowledgeLinkReadableIDs :many
SELECT k.id
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = ANY(@ids::uuid[])
  AND k.deleted_at IS NULL
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND k.division_id <> ALL(@division_ids::uuid[])
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND s.division_id = ANY(@division_ids::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid));

-- name: KnowledgeLinkLockObjective :one
SELECT o.division_id, o.year
FROM objectives o
WHERE o.tenant_id = @tenant_id AND o.id = @id AND o.deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: KnowledgeLinkLockKpi :one
SELECT k.division_id, k.pic_id, o.year AS objective_year,
       ARRAY(SELECT kp.user_id FROM kpi_pics kp WHERE kp.tenant_id = k.tenant_id AND kp.kpi_id = k.id LIMIT 10)::uuid[] AS pic_ids
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = @id AND k.deleted_at IS NULL
FOR NO KEY UPDATE OF k;

-- name: KnowledgeLinkLockProject :one
SELECT p.division_id, p.created_by
FROM projects p
WHERE p.tenant_id = @tenant_id AND p.id = @id AND p.deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: KnowledgeLinkLockTask :one
SELECT t.division_id, t.created_by, t.assignee_id,
       ARRAY(SELECT ta.user_id FROM task_assignees ta WHERE ta.tenant_id = t.tenant_id AND ta.task_id = t.id LIMIT 10)::uuid[] AS pic_ids
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR NO KEY UPDATE OF t;

-- name: KnowledgeLinkFind :one
SELECT x.id, x.created_by, x.created_at
FROM (
    SELECT l.id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.objective_id = sqlc.narg(objective_id) AND l.knowledge_id = @knowledge_id
    UNION ALL
    SELECT l.id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.kpi_id = sqlc.narg(kpi_id) AND l.knowledge_id = @knowledge_id
    UNION ALL
    SELECT l.id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.project_id = sqlc.narg(project_id) AND l.knowledge_id = @knowledge_id
    UNION ALL
    SELECT l.id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.task_id = sqlc.narg(task_id) AND l.knowledge_id = @knowledge_id
) x
LIMIT 1;

-- name: KnowledgeLinkCount :one
SELECT count(*)::integer AS n
FROM (
    SELECT l.knowledge_id FROM knowledge_links l WHERE l.tenant_id = @tenant_id AND l.objective_id = sqlc.narg(objective_id)
    UNION ALL
    SELECT l.knowledge_id FROM knowledge_links l WHERE l.tenant_id = @tenant_id AND l.kpi_id = sqlc.narg(kpi_id)
    UNION ALL
    SELECT l.knowledge_id FROM knowledge_links l WHERE l.tenant_id = @tenant_id AND l.project_id = sqlc.narg(project_id)
    UNION ALL
    SELECT l.knowledge_id FROM knowledge_links l WHERE l.tenant_id = @tenant_id AND l.task_id = sqlc.narg(task_id)
) x
JOIN knowledge_items k ON k.tenant_id = @tenant_id AND k.id = x.knowledge_id AND k.deleted_at IS NULL;

-- name: KnowledgeLinkInsert :one
INSERT INTO knowledge_links (tenant_id, knowledge_id, objective_id, kpi_id, project_id, task_id, created_by)
VALUES (@tenant_id, @knowledge_id, sqlc.narg(objective_id), sqlc.narg(kpi_id), sqlc.narg(project_id), sqlc.narg(task_id), @created_by)
RETURNING id, created_at;

-- name: KnowledgeLinkDelete :exec
DELETE FROM knowledge_links
WHERE tenant_id = @tenant_id AND id = @id;

-- name: KnowledgeLinksForTarget :many
SELECT k.id, k.title, k.kind, k.division_id, k.content_format, x.created_at AS linked_at, x.created_by AS linked_by
FROM (
    SELECT l.id AS link_id, l.knowledge_id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.objective_id = sqlc.narg(objective_id)
    UNION ALL
    SELECT l.id, l.knowledge_id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.kpi_id = sqlc.narg(kpi_id)
    UNION ALL
    SELECT l.id, l.knowledge_id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.project_id = sqlc.narg(project_id)
    UNION ALL
    SELECT l.id, l.knowledge_id, l.created_by, l.created_at FROM knowledge_links l
    WHERE l.tenant_id = @tenant_id AND l.task_id = sqlc.narg(task_id)
) x
JOIN knowledge_items k ON k.tenant_id = @tenant_id AND k.id = x.knowledge_id AND k.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND k.division_id <> ALL(@division_ids::uuid[])
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND s.division_id = ANY(@division_ids::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid))
ORDER BY x.created_at DESC, x.link_id DESC
LIMIT @row_limit;

-- name: KnowledgeLinksRelatedForTask :many
SELECT k.id, k.title, k.kind, k.division_id, k.content_format, r.src::text AS inherited_from
FROM (
    SELECT DISTINCT ON (c.knowledge_id) c.knowledge_id, c.src, c.prio, c.created_at, c.link_id
    FROM (
        SELECT l.knowledge_id, 'task' AS src, 0 AS prio, l.created_at, l.id AS link_id FROM knowledge_links l
        WHERE l.tenant_id = @tenant_id AND l.task_id = @task_id
        UNION ALL
        SELECT l.knowledge_id, 'kpi', 1, l.created_at, l.id FROM knowledge_links l
        WHERE l.tenant_id = @tenant_id AND l.kpi_id = sqlc.narg(kpi_id)
        UNION ALL
        SELECT l.knowledge_id, 'project', 2, l.created_at, l.id FROM knowledge_links l
        WHERE l.tenant_id = @tenant_id AND l.project_id = sqlc.narg(project_id)
    ) c
    ORDER BY c.knowledge_id, c.prio, c.created_at DESC, c.link_id DESC
) r
JOIN knowledge_items k ON k.tenant_id = @tenant_id AND k.id = r.knowledge_id AND k.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND k.division_id <> ALL(@division_ids::uuid[])
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND s.division_id = ANY(@division_ids::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid))
ORDER BY r.prio = 0 DESC, r.created_at DESC, r.link_id DESC
LIMIT @row_limit;

-- name: KnowledgeLinkedTargets :many
SELECT l.id AS link_id, l.created_at AS linked_at,
       coalesce(o.id, kp.id, p.id, t.id)::uuid AS target_id,
       (CASE WHEN l.objective_id IS NOT NULL THEN 'objective'
             WHEN l.kpi_id IS NOT NULL THEN 'kpi'
             WHEN l.project_id IS NOT NULL THEN 'project'
             ELSE 'task' END)::text AS target_type,
       coalesce(o.name, kp.name, p.name, t.title)::text AS name,
       coalesce(o.division_id, kp.division_id, p.division_id, t.division_id)::uuid AS division_id
FROM knowledge_links l
LEFT JOIN objectives o ON o.tenant_id = l.tenant_id AND o.id = l.objective_id AND o.deleted_at IS NULL
LEFT JOIN kpis kp ON kp.tenant_id = l.tenant_id AND kp.id = l.kpi_id AND kp.deleted_at IS NULL
    AND EXISTS (SELECT 1 FROM objectives ko WHERE ko.tenant_id = kp.tenant_id AND ko.id = kp.objective_id AND ko.deleted_at IS NULL)
LEFT JOIN projects p ON p.tenant_id = l.tenant_id AND p.id = l.project_id AND p.deleted_at IS NULL
LEFT JOIN tasks t ON t.tenant_id = l.tenant_id AND t.id = l.task_id AND t.deleted_at IS NULL
WHERE l.tenant_id = @tenant_id
  AND l.knowledge_id = @knowledge_id
  AND (CASE WHEN l.objective_id IS NOT NULL THEN o.id IS NOT NULL
                AND NOT (@restricted::boolean AND o.division_id <> ALL(@division_ids::uuid[]))
            WHEN l.kpi_id IS NOT NULL THEN kp.id IS NOT NULL
                AND NOT (@restricted::boolean AND kp.division_id <> ALL(@division_ids::uuid[])
                         AND kp.pic_id IS DISTINCT FROM @user_id::uuid)
            WHEN l.project_id IS NOT NULL THEN p.id IS NOT NULL
                AND NOT (@restricted::boolean AND p.division_id <> ALL(@division_ids::uuid[]))
            ELSE t.id IS NOT NULL
                AND NOT (@restricted::boolean AND t.division_id <> ALL(@division_ids::uuid[])
                         AND t.assignee_id IS DISTINCT FROM @user_id::uuid)
       END)
ORDER BY l.created_at DESC, l.id DESC
LIMIT @row_limit;

-- name: TemplateTaskKnowledgeLinksDelete :exec
DELETE FROM template_task_knowledge_links
WHERE tenant_id = @tenant_id AND template_id = @template_id;

-- name: TemplateTaskKnowledgeLinksInsert :exec
INSERT INTO template_task_knowledge_links (tenant_id, template_id, task_index, knowledge_id, created_by)
SELECT @tenant_id, @template_id, i.task_index, x.knowledge_id, @created_by
FROM unnest(@task_indexes::smallint[]) WITH ORDINALITY AS i(task_index, n)
JOIN unnest(@knowledge_ids::uuid[]) WITH ORDINALITY AS x(knowledge_id, n) ON x.n = i.n;

-- name: TemplateTaskKnowledgeLinks :many
SELECT tl.task_index, k.id, k.title, k.kind, k.division_id, k.content_format
FROM template_task_knowledge_links tl
JOIN knowledge_items k ON k.tenant_id = tl.tenant_id AND k.id = tl.knowledge_id AND k.deleted_at IS NULL
WHERE tl.tenant_id = @tenant_id
  AND tl.template_id = @template_id
  AND NOT (k.status = 'draft' AND k.author_id <> @user_id::uuid)
  AND NOT (@restricted::boolean
      AND k.division_id <> ALL(@division_ids::uuid[])
      AND k.author_id <> @user_id::uuid
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN divisions sd ON sd.tenant_id = s.tenant_id AND sd.id = s.division_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND sd.deleted_at IS NULL
            AND s.division_id = ANY(@division_ids::uuid[]))
      AND NOT EXISTS (SELECT 1 FROM knowledge_shares s
          JOIN teams st ON st.tenant_id = s.tenant_id AND st.id = s.team_id
          JOIN team_members tm ON tm.tenant_id = s.tenant_id AND tm.team_id = s.team_id
          WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id AND st.deleted_at IS NULL
            AND tm.user_id = @user_id::uuid))
ORDER BY tl.task_index, k.title, k.id
LIMIT @row_limit;

-- name: TemplateTaskKnowledgeLinksCopy :exec
INSERT INTO knowledge_links (tenant_id, knowledge_id, task_id, created_by)
SELECT @tenant_id, tl.knowledge_id, m.task_id, @created_by
FROM template_task_knowledge_links tl
JOIN unnest(@task_ids::uuid[]) WITH ORDINALITY AS m(task_id, n) ON tl.task_index = m.n - 1
JOIN knowledge_items k ON k.tenant_id = tl.tenant_id AND k.id = tl.knowledge_id AND k.deleted_at IS NULL
WHERE tl.tenant_id = @tenant_id
  AND tl.template_id = @template_id
ON CONFLICT DO NOTHING;
