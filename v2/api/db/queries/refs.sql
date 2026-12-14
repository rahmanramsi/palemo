-- Display names of records by id, for a whole page at once (one statement per record type):
-- ActivityChange.before_name/after_name and WorkspaceTabs.titles. Live records only (the same
-- rows the record's own GET finds). Each row carries the facts the caller-side read check needs
-- (internal/refnames); the service drops rows the caller may not read.
-- Rules: sqlc.yaml (WHERE tenant_id = @tenant_id first, no OR, no block comments).

-- name: RefObjectives :many
SELECT id, division_id, name
FROM objectives
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- KPI of a live objective (getKpi finds the same rows; its PIC reads it too).
-- name: RefKpis :many
SELECT k.id, k.division_id, k.name, k.pic_id
FROM kpis k
JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id AND o.deleted_at IS NULL
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;

-- name: RefProjects :many
SELECT id, division_id, name
FROM projects
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: RefTemplates :many
SELECT id, name
FROM project_templates
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- name: RefDivisions :many
SELECT id, name
FROM divisions
WHERE tenant_id = @tenant_id AND id = ANY(@ids::uuid[]) AND deleted_at IS NULL;

-- Missions of live divisions, archived ones included (an objective keeps its archived mission).
-- name: RefMissions :many
SELECT m.id, m.division_id, m.text
FROM division_missions m
JOIN divisions d ON d.tenant_id = m.tenant_id AND d.id = m.division_id AND d.deleted_at IS NULL
WHERE m.tenant_id = @tenant_id AND m.id = ANY(@ids::uuid[]);

-- Task of a live division (getTask finds the same rows).
-- Teams of live divisions (getTeam: the team's division readable).
-- name: RefTeams :many
SELECT t.id, t.division_id, t.name
FROM teams t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[]) AND t.deleted_at IS NULL;

-- name: RefTasks :many
SELECT t.id, t.division_id, t.title, t.assignee_id, t.created_by
FROM tasks t
JOIN divisions d ON d.tenant_id = t.tenant_id AND d.id = t.division_id AND d.deleted_at IS NULL
WHERE t.tenant_id = @tenant_id AND t.id = ANY(@ids::uuid[]) AND t.deleted_at IS NULL;

-- A review is named after its (live) task; the facts mirror getReview's read rule.
-- name: RefReviews :many
SELECT r.id, r.division_id, t.title, r.assignee_id, t.assignee_id AS task_assignee_id, r.submitted_by,
       r.decided_by, r.reviewer_pool,
       ARRAY(SELECT rr.user_id FROM review_reviewers rr
             JOIN users ru ON ru.tenant_id = rr.tenant_id AND ru.id = rr.user_id
             WHERE rr.tenant_id = r.tenant_id AND rr.review_id = r.id
             ORDER BY ru.display_name, ru.id LIMIT 50)::uuid[] AS reviewer_ids
FROM reviews r
JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id AND t.deleted_at IS NULL
JOIN users su ON su.tenant_id = r.tenant_id AND su.id = r.submitted_by
WHERE r.tenant_id = @tenant_id AND r.id = ANY(@ids::uuid[]);

-- Knowledge items with their live share targets (getKnowledge's read rule).
-- name: RefKnowledge :many
SELECT k.id, k.division_id, k.author_id, k.title,
       ARRAY(SELECT s.division_id FROM knowledge_shares s
             JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id AND d.deleted_at IS NULL
             WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id
             ORDER BY s.division_id LIMIT 100)::uuid[] AS share_division_ids,
       ARRAY(SELECT s.team_id FROM knowledge_shares s
             JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id AND t.deleted_at IS NULL
             WHERE s.tenant_id = k.tenant_id AND s.item_id = k.id
             ORDER BY s.team_id LIMIT 100)::uuid[] AS share_team_ids
FROM knowledge_items k
WHERE k.tenant_id = @tenant_id AND k.id = ANY(@ids::uuid[]) AND k.deleted_at IS NULL;
