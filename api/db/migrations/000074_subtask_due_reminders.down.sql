SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION task_in_due_scope(p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_parent_task_id IS NULL;
$$;
