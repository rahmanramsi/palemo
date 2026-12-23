SET LOCAL lock_timeout = '5s';

CREATE FUNCTION task_is_open(p_status text) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_status IN ('backlog', 'todo', 'in_progress', 'review', 'blocked');
$$;

REVOKE ALL ON FUNCTION task_is_open(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_is_open(text) TO palemo_app;

ALTER TABLE tasks DROP CONSTRAINT tasks_status_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_status_check
    CHECK (status IN ('backlog', 'todo', 'in_progress', 'review', 'blocked', 'done', 'rejected'));

ALTER TABLE notifications DROP CONSTRAINT notifications_task_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_task_status_check
    CHECK (task_status IN ('backlog', 'todo', 'in_progress', 'review', 'blocked', 'done', 'rejected'));

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_sort, priority_rank, id)
    WHERE deleted_at IS NULL AND task_is_open(status);

DROP INDEX tasks_due_open_idx;
CREATE INDEX tasks_due_open_idx ON tasks (tenant_id, due_date, id)
    WHERE deleted_at IS NULL AND due_date IS NOT NULL AND task_is_open(status);
