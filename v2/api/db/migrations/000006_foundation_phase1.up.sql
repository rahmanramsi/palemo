-- 000006 foundation phase 1/1b: tenant tone, user theme, session idle expiry, keyset indexes,
-- narrower tenants UPDATE grant, function EXECUTE hygiene, pre-tenant helper functions.
--
-- Index note: the indexes below are created with plain CREATE INDEX on existing tables. v2 has
-- never been deployed and every table is empty; the test harness (internal/platform/testdb)
-- applies each file as one implicit transaction and cannot run non-transactional index builds.
-- After the first production deploy the README rule (separate non-transactional file) applies.

-- ---------------------------------------------------------------------------
-- tenants.tone (K-UX3; contract schema Tone)
-- ---------------------------------------------------------------------------
ALTER TABLE tenants ADD COLUMN tone text NOT NULL DEFAULT 'forest'
    CONSTRAINT tenants_tone_check CHECK (tone IN (
        'forest', 'ocean', 'indigo', 'terracotta', 'slate',
        'gradient_aurora', 'gradient_ocean', 'gradient_sunset'));

-- The runtime role may change only the tenant's name and tone (plus version, bumped by the app on
-- If-Match updates). ecopa_organization_id, id and created_at are not writable by palemo_app.
-- updated_at is set by the BEFORE UPDATE trigger, which needs no column privilege.
REVOKE UPDATE ON tenants FROM palemo_app;
GRANT UPDATE (name, tone, version) ON tenants TO palemo_app;

-- ---------------------------------------------------------------------------
-- users.theme (per-user preference, PATCH /me; contract schema ThemeMode)
-- ---------------------------------------------------------------------------
ALTER TABLE users ADD COLUMN theme text NOT NULL DEFAULT 'system'
    CONSTRAINT users_theme_check CHECK (theme IN ('light', 'dark', 'system'));

-- Admin user list and people picker: ORDER BY display_name, id (keyset).
CREATE INDEX users_tenant_name_idx ON users (tenant_id, display_name, id);

-- ---------------------------------------------------------------------------
-- sessions: idle expiry (PLAN §2c: idle 60 min + absolute 12 h, from config).
-- expires_at stays the absolute expiry; idle_expires_at is pushed forward by the (throttled)
-- touch and never past expires_at. Cleanup deletes by expires_at (existing index): an idle-expired
-- session is rejected at lookup and removed at its absolute expiry.
-- ---------------------------------------------------------------------------
ALTER TABLE sessions ADD COLUMN idle_expires_at timestamptz;
UPDATE sessions SET idle_expires_at = least(expires_at, last_seen_at + interval '60 minutes');
ALTER TABLE sessions ALTER COLUMN idle_expires_at SET NOT NULL;
ALTER TABLE sessions ADD CONSTRAINT sessions_idle_expiry_check CHECK (idle_expires_at <= expires_at);

-- ---------------------------------------------------------------------------
-- Keyset indexes for list ordering (name, id) among non-deleted rows.
-- ---------------------------------------------------------------------------
CREATE INDEX divisions_tenant_name_id_idx ON divisions (tenant_id, name, id) WHERE deleted_at IS NULL;
CREATE INDEX teams_tenant_name_id_idx ON teams (tenant_id, name, id) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- Owner-only read policy on users for reviewed SECURITY DEFINER lookups that run before the
-- tenant is known (dev login now; Ecopa sub lookup in phase 8). Same pattern as
-- tenants.owner_definer_lookup; palemo_app is unaffected.
-- ---------------------------------------------------------------------------
CREATE POLICY owner_definer_lookup ON users
    FOR SELECT TO palemo_owner
    USING (true);

-- Dev login (APP_ENV=development only, enforced by the app): email -> candidate accounts across
-- tenants. Returns at most 2 rows so the caller can reject ambiguous emails (email is unique per
-- tenant only). Returns ids and status only, never other user data.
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

-- ---------------------------------------------------------------------------
-- Cross-tenant cleanup of expired idempotency keys (PLAN §2c). idempotency_keys has FORCE RLS,
-- so the owner gets SELECT/DELETE policies limited to expired rows, used only by the definer
-- function below. Deletes at most p_batch rows per call; returns the number deleted.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Function EXECUTE hygiene: functions created later by the owner are not executable by PUBLIC
-- unless granted explicitly; existing owner functions in schema public lose any PUBLIC grant.
-- Trigger functions need no EXECUTE privilege at fire time; app_current_tenant_id and the definer
-- helpers keep their explicit grants to palemo_app.
-- ---------------------------------------------------------------------------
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
