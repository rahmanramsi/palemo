CREATE TABLE ecopa_config_integration (
    id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY CHECK (id > 0),
    name  varchar(100) NOT NULL UNIQUE,
    value text
);
GRANT SELECT, INSERT, UPDATE ON ecopa_config_integration TO palemo_app;

ALTER TABLE users
    ADD COLUMN identity_status text NOT NULL DEFAULT 'active'
        CONSTRAINT users_identity_status_check CHECK (identity_status IN ('active', 'disabled', 'deleted')),
    ADD COLUMN app_access_status text NOT NULL DEFAULT 'active'
        CONSTRAINT users_app_access_status_check CHECK (app_access_status IN ('active', 'revoked')),
    ADD COLUMN platform_admin boolean NOT NULL DEFAULT false,
    ADD COLUMN ecopa_identity_event_at timestamptz,
    ADD COLUMN ecopa_access_event_at timestamptz,
    ADD COLUMN ecopa_synced_at timestamptz;

CREATE INDEX users_tenant_ecopa_idx ON users (tenant_id, id) WHERE ecopa_sub IS NOT NULL;

ALTER TABLE sessions ADD COLUMN identity_provider text NOT NULL DEFAULT 'dev'
    CONSTRAINT sessions_identity_provider_check CHECK (identity_provider IN ('dev', 'ecopa'));

