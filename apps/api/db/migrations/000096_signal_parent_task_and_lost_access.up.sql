SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_division uuid;
    v_parent   uuid;
    v_people   uuid[];
BEGIN
    SELECT t.division_id, t.parent_task_id INTO v_division, v_parent
    FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task;
    IF v_division IS NULL THEN
        RETURN;
    END IF;
    v_people := ARRAY(
        SELECT a.user_id FROM task_assignees a WHERE a.tenant_id = p_tenant AND a.task_id = p_task
        UNION
        SELECT r.user_id FROM task_reviewers r WHERE r.tenant_id = p_tenant AND r.task_id = p_task
        UNION
        SELECT t.created_by FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task
        LIMIT 32);
    PERFORM pg_notify('palemo_events',
        json_build_object('k', p_kind, 't', p_tenant, 'd', v_division, 'id', p_task, 'u', v_people)::text);
    IF p_kind = 'task' AND v_parent IS NOT NULL THEN
        PERFORM public.palemo_signal_task(p_kind, p_tenant, v_parent);
    END IF;
END;
$$;

CREATE FUNCTION palemo_signal_former_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM public.palemo_signal_task('task', OLD.tenant_id, OLD.parent_task_id);
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_former_parent() FROM PUBLIC;

CREATE TRIGGER tasks_signal_former_parent AFTER UPDATE OF parent_task_id ON tasks
    FOR EACH ROW WHEN (OLD.parent_task_id IS NOT NULL AND OLD.parent_task_id IS DISTINCT FROM NEW.parent_task_id)
    EXECUTE FUNCTION palemo_signal_former_parent();

CREATE FUNCTION palemo_signal_lost_access() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'access', 't', OLD.tenant_id, 'u', OLD.user_id)::text);
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_lost_access() FROM PUBLIC;

CREATE TRIGGER division_members_signal_lost_access AFTER DELETE ON division_members
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_lost_access();
