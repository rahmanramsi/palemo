ALTER TABLE tenants ADD COLUMN tone text NOT NULL DEFAULT 'forest'
    CONSTRAINT tenants_tone_check CHECK (tone IN (
        'forest', 'ocean', 'indigo', 'terracotta', 'slate',
        'gradient_aurora', 'gradient_ocean', 'gradient_sunset'));

REVOKE UPDATE ON tenants FROM palemo_app;
GRANT UPDATE (name, tone, version) ON tenants TO palemo_app;

ALTER TABLE users ADD COLUMN theme text NOT NULL DEFAULT 'system'
    CONSTRAINT users_theme_check CHECK (theme IN ('light', 'dark', 'system'));

CREATE INDEX users_tenant_name_idx ON users (tenant_id, display_name, id);

ALTER TABLE sessions ADD COLUMN idle_expires_at timestamptz;
UPDATE sessions SET idle_expires_at = least(expires_at, last_seen_at + interval '60 minutes');
ALTER TABLE sessions ALTER COLUMN idle_expires_at SET NOT NULL;
ALTER TABLE sessions ADD CONSTRAINT sessions_idle_expiry_check CHECK (idle_expires_at <= expires_at);

CREATE INDEX divisions_tenant_name_id_idx ON divisions (tenant_id, name, id) WHERE deleted_at IS NULL;
CREATE INDEX teams_tenant_name_id_idx ON teams (tenant_id, name, id) WHERE deleted_at IS NULL;

CREATE POLICY owner_definer_lookup ON users
    FOR SELECT TO palemo_owner
    USING (true);

CREATE FUNCTION auth_dev_login_lookup(p_email text)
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

CREATE POLICY owner_purge_expired_select ON idempotency_keys
    FOR SELECT TO palemo_owner
    USING (expires_at < now());
CREATE POLICY owner_purge_expired_delete ON idempotency_keys
    FOR DELETE TO palemo_owner
    USING (expires_at < now());

CREATE INDEX idempotency_keys_expires_global_idx ON idempotency_keys (expires_at);

CREATE FUNCTION maint_purge_expired_idempotency_keys(p_batch integer) RETURNS bigint
    LANGUAGE sql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    WITH deleted AS (
        DELETE FROM public.idempotency_keys k
        WHERE (k.tenant_id, k.actor_id, k.key) IN (
            SELECT e.tenant_id, e.actor_id, e.key
            FROM public.idempotency_keys e
            WHERE e.expires_at < now()
            ORDER BY e.expires_at
            LIMIT least(greatest(p_batch, 1), 10000))
        RETURNING 1
    )
    SELECT count(*) FROM deleted;
$$;

REVOKE ALL ON FUNCTION maint_purge_expired_idempotency_keys(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION maint_purge_expired_idempotency_keys(integer) TO palemo_app;

ALTER DEFAULT PRIVILEGES FOR ROLE palemo_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

DO $$
DECLARE
    f regprocedure;
BEGIN
    FOR f IN
        SELECT p.oid::regprocedure
        FROM pg_catalog.pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.proowner = (SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'palemo_owner')
    LOOP
        EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC', f);
    END LOOP;
END;
$$;