CREATE TABLE ecopa_webhook_receipts (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    event_id    text        NOT NULL UNIQUE CHECK (char_length(event_id) BETWEEN 1 AND 128),
    event       text        NOT NULL CHECK (char_length(event) BETWEEN 1 AND 100),
    delivery_id text        NOT NULL CHECK (char_length(delivery_id) BETWEEN 1 AND 128),
    occurred_at timestamptz NOT NULL,
    tenant_id   uuid        REFERENCES tenants (id),
    status      text        NOT NULL CHECK (status IN ('applied', 'ignored', 'stale')),
    code        text        CHECK (char_length(code) BETWEEN 1 AND 64),
    received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ecopa_webhook_receipts_received_idx ON ecopa_webhook_receipts (received_at);
GRANT SELECT, INSERT, DELETE ON ecopa_webhook_receipts TO palemo_app;

CREATE TABLE oidc_login_states (
    state_hash    bytea       NOT NULL PRIMARY KEY CHECK (octet_length(state_hash) = 32),
    binding_hash  bytea       NOT NULL CHECK (octet_length(binding_hash) = 32),
    return_to     text        NOT NULL CHECK (char_length(return_to) BETWEEN 1 AND 512),
    code_verifier text        CHECK (char_length(code_verifier) BETWEEN 43 AND 128),
    created_at    timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    used_at       timestamptz,
    CHECK (expires_at > created_at)
);
CREATE INDEX oidc_login_states_expires_idx ON oidc_login_states (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON oidc_login_states TO palemo_app;

CREATE TABLE oidc_pending_onboardings (
    token_hash            bytea       NOT NULL PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    ecopa_sub             text        NOT NULL CHECK (char_length(ecopa_sub) BETWEEN 1 AND 255),
    ecopa_organization_id text        NOT NULL CHECK (char_length(ecopa_organization_id) BETWEEN 1 AND 255),
    organization_name     text        NOT NULL CHECK (char_length(organization_name) BETWEEN 1 AND 255),
    email                 text        NOT NULL CHECK (char_length(email) BETWEEN 3 AND 320),
    display_name          text        NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 200),
    platform_admin        boolean     NOT NULL DEFAULT false,
    can_create_workspace  boolean     NOT NULL,
    created_at            timestamptz NOT NULL DEFAULT now(),
    expires_at            timestamptz NOT NULL,
    used_at               timestamptz,
    idempotency_key_hash  bytea       CHECK (octet_length(idempotency_key_hash) = 32),
    tenant_id             uuid        REFERENCES tenants (id),
    user_id               uuid,
    CHECK (expires_at > created_at),
    CHECK ((user_id IS NULL) = (tenant_id IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX oidc_pending_onboardings_expires_idx ON oidc_pending_onboardings (expires_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON oidc_pending_onboardings TO palemo_app;

CREATE TABLE oidc_logout_tokens (
    issuer      text        NOT NULL CHECK (char_length(issuer) BETWEEN 1 AND 2048),
    jti         text        NOT NULL CHECK (char_length(jti) BETWEEN 1 AND 255),
    expires_at  timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (issuer, jti)
);
CREATE INDEX oidc_logout_tokens_expires_idx ON oidc_logout_tokens (expires_at);
GRANT SELECT, INSERT, DELETE ON oidc_logout_tokens TO palemo_app;

CREATE TABLE platform_audit_events (
    id              uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    actor_type      text        NOT NULL CHECK (actor_type IN ('user', 'system', 'cli')),
    actor_tenant_id uuid,
    actor_id        uuid,
    action          text        NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
    request_id      text        CHECK (char_length(request_id) BETWEEN 1 AND 128),
    before          jsonb       CHECK (pg_column_size(before) <= 65536),
    after           jsonb       CHECK (pg_column_size(after) <= 65536),
    created_at      timestamptz NOT NULL DEFAULT now(),
    CHECK ((actor_type = 'user') = (actor_id IS NOT NULL)),
    CHECK ((actor_id IS NULL) = (actor_tenant_id IS NULL)),
    FOREIGN KEY (actor_tenant_id, actor_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX platform_audit_events_created_idx ON platform_audit_events (created_at DESC, id DESC);

CREATE TRIGGER platform_audit_events_append_only BEFORE UPDATE OR DELETE ON platform_audit_events
    FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER platform_audit_events_no_truncate BEFORE TRUNCATE ON platform_audit_events
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

GRANT SELECT, INSERT ON platform_audit_events TO palemo_app;

CREATE FUNCTION auth_ecopa_user_refs_by_sub(p_sub text)
    RETURNS TABLE (tenant_id uuid, user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT u.tenant_id, u.id
    FROM public.users u
    WHERE u.ecopa_sub = p_sub
    ORDER BY u.tenant_id, u.id
    LIMIT 100;
$$;
REVOKE ALL ON FUNCTION auth_ecopa_user_refs_by_sub(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_ecopa_user_refs_by_sub(text) TO palemo_app;

CREATE FUNCTION auth_provision_tenant_for_ecopa_org(
    p_org_id text, p_tenant_name text, p_sub text, p_email text, p_display_name text, p_platform_admin boolean)
    RETURNS TABLE (tenant_id uuid, user_id uuid, outcome text)
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_tenant uuid := pg_catalog.uuidv7();
    v_user   uuid;
BEGIN
    IF p_org_id IS NULL OR p_sub IS NULL OR p_email IS NULL OR p_display_name IS NULL OR p_tenant_name IS NULL THEN
        RAISE EXCEPTION 'auth_provision_tenant_for_ecopa_org: missing argument' USING ERRCODE = '22004';
    END IF;
    PERFORM pg_catalog.set_config('app.tenant_id', v_tenant::text, true);
    INSERT INTO public.tenants (id, name, ecopa_organization_id)
    VALUES (v_tenant, p_tenant_name, p_org_id)
    ON CONFLICT (ecopa_organization_id) DO NOTHING;
    IF NOT FOUND THEN
        PERFORM pg_catalog.set_config('app.tenant_id', '', true);
        RETURN QUERY
            SELECT t.id, NULL::uuid, 'already_linked'::text
            FROM public.tenants t WHERE t.ecopa_organization_id = p_org_id;
        RETURN;
    END IF;
    INSERT INTO public.users (tenant_id, email, display_name, role, ecopa_sub, platform_admin, ecopa_synced_at)
    VALUES (v_tenant, p_email, p_display_name, 'admin', p_sub, coalesce(p_platform_admin, false), now())
    RETURNING id INTO v_user;
    RETURN QUERY SELECT v_tenant, v_user, 'created'::text;
END;
$$;
REVOKE ALL ON FUNCTION auth_provision_tenant_for_ecopa_org(text, text, text, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_provision_tenant_for_ecopa_org(text, text, text, text, text, boolean) TO palemo_app;

CREATE FUNCTION maint_list_tenants(p_after uuid, p_limit integer, p_linked_only boolean)
    RETURNS TABLE (tenant_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT t.id
    FROM public.tenants t
    WHERE (p_after IS NULL OR t.id > p_after)
      AND (NOT coalesce(p_linked_only, false) OR t.ecopa_organization_id IS NOT NULL)
    ORDER BY t.id
    LIMIT least(greatest(coalesce(p_limit, 100), 1), 1000);
$$;
REVOKE ALL ON FUNCTION maint_list_tenants(uuid, integer, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION maint_list_tenants(uuid, integer, boolean) TO palemo_app;
