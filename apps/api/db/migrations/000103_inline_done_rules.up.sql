SET LOCAL lock_timeout = '5s';

CREATE FUNCTION task_last_review_approved(p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT coalesce((
        SELECT r.status = 'approved'
        FROM reviews r
        WHERE r.tenant_id = p_tenant_id AND r.task_id = p_task_id
        ORDER BY r.submission_no DESC
        LIMIT 1
    ), false);
$$;

CREATE FUNCTION task_is_rejected(p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT EXISTS (SELECT 1 FROM tasks t WHERE t.tenant_id = p_tenant_id AND t.id = p_task_id AND t.status = 'rejected');
$$;

REVOKE ALL ON FUNCTION task_last_review_approved(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION task_is_rejected(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_last_review_approved(uuid, uuid) TO palemo_app;
GRANT EXECUTE ON FUNCTION task_is_rejected(uuid, uuid) TO palemo_app;

CREATE OR REPLACE FUNCTION task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT CASE
        WHEN p_status IS DISTINCT FROM 'done' THEN false
        WHEN NOT p_review_required THEN true
        ELSE task_last_review_approved(p_tenant_id, p_task_id)
    END;
$$;

CREATE OR REPLACE FUNCTION task_earns_project_points(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT task_counts_done(p_status, p_review_required, p_tenant_id, p_task_id)
       AND (p_parent_task_id IS NULL OR NOT task_is_rejected(p_tenant_id, p_parent_task_id));
$$;
