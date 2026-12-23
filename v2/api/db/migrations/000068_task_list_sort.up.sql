SET LOCAL lock_timeout = '5s';

CREATE FUNCTION task_status_rank(p_status text) RETURNS smallint
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT (array_position(ARRAY['backlog', 'todo', 'in_progress', 'review', 'blocked', 'done', 'rejected'], p_status) - 1)::smallint;
$$;

REVOKE ALL ON FUNCTION task_status_rank(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_status_rank(text) TO palemo_app;

CREATE INDEX tasks_division_updated_idx ON tasks (tenant_id, division_id, updated_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX tasks_division_priority_idx ON tasks (tenant_id, division_id, priority_rank, id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_division_status_rank_idx ON tasks (tenant_id, division_id, task_status_rank(status), id) WHERE deleted_at IS NULL;

DROP INDEX task_followers_user_idx;
