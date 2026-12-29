DROP INDEX tasks_board_division_rank_idx;
ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'staff' CHECK (role IN ('admin', 'manager', 'supervisor', 'staff'));
CREATE INDEX users_tenant_role_idx ON users (tenant_id, role) WHERE deactivated_at IS NULL;

CREATE TABLE division_supervisors (
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    user_id     uuid        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid        NOT NULL,
    PRIMARY KEY (tenant_id, division_id, user_id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX division_supervisors_user_idx ON division_supervisors (tenant_id, user_id);

ALTER TABLE division_supervisors ENABLE ROW LEVEL SECURITY;
ALTER TABLE division_supervisors FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON division_supervisors
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON division_supervisors TO palemo_app;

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
        UPDATE users u SET role = CASE
            WHEN u.tenant_role IS NOT NULL THEN u.tenant_role
            WHEN EXISTS (
                SELECT 1 FROM division_members dm
                WHERE dm.tenant_id = u.tenant_id AND dm.user_id = u.id AND dm.role = 'supervisor')
                THEN 'supervisor'
            ELSE 'staff' END
        WHERE u.tenant_id = v_tenant;
        INSERT INTO division_supervisors (tenant_id, division_id, user_id, created_at, created_by)
        SELECT dm.tenant_id, dm.division_id, dm.user_id, dm.created_at, coalesce(dm.created_by, dm.user_id)
        FROM division_members dm
        WHERE dm.tenant_id = v_tenant AND dm.role = 'supervisor';
        UPDATE reviews SET reviewer_pool = 'division_supervisors'
        WHERE tenant_id = v_tenant AND reviewer_pool = 'supervisors';
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'task_reviewers', 'division_supervisors', 'managers', 'admins'));
ALTER TABLE reviews ENABLE TRIGGER reviews_guard_update;
ALTER TABLE users ENABLE TRIGGER users_set_updated_at;

DROP INDEX reviews_pending_division_idx;
CREATE INDEX reviews_pending_division_idx ON reviews (tenant_id, division_id, submitted_at, id)
    WHERE status = 'pending' AND reviewer_pool = 'division_supervisors';

DROP INDEX team_members_division_user_idx;
ALTER TABLE team_members
    DROP CONSTRAINT team_members_division_member_fk,
    DROP CONSTRAINT team_members_team_division_fk,
    DROP COLUMN division_id;
DROP INDEX teams_tenant_division_id_uidx;

DROP TABLE division_members;

DROP INDEX users_tenant_tenant_role_idx;
ALTER TABLE users
    DROP CONSTRAINT users_active_division_fk,
    DROP COLUMN active_division_id,
    DROP COLUMN tenant_role;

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
    INSERT INTO public.users (tenant_id, email, display_name, role, ecopa_sub, platform_admin, ecopa_synced_at)
    VALUES (v_tenant, p_email, p_display_name, 'admin', p_sub, coalesce(p_platform_admin, false), now())
    RETURNING id INTO v_user;
    RETURN QUERY SELECT v_tenant, v_user, 'created'::text;
END;
$$;
