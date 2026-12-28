ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('todo', 'in_progress', 'review', 'revision', 'done', 'rejected'));

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

ALTER TABLE tasks ADD COLUMN start_date date;
ALTER TABLE tasks ADD CONSTRAINT tasks_date_range_check
    CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date);

ALTER TABLE kpis ADD COLUMN position integer NOT NULL DEFAULT 0;
ALTER TABLE kpis ADD CONSTRAINT kpis_position_check CHECK (position BETWEEN 0 AND 1000);
DROP INDEX kpis_objective_idx;
CREATE INDEX kpis_objective_idx ON kpis (tenant_id, objective_id, position) WHERE deleted_at IS NULL;

ALTER TABLE kpis DROP CONSTRAINT kpis_weight_check;
ALTER TABLE kpis ALTER COLUMN weight TYPE integer USING round(weight)::integer;
ALTER TABLE kpis ADD CONSTRAINT kpis_weight_check CHECK (weight BETWEEN 1 AND 100);

UPDATE projects SET status = 'active' WHERE status = 'on_hold';
ALTER TABLE projects DROP CONSTRAINT projects_status_check;
ALTER TABLE projects ADD CONSTRAINT projects_status_check
    CHECK (status IN ('active', 'completed', 'cancelled'));

ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;
ALTER TABLE reviews DISABLE TRIGGER USER;
UPDATE reviews SET reviewer_pool = 'assigned_reviewers' WHERE reviewer_pool = 'designated';
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'division_supervisors', 'managers', 'admins'));
