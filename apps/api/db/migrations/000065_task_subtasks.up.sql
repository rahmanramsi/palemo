SET LOCAL lock_timeout = '5s';

ALTER TABLE tasks
    ADD COLUMN parent_task_id uuid,
    ADD COLUMN archived_with_parent boolean NOT NULL DEFAULT false,
    ADD CONSTRAINT tasks_parent_fk FOREIGN KEY (tenant_id, division_id, parent_task_id)
        REFERENCES tasks (tenant_id, division_id, id) ON DELETE SET NULL (parent_task_id),
    ADD CONSTRAINT tasks_parent_not_self_check CHECK (parent_task_id IS DISTINCT FROM id),
    ADD CONSTRAINT tasks_archived_with_parent_check CHECK (NOT archived_with_parent OR archived_at IS NOT NULL);

ALTER TABLE tasks DROP CONSTRAINT tasks_archived_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_archived_check CHECK (
    (archived_at IS NULL) = (archived_by IS NULL)
    AND (archived_at IS NULL OR status IN ('done', 'rejected') OR archived_with_parent)
);

CREATE INDEX tasks_parent_idx ON tasks (tenant_id, parent_task_id)
    WHERE parent_task_id IS NOT NULL;

CREATE FUNCTION tasks_parent_one_level() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_grandparent uuid;
BEGIN
    IF NEW.parent_task_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW.parent_task_id = NEW.id THEN
        RAISE EXCEPTION 'a task cannot be its own parent'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_not_self_check';
    END IF;
    SELECT p.parent_task_id INTO v_grandparent
    FROM tasks p
    WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.parent_task_id
    FOR SHARE;
    IF v_grandparent IS NOT NULL THEN
        RAISE EXCEPTION 'sub-tasks are one level deep'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_one_level';
    END IF;
    IF EXISTS (SELECT 1 FROM tasks c
               WHERE c.tenant_id = NEW.tenant_id AND c.parent_task_id = NEW.id AND c.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'sub-tasks are one level deep'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_one_level';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_parent_one_level BEFORE INSERT OR UPDATE OF parent_task_id ON tasks
    FOR EACH ROW EXECUTE FUNCTION tasks_parent_one_level();

CREATE OR REPLACE FUNCTION tasks_board_placement_follow_status() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.board_column_id IS NOT DISTINCT FROM OLD.board_column_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.status NOT IN ('done', 'rejected') AND NOT NEW.archived_with_parent THEN
        NEW.archived_at := NULL;
        NEW.archived_by := NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP FUNCTION task_counts_total(text);

CREATE FUNCTION task_counts_total(p_status text, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_parent_task_id IS NULL AND p_status IS DISTINCT FROM 'rejected';
$$;

REVOKE ALL ON FUNCTION task_counts_total(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_counts_total(text, uuid) TO palemo_app;

CREATE FUNCTION task_counts_open(p_status text, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_parent_task_id IS NULL AND task_is_open(p_status);
$$;

REVOKE ALL ON FUNCTION task_counts_open(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_counts_open(text, uuid) TO palemo_app;

CREATE FUNCTION task_in_due_scope(p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_parent_task_id IS NULL;
$$;

REVOKE ALL ON FUNCTION task_in_due_scope(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_in_due_scope(uuid) TO palemo_app;

CREATE OR REPLACE FUNCTION task_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT t.id
          FROM public.tasks t
          WHERE t.tenant_id = public.app_current_tenant_id()
            AND t.deleted_at IS NULL
            AND t.parent_task_id IS NULL
            AND to_tsvector('simple'::regconfig, t.title) @@ public.app_prefix_tsquery(p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;
