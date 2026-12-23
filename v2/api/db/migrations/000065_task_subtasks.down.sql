SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION task_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT t.id
          FROM public.tasks t
          WHERE t.tenant_id = public.app_current_tenant_id()
            AND t.deleted_at IS NULL
            AND to_tsvector('simple'::regconfig, t.title) @@ public.app_prefix_tsquery(p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;

DROP FUNCTION task_in_due_scope(uuid);
DROP FUNCTION task_counts_open(text, uuid);
DROP FUNCTION task_counts_total(text, uuid);

CREATE FUNCTION task_counts_total(p_status text) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_status IS DISTINCT FROM 'rejected';
$$;

REVOKE ALL ON FUNCTION task_counts_total(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_counts_total(text) TO palemo_app;

UPDATE tasks SET archived_at = NULL, archived_by = NULL
WHERE archived_with_parent AND status NOT IN ('done', 'rejected');

CREATE OR REPLACE FUNCTION tasks_board_placement_follow_status() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.board_column_id IS NOT DISTINCT FROM OLD.board_column_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.status NOT IN ('done', 'rejected') THEN
        NEW.archived_at := NULL;
        NEW.archived_by := NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER tasks_parent_one_level ON tasks;
DROP FUNCTION tasks_parent_one_level();

ALTER TABLE tasks DROP CONSTRAINT tasks_archived_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_archived_check CHECK (
    (archived_at IS NULL) = (archived_by IS NULL)
    AND (archived_at IS NULL OR status IN ('done', 'rejected'))
);

DROP INDEX tasks_parent_idx;

ALTER TABLE tasks
    DROP CONSTRAINT tasks_archived_with_parent_check,
    DROP CONSTRAINT tasks_parent_not_self_check,
    DROP CONSTRAINT tasks_parent_fk,
    DROP COLUMN archived_with_parent,
    DROP COLUMN parent_task_id;
