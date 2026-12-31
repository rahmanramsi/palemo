SET LOCAL lock_timeout = '5s';

CREATE FUNCTION palemo_signal_inbox_of_task() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id
          FROM notifications n
          WHERE n.tenant_id = NEW.tenant_id AND n.task_id = NEW.id) r;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_inbox_of_task() FROM PUBLIC;

CREATE TRIGGER tasks_signal_inbox AFTER UPDATE OF deleted_at ON tasks
    FOR EACH ROW WHEN (OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
    EXECUTE FUNCTION palemo_signal_inbox_of_task();
