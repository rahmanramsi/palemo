SET LOCAL lock_timeout = '5s';

DROP TRIGGER division_members_signal_lost_access ON division_members;
DROP FUNCTION palemo_signal_lost_access();
DROP TRIGGER tasks_signal_former_parent ON tasks;
DROP FUNCTION palemo_signal_former_parent();

CREATE OR REPLACE FUNCTION palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_division uuid;
    v_people   uuid[];
BEGIN
    SELECT t.division_id INTO v_division FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task;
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
END;
$$;
