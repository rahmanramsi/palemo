CREATE OR REPLACE FUNCTION auth_dev_login_lookup(p_email text)
    RETURNS TABLE (user_id uuid, tenant_id uuid, status text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT u.id, u.tenant_id,
           CASE WHEN u.deactivated_at IS NULL THEN 'active' ELSE 'disabled' END
    FROM public.users u
    WHERE u.email = p_email
    ORDER BY u.tenant_id, u.id
    LIMIT 2;
$$;

REVOKE ALL ON FUNCTION auth_dev_login_lookup(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_dev_login_lookup(text) TO palemo_app;
