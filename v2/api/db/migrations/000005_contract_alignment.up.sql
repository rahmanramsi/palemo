-- 000005 contract alignment: make the schema match openapi.yaml (the API contract).
--   * tasks.status: the review gate (Q4, J-S5/J-V2) moves tasks to `revision` (request_revision)
--     and `rejected` (reject); there is no task `cancelled` state in the contract.
--     "My open work" (J-S1) = todo, in_progress, review, revision.
--   * tasks.start_date: optional planned start (Task.start_date); due_date may not precede it.
--   * kpis.position: KPI lists are ordered by position, then id.
--   * kpis.weight: whole percent 1..100 (KpiWeightInput; equal split = integers, remainder to the
--     first KPIs). Max 50 KPIs per objective, so every KPI can keep a weight >= 1.
--   * projects.status: the contract has no `on_hold`.
--   * reviews.reviewer_pool: `designated` is named `assigned_reviewers` (ReviewerScope).
-- The tables hold no data at this point in phase 0; the ALTERs still convert existing rows.

-- tasks.status ---------------------------------------------------------------
ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'revision', 'done', 'rejected'));

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

-- tasks.start_date -----------------------------------------------------------
ALTER TABLE tasks ADD COLUMN start_date date;
ALTER TABLE tasks ADD CONSTRAINT tasks_date_range_check
    CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date);

-- kpis.position ----------------------------------------------------------------
ALTER TABLE kpis ADD COLUMN position integer NOT NULL DEFAULT 0;
ALTER TABLE kpis ADD CONSTRAINT kpis_position_check CHECK (position BETWEEN 0 AND 1000);
DROP INDEX kpis_objective_idx;
CREATE INDEX kpis_objective_idx ON kpis (tenant_id, objective_id, position) WHERE deleted_at IS NULL;

-- kpis.weight ------------------------------------------------------------------
ALTER TABLE kpis DROP CONSTRAINT kpis_weight_check;
ALTER TABLE kpis ALTER COLUMN weight TYPE integer USING round(weight)::integer;
ALTER TABLE kpis ADD CONSTRAINT kpis_weight_check CHECK (weight BETWEEN 1 AND 100);

-- projects.status ----------------------------------------------------------------
UPDATE projects SET status = 'active' WHERE status = 'on_hold';
ALTER TABLE projects DROP CONSTRAINT projects_status_check;
ALTER TABLE projects ADD CONSTRAINT projects_status_check
    CHECK (status IN ('active', 'completed', 'cancelled'));

-- reviews.reviewer_pool ------------------------------------------------------------
-- The immutability trigger forbids changing reviewer_pool, so disable it for the rename.
ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;
ALTER TABLE reviews DISABLE TRIGGER USER;
UPDATE reviews SET reviewer_pool = 'assigned_reviewers' WHERE reviewer_pool = 'designated';
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'division_supervisors', 'managers', 'admins'));
