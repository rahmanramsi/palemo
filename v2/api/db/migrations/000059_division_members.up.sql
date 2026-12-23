ALTER TABLE users
    ADD COLUMN tenant_role text CHECK (tenant_role IN ('admin', 'manager')),
    ADD COLUMN active_division_id uuid,
    ADD CONSTRAINT users_active_division_fk FOREIGN KEY (tenant_id, active_division_id)
        REFERENCES divisions (tenant_id, id) ON DELETE SET NULL (active_division_id);

CREATE TABLE division_members (
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    user_id     uuid        NOT NULL,
    role        text        NOT NULL CHECK (role IN ('supervisor', 'staff')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid,
    PRIMARY KEY (tenant_id, division_id, user_id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX division_members_user_idx ON division_members (tenant_id, user_id);

ALTER TABLE division_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE division_members FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON division_members
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON division_members TO palemo_app;

CREATE UNIQUE INDEX teams_tenant_division_id_uidx ON teams (tenant_id, division_id, id);

ALTER TABLE team_members ADD COLUMN division_id uuid;

ALTER TABLE users DISABLE TRIGGER users_set_updated_at;
ALTER TABLE reviews DISABLE TRIGGER reviews_guard_update;
ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE users SET tenant_role = role
        WHERE tenant_id = v_tenant AND role IN ('admin', 'manager');
        INSERT INTO division_members (tenant_id, division_id, user_id, role, created_at, created_by)
        SELECT ds.tenant_id, ds.division_id, ds.user_id, 'supervisor', ds.created_at, ds.created_by
        FROM division_supervisors ds
        JOIN users u ON u.tenant_id = ds.tenant_id AND u.id = ds.user_id
        WHERE ds.tenant_id = v_tenant AND u.role = 'supervisor';
        UPDATE team_members tm SET division_id = t.division_id
        FROM teams t
        WHERE tm.tenant_id = v_tenant AND t.tenant_id = tm.tenant_id AND t.id = tm.team_id;
        INSERT INTO division_members (tenant_id, division_id, user_id, role)
        SELECT DISTINCT tm.tenant_id, tm.division_id, tm.user_id, 'staff'
        FROM team_members tm
        WHERE tm.tenant_id = v_tenant
        ON CONFLICT (tenant_id, division_id, user_id) DO NOTHING;
        UPDATE reviews SET reviewer_pool = 'supervisors'
        WHERE tenant_id = v_tenant AND reviewer_pool = 'division_supervisors';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'task_reviewers', 'supervisors', 'managers', 'admins'));
ALTER TABLE reviews ENABLE TRIGGER reviews_guard_update;
ALTER TABLE users ENABLE TRIGGER users_set_updated_at;

DROP INDEX reviews_pending_division_idx;
CREATE INDEX reviews_pending_division_idx ON reviews (tenant_id, division_id, submitted_at, id)
    WHERE status = 'pending' AND reviewer_pool = 'supervisors';

ALTER TABLE team_members
    ALTER COLUMN division_id SET NOT NULL,
    ADD CONSTRAINT team_members_team_division_fk FOREIGN KEY (tenant_id, division_id, team_id)
        REFERENCES teams (tenant_id, division_id, id) ON DELETE CASCADE,
    ADD CONSTRAINT team_members_division_member_fk FOREIGN KEY (tenant_id, division_id, user_id)
        REFERENCES division_members (tenant_id, division_id, user_id) ON DELETE CASCADE;

CREATE INDEX team_members_division_user_idx ON team_members (tenant_id, division_id, user_id);

CREATE INDEX tasks_board_division_rank_idx ON tasks (tenant_id, division_id, board_rank, id) WHERE deleted_at IS NULL;

DROP TABLE division_supervisors;

DROP INDEX users_tenant_role_idx;
ALTER TABLE users DROP COLUMN role;
CREATE INDEX users_tenant_tenant_role_idx ON users (tenant_id, tenant_role)
    WHERE deactivated_at IS NULL AND tenant_role IS NOT NULL;

CREATE OR REPLACE FUNCTION auth_provision_tenant_for_ecopa_org(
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
    INSERT INTO public.users (tenant_id, email, display_name, tenant_role, ecopa_sub, platform_admin, ecopa_synced_at)
    VALUES (v_tenant, p_email, p_display_name, 'admin', p_sub, coalesce(p_platform_admin, false), now())
    RETURNING id INTO v_user;
    RETURN QUERY SELECT v_tenant, v_user, 'created'::text;
END;
$$;
