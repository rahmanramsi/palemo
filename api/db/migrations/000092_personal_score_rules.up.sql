SET LOCAL lock_timeout = '5s';

CREATE TABLE kpi_former_pics (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    kpi_id     uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    removed_by uuid,
    removed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, kpi_id, user_id),
    FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, removed_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX kpi_former_pics_user_idx ON kpi_former_pics (tenant_id, user_id, kpi_id);

ALTER TABLE kpi_former_pics ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_former_pics FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpi_former_pics
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON kpi_former_pics TO palemo_app;

CREATE FUNCTION kpi_pics_end_former() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    DELETE FROM kpi_former_pics
    WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.kpi_id AND user_id = NEW.user_id;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION kpi_pics_end_former() FROM PUBLIC;

CREATE TRIGGER kpi_pics_end_former AFTER INSERT ON kpi_pics
    FOR EACH ROW EXECUTE FUNCTION kpi_pics_end_former();

CREATE FUNCTION lock_score_setters(p_tenant_id uuid) RETURNS void
    LANGUAGE sql
    VOLATILE
AS $$
    SELECT pg_advisory_xact_lock(hashtextextended('score_setters:' || p_tenant_id::text, 0));
$$;

CREATE FUNCTION is_only_score_setter(p_tenant_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql
    STABLE
AS $$
    SELECT count(*) = 1 AND coalesce(bool_and(u.id = p_user_id), false)
    FROM users u
    WHERE u.tenant_id = p_tenant_id
      AND u.tenant_role IN ('admin', 'manager')
      AND u.deactivated_at IS NULL
      AND u.identity_status = 'active'
      AND u.app_access_status = 'active';
$$;

REVOKE ALL ON FUNCTION lock_score_setters(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION is_only_score_setter(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lock_score_setters(uuid) TO palemo_app;
GRANT EXECUTE ON FUNCTION is_only_score_setter(uuid, uuid) TO palemo_app;

CREATE FUNCTION users_lock_score_setters() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('score_setters:' || NEW.tenant_id::text, 0));
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION users_lock_score_setters() FROM PUBLIC;

CREATE TRIGGER users_lock_score_setters_insert BEFORE INSERT ON users
    FOR EACH ROW WHEN (NEW.tenant_role IS NOT NULL)
    EXECUTE FUNCTION users_lock_score_setters();

CREATE TRIGGER users_lock_score_setters_update
    BEFORE UPDATE OF tenant_role, deactivated_at, identity_status, app_access_status ON users
    FOR EACH ROW WHEN (
        (OLD.tenant_role IS NOT NULL OR NEW.tenant_role IS NOT NULL)
        AND (OLD.tenant_role, OLD.deactivated_at, OLD.identity_status, OLD.app_access_status)
            IS DISTINCT FROM (NEW.tenant_role, NEW.deactivated_at, NEW.identity_status, NEW.app_access_status))
    EXECUTE FUNCTION users_lock_score_setters();

ALTER TABLE personal_scores ADD COLUMN self_set boolean NOT NULL DEFAULT false;
ALTER TABLE personal_scores DROP CONSTRAINT personal_scores_check1;
ALTER TABLE personal_scores ADD CONSTRAINT personal_scores_self_set_check CHECK (self_set = (set_by = user_id));

CREATE FUNCTION personal_scores_guard_self_set() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM lock_score_setters(NEW.tenant_id);
    IF NOT is_only_score_setter(NEW.tenant_id, NEW.user_id) THEN
        RAISE EXCEPTION 'only the sole active admin or manager sets their own score'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'personal_scores_only_score_setter';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION personal_scores_guard_self_set() FROM PUBLIC;

CREATE TRIGGER personal_scores_guard_self_set BEFORE INSERT ON personal_scores
    FOR EACH ROW WHEN (NEW.set_by = NEW.user_id)
    EXECUTE FUNCTION personal_scores_guard_self_set();

ALTER TABLE personal_score_kpis
    ADD COLUMN zero_periods integer NOT NULL DEFAULT 0 CHECK (zero_periods >= 0);
