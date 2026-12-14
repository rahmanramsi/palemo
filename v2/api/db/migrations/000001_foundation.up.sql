-- 000001 foundation: tenant context helpers, tenants, users, sessions, audit_events, idempotency_keys.
-- Runs as palemo_owner (owner of everything). Runtime role palemo_app gets explicit, minimal grants.
-- Conventions (see db/README.md): uuidv7() PKs, text + CHECK instead of Postgres enums,
-- UNIQUE (tenant_id, id) on every tenant table, composite (tenant_id, x_id) foreign keys,
-- RLS ENABLE + FORCE with policy tenant_id = app_current_tenant_id().

-- Schema access for the runtime role (also granted by deploy/postgres/initdb; repeated so a
-- fresh database created by palemo_owner works the same). Not revoked in down: harmless and
-- shared with the init script.
GRANT USAGE ON SCHEMA public TO palemo_app;

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- Current tenant from the transaction-local setting app.tenant_id
-- (set by the app with set_config('app.tenant_id', $1, true)).
-- Missing or empty setting -> NULL -> every RLS policy evaluates to NULL -> no rows.
-- Plain SQL, STABLE, SECURITY INVOKER, no SET clause: the planner inlines it into policies.
CREATE FUNCTION app_current_tenant_id() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    RETURN NULLIF(pg_catalog.current_setting('app.tenant_id', true), '')::uuid;

REVOKE ALL ON FUNCTION app_current_tenant_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_current_tenant_id() TO palemo_app;

-- Generic BEFORE UPDATE trigger: keeps updated_at current. version is bumped by the app (If-Match).
CREATE FUNCTION set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION set_updated_at() FROM PUBLIC;

-- Generic trigger for append-only tables: rejects UPDATE, DELETE and TRUNCATE for every role,
-- including the owner (defense in depth on top of the missing grants).
-- Phase 8 (Ecopa audit retention, 30-3650 days per organization): a retention-purge function owned
-- by palemo_owner will be the single allowed path; it will be added by CREATE OR REPLACE of this
-- function (e.g. permitting DELETE only for current_user = owner AND a tx-local purge flag set by
-- that SECURITY DEFINER function). Nothing here needs to change before then.
CREATE FUNCTION forbid_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION '% on %.% is not allowed (append-only table)', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE ALL ON FUNCTION forbid_mutation() FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- tenants
-- ---------------------------------------------------------------------------
CREATE TABLE tenants (
    id                    uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    name                  text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    -- Ecopa organization.id (PLAN D1). Globally unique; NULL until linked.
    ecopa_organization_id text        UNIQUE CHECK (char_length(ecopa_organization_id) BETWEEN 1 AND 255),
    created_at            timestamptz NOT NULL DEFAULT now(),
    updated_at            timestamptz NOT NULL DEFAULT now(),
    version               integer     NOT NULL DEFAULT 1 CHECK (version >= 1)
);

CREATE TRIGGER tenants_set_updated_at BEFORE UPDATE ON tenants
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenants
    USING (id = app_current_tenant_id())
    WITH CHECK (id = app_current_tenant_id());

-- Tenant provisioning is not a runtime-role action (no INSERT/DELETE grant); see db/README.md.
GRANT SELECT, UPDATE ON tenants TO palemo_app;

-- Pre-tenant resolution for Ecopa login (phase 8): organization.id -> tenant id.
-- SECURITY DEFINER (owner) because tenants is under RLS and the tenant is not known yet.
-- Returns only the id; fixed search_path; EXECUTE only for palemo_app.
-- Note: tenants has FORCE RLS, so the owner also needs a policy bypass here: the function sets
-- nothing and instead relies on the dedicated policy below (owner-only, SELECT-only).
CREATE FUNCTION auth_tenant_id_by_ecopa_org(p_ecopa_organization_id text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT t.id FROM public.tenants t WHERE t.ecopa_organization_id = p_ecopa_organization_id;
$$;

REVOKE ALL ON FUNCTION auth_tenant_id_by_ecopa_org(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_tenant_id_by_ecopa_org(text) TO palemo_app;

-- Read-only policy for the owner role only, so SECURITY DEFINER lookups can resolve a tenant
-- before app.tenant_id is known. palemo_app is unaffected (policies are per role).
CREATE POLICY owner_definer_lookup ON tenants
    FOR SELECT TO palemo_owner
    USING (true);

-- ---------------------------------------------------------------------------
-- users
-- ---------------------------------------------------------------------------
CREATE TABLE users (
    id             uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id      uuid        NOT NULL REFERENCES tenants (id),
    -- Normalized by the app (trimmed, lower-case); the CHECK rejects non-normalized values.
    email          text        NOT NULL CHECK (
                                   char_length(email) BETWEEN 3 AND 320
                                   AND email = lower(btrim(email))
                                   AND position('@' IN email) > 1),
    display_name   text        NOT NULL CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 200 AND display_name = btrim(display_name)),
    role           text        NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'manager', 'supervisor', 'staff')),
    locale         text        NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'id')),
    -- Ecopa subject. Unique per tenant (one Ecopa person may belong to several organizations,
    -- each mapped to its own tenant and its own users row; PLAN D2 multi-organization).
    ecopa_sub      text        CHECK (char_length(ecopa_sub) BETWEEN 1 AND 255),
    deactivated_at timestamptz,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    version        integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, ecopa_sub)
);

