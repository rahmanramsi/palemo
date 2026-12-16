CREATE OR REPLACE FUNCTION task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
AS $$
    SELECT CASE
        WHEN p_status IS DISTINCT FROM 'done' THEN false
        WHEN NOT p_review_required THEN true
        ELSE coalesce((
            SELECT r.status = 'approved'
            FROM reviews r
            WHERE r.tenant_id = p_tenant_id AND r.task_id = p_task_id
            ORDER BY r.submission_no DESC
            LIMIT 1
        ), false)
    END;
$$;
