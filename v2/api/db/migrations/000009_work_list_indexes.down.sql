-- Reverts 000009 (back to the 000008 plain due_date indexes).

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date, priority_rank, id)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

DROP INDEX tasks_division_due_idx;
CREATE INDEX tasks_division_due_idx ON tasks (tenant_id, division_id, due_date, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_due_idx;
CREATE INDEX tasks_due_idx ON tasks (tenant_id, due_date, id) WHERE deleted_at IS NULL;

ALTER TABLE tasks DROP COLUMN due_sort;
