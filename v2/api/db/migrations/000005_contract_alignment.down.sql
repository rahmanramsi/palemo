-- Reverts 000005. Rows using values that 000003/000004 did not allow are mapped back
-- (revision -> in_progress, rejected -> cancelled, assigned_reviewers -> designated).

ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;
ALTER TABLE reviews DISABLE TRIGGER USER;
UPDATE reviews SET reviewer_pool = 'designated' WHERE reviewer_pool = 'assigned_reviewers';
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('designated', 'division_supervisors', 'managers', 'admins'));

ALTER TABLE projects DROP CONSTRAINT projects_status_check;
ALTER TABLE projects ADD CONSTRAINT projects_status_check
    CHECK (status IN ('active', 'on_hold', 'completed', 'cancelled'));

ALTER TABLE kpis DROP CONSTRAINT kpis_weight_check;
ALTER TABLE kpis ALTER COLUMN weight TYPE numeric(5,2);
ALTER TABLE kpis ADD CONSTRAINT kpis_weight_check CHECK (weight > 0 AND weight <= 100);

DROP INDEX kpis_objective_idx;
CREATE INDEX kpis_objective_idx ON kpis (tenant_id, objective_id) WHERE deleted_at IS NULL;
ALTER TABLE kpis DROP COLUMN position;

ALTER TABLE tasks DROP CONSTRAINT tasks_date_range_check;
ALTER TABLE tasks DROP COLUMN start_date;

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review');

ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
UPDATE tasks SET status = 'in_progress' WHERE status = 'revision';
UPDATE tasks SET status = 'cancelled' WHERE status = 'rejected';
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'done', 'cancelled'));
