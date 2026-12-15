ALTER TABLE tasks ADD COLUMN due_sort date NOT NULL
    GENERATED ALWAYS AS (coalesce(due_date, 'infinity'::date)) STORED;

DROP INDEX tasks_due_idx;
CREATE INDEX tasks_due_idx ON tasks (tenant_id, due_sort, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_division_due_idx;
CREATE INDEX tasks_division_due_idx ON tasks (tenant_id, division_id, due_sort, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_sort, priority_rank, id)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');
