-- knowledge links (owner decision 2026-12-13 #4; migration 000030). Owner: internal/knowledgelinks.
-- Tenant rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).
--
-- Knowledge read predicate (KR): the SQL form of authz.Decide(ActionKnowledgeRead) with the facts
-- internal/knowledge computes for GET /knowledge/{id} (knowledge.ReadResource) and the scoped list
-- branches of knowledge.sql (ListKnowledgeScoped): readable when
--   restricted = false (admin, manager: authz.ReadableDivisions(p).All), or
--   the owning division is in division_ids (authz.ReadableDivisions(p).IDs), or
--   author_id = the caller, or
--   a share to a non-deleted division in division_ids, or
--   a share to a non-deleted team the caller belongs to (knowledge.sql KnowledgeCallerTeams).
-- Written as NOT (restricted AND none-of-them) because OR is banned by the tenant rule. Deleted
-- items (deleted_at) are never returned. TestKnowledgeLinkReadParity (internal/server) checks the
-- predicate against GET /knowledge/{id} for every rule. Keep in sync with knowledge.ReadResource.
--
-- Target addressing: one nullable FK column per target type. Per-target lookups are UNION ALL
-- branches `<col> = sqlc.narg(<col>)`; exactly one narg is non-NULL, the other branches match
-- nothing (`= NULL`), and each branch can use its partial unique index (000030).

-- name: KnowledgeLinkReadableItem :one
SELECT k.id, k.title, k.kind, k.division_id, k.content_format
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = @id
  AND k.deleted_at IS NULL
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

-- Live readable subset of @ids (project template task links; ≤ 1000 ids by the app).
-- name: KnowledgeLinkReadableIDs :many
SELECT k.id
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id
  AND k.id = ANY(@ids::uuid[])
  AND k.deleted_at IS NULL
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

-- ---- targets: lock + authorization facts (the same facts the target's write path uses) ----------
-- FOR NO KEY UPDATE serializes link changes per target (cap check) without blocking FK inserts.

-- name: KnowledgeLinkLockObjective :one
SELECT o.division_id, o.year
FROM objectives o
WHERE o.tenant_id = @tenant_id AND o.id = @id AND o.deleted_at IS NULL
FOR NO KEY UPDATE;

-- name: KnowledgeLinkLockKpi :one
SELECT k.division_id, k.pic_id, o.year AS objective_year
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
SELECT t.division_id, t.created_by, t.assignee_id
FROM tasks t
WHERE t.tenant_id = @tenant_id AND t.id = @id AND t.deleted_at IS NULL
FOR NO KEY UPDATE;

-- ---- links of one target -------------------------------------------------------------------------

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

-- Direct links of the target to live items (links of deleted items are invisible and cannot be
-- removed, so they do not count against the cap; unreadable live items do).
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

-- Direct links of one target whose item is live and readable (KR), newest first; at most @row_limit.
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

-- TaskDetail.related_knowledge in ONE statement: direct links of the task, of its KPI and of its
-- project (nargs NULL when the task has none), deduplicated per item (task 0 > kpi 1 > project 2,
-- then the newest link), live and readable (KR) only, ordered direct first then newest link
-- first, at most @row_limit. Each branch uses its partial unique index (≤ 10 rows per target).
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

-- KnowledgeDetail.linked_targets: live records the item is linked to that the caller may read,
-- with the same rule as reading each record (authz.Decide *Read with the GET handler's facts):
--   objective: division readable; KPI: division readable or caller is its PIC (objective live);
--   project: division readable; task: division readable or caller is its assignee.
-- Newest link first via knowledge_links_knowledge_idx; at most @row_limit (51: 50 + truncated).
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

-- ---- project templates ---------------------------------------------------------------------------

-- name: TemplateTaskKnowledgeLinksDelete :exec
DELETE FROM template_task_knowledge_links
WHERE tenant_id = @tenant_id AND template_id = @template_id;

-- name: TemplateTaskKnowledgeLinksInsert :exec
INSERT INTO template_task_knowledge_links (tenant_id, template_id, task_index, knowledge_id, created_by)
SELECT @tenant_id, @template_id, i.task_index, x.knowledge_id, @created_by
FROM unnest(@task_indexes::smallint[]) WITH ORDINALITY AS i(task_index, n)
JOIN unnest(@knowledge_ids::uuid[]) WITH ORDINALITY AS x(knowledge_id, n) ON x.n = i.n;

-- Links of one template whose item is live and readable (KR), by task index then title; bounded
-- by the app caps (≤ 100 tasks × 10 links) with @row_limit as a backstop.
-- name: TemplateTaskKnowledgeLinks :many
SELECT tl.task_index, k.id, k.title, k.kind, k.division_id, k.content_format
FROM template_task_knowledge_links tl
JOIN knowledge_items k ON k.tenant_id = tl.tenant_id AND k.id = tl.knowledge_id AND k.deleted_at IS NULL
WHERE tl.tenant_id = @tenant_id
  AND tl.template_id = @template_id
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

-- Copy a template's links to the tasks created from it (task_ids[i] = task of template task i, in
-- the project-create transaction). Items deleted since are skipped; the knowledge FK and the unique
-- index keep the rest consistent.
-- name: TemplateTaskKnowledgeLinksCopy :exec
INSERT INTO knowledge_links (tenant_id, knowledge_id, task_id, created_by)
SELECT @tenant_id, tl.knowledge_id, m.task_id, @created_by
FROM template_task_knowledge_links tl
JOIN unnest(@task_ids::uuid[]) WITH ORDINALITY AS m(task_id, n) ON tl.task_index = m.n - 1
JOIN knowledge_items k ON k.tenant_id = tl.tenant_id AND k.id = tl.knowledge_id AND k.deleted_at IS NULL
WHERE tl.tenant_id = @tenant_id
  AND tl.template_id = @template_id
ON CONFLICT DO NOTHING;