-- Email is a mutable attribute for Ecopa accounts (ECOPA.md P5): uniqueness applies only to
-- local (non-Ecopa) accounts, so an upsert by `sub` never fails on an email clash. The CHECK
-- above already forces lower-case, so (tenant_id, email) is equivalent to (tenant_id, lower(email))
-- and stays usable by plain `email = $1` lookups.
CREATE UNIQUE INDEX users_local_email_uq ON users (tenant_id, email) WHERE ecopa_sub IS NULL;
CREATE INDEX users_tenant_email_idx ON users (tenant_id, email);
-- Cross-tenant lookup by Ecopa subject (ECOPA.md P6; used by a SECURITY DEFINER helper in phase 8).
CREATE INDEX users_ecopa_sub_idx ON users (ecopa_sub) WHERE ecopa_sub IS NOT NULL;

CREATE INDEX users_tenant_role_idx ON users (tenant_id, role) WHERE deactivated_at IS NULL;

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON users
    USING (tenant_id = app_current_tenant_id())
    WITH CHECK (tenant_id = app_current_tenant_id());

-- Users are deactivated, never deleted (audit/history references).
GRANT SELECT, INSERT, UPDATE ON users TO palemo_app;

-- ---------------------------------------------------------------------------
-- sessions — NO RLS (K2'): looked up by token hash before the tenant is known.
-- Every query must still filter by token_hash / user_id / tenant_id explicitly.
-- ---------------------------------------------------------------------------
CREATE TABLE sessions (
    id           uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    -- SHA-256 of the 32-byte random token; the raw token is never stored.
    token_hash   bytea       NOT NULL UNIQUE CHECK (octet_length(token_hash) = 32),
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    user_id      uuid        NOT NULL,
    oidc_sid     text        CHECK (char_length(oidc_sid) BETWEEN 1 AND 255),
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    expires_at   timestamptz NOT NULL,
    revoked_at   timestamptz,
    CHECK (expires_at > created_at),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX sessions_user_idx ON sessions (tenant_id, user_id);
CREATE INDEX sessions_oidc_sid_idx ON sessions (oidc_sid) WHERE oidc_sid IS NOT NULL;
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

GRANT SELECT, INSERT, UPDATE, DELETE ON sessions TO palemo_app;

-- ---------------------------------------------------------------------------
-- audit_events — append-only.
-- ---------------------------------------------------------------------------
CREATE TABLE audit_events (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    -- NULL actor = system action (actor_type = 'system').
    actor_type  text        NOT NULL DEFAULT 'user' CHECK (actor_type IN ('user', 'system')),
    actor_id    uuid,
    action      text        NOT NULL CHECK (char_length(action) BETWEEN 1 AND 100),
    entity_type text        NOT NULL CHECK (char_length(entity_type) BETWEEN 1 AND 64),
    entity_id   uuid,
    request_id  text        CHECK (char_length(request_id) BETWEEN 1 AND 128),
    before      jsonb       CHECK (pg_column_size(before) <= 65536),
    after       jsonb       CHECK (pg_column_size(after) <= 65536),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK ((actor_type = 'user') = (actor_id IS NOT NULL)),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX audit_events_tenant_created_idx ON audit_events (tenant_id, created_at DESC, id DESC);
CREATE INDEX audit_events_entity_idx ON audit_events (tenant_id, entity_type, entity_id, created_at DESC);
CREATE INDEX audit_events_actor_idx ON audit_events (tenant_id, actor_id, created_at DESC) WHERE actor_id IS NOT NULL;

CREATE TRIGGER audit_events_append_only BEFORE UPDATE OR DELETE ON audit_events
    FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON audit_events
    USING (tenant_id = app_current_tenant_id())
    WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT ON audit_events TO palemo_app;

-- ---------------------------------------------------------------------------
-- idempotency_keys — scope (tenant_id, actor_id, key); IETF Idempotency-Key draft.
-- ---------------------------------------------------------------------------
CREATE TABLE idempotency_keys (
    tenant_id           uuid        NOT NULL REFERENCES tenants (id),
    actor_id            uuid        NOT NULL,
    key                 text        NOT NULL CHECK (char_length(key) BETWEEN 1 AND 255),
    -- Method + route pattern the key was first used with (mismatch -> 422 like a payload change).
    method              text        NOT NULL CHECK (method IN ('POST', 'PUT', 'PATCH', 'DELETE')),
    route               text        NOT NULL CHECK (char_length(route) BETWEEN 1 AND 255),
    -- SHA-256 of the canonical request (method, route, body).
    request_fingerprint bytea       NOT NULL CHECK (octet_length(request_fingerprint) = 32),
    status              text        NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed')),
    response_status     smallint    CHECK (response_status BETWEEN 100 AND 599),
    response_headers    jsonb       CHECK (pg_column_size(response_headers) <= 16384),
    response_body       bytea       CHECK (octet_length(response_body) <= 1048576),
    created_at          timestamptz NOT NULL DEFAULT now(),
    completed_at        timestamptz,
    expires_at          timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, actor_id, key),
    CHECK (expires_at > created_at),
    CHECK ((status = 'completed') = (response_status IS NOT NULL AND completed_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX idempotency_keys_expires_idx ON idempotency_keys (tenant_id, expires_at);

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON idempotency_keys
    USING (tenant_id = app_current_tenant_id())
    WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON idempotency_keys TO palemo_app;
