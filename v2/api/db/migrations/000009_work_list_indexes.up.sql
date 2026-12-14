-- 000009 list performance (wave-3 review). The task list orders sort NULL due dates last
-- (compared as 'infinity'). A predicate on coalesce(due_date, 'infinity') can never be an index
-- condition under RLS (COALESCE is not leakproof, so it cannot run below the policy qual), so
-- the keyset was a filter and deep pages / due ranges re-read earlier rows. due_sort stores the
-- same value as a plain column (generated, never written by the app); the list indexes and the
-- queries use it, so ORDER BY, keyset row comparison and due ranges are index conditions.
-- Plain ALTER/CREATE INDEX: v2 is not deployed (see 000006/000008).

ALTER TABLE tasks ADD COLUMN due_sort date NOT NULL
    GENERATED ALWAYS AS (coalesce(due_date, 'infinity'::date)) STORED;

DROP INDEX tasks_due_idx;
CREATE INDEX tasks_due_idx ON tasks (tenant_id, due_sort, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_division_due_idx;
CREATE INDEX tasks_division_due_idx ON tasks (tenant_id, division_id, due_sort, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_sort, priority_rank, id)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');
