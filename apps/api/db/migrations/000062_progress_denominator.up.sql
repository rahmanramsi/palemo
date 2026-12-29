CREATE FUNCTION task_counts_total(p_status text) RETURNS boolean
    LANGUAGE sql
    IMMUTABLE
    PARALLEL SAFE
AS $$
    SELECT p_status IS DISTINCT FROM 'rejected';
$$;

REVOKE ALL ON FUNCTION task_counts_total(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_counts_total(text) TO palemo_app;
