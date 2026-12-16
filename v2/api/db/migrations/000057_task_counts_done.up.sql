CREATE FUNCTION task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
AS $$
    SELECT p_status = 'done';
$$;

REVOKE ALL ON FUNCTION task_counts_done(text, boolean, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_counts_done(text, boolean, uuid, uuid) TO palemo_app;
