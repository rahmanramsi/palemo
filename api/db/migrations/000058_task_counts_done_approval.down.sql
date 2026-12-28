CREATE OR REPLACE FUNCTION task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
AS $$
    SELECT p_status = 'done';
$$;
