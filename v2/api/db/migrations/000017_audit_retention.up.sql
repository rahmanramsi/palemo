ALTER TABLE tenants ADD COLUMN audit_retention_days integer NOT NULL DEFAULT 365
    CONSTRAINT tenants_audit_retention_days_check CHECK (audit_retention_days BETWEEN 30 AND 3650);
GRANT UPDATE (audit_retention_days) ON tenants TO palemo_app;

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF TG_OP = 'DELETE' AND TG_LEVEL = 'ROW'
       AND TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'audit_events'
       AND current_setting('palemo.audit_purge', true) = 'on'
       AND current_user = (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid = TG_RELID) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '% on %.% is not allowed (append-only table)', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE FUNCTION audit_purge_expired(p_tenant uuid, p_batch integer) RETURNS integer
    LANGUAGE plpgsql VOLATILE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_cur  text := current_setting('app.tenant_id', true);
    v_days integer;
    v_n    integer;
BEGIN
    IF p_tenant IS NULL THEN
        RAISE EXCEPTION 'audit_purge_expired: tenant required' USING ERRCODE = '22004';
    END IF;
    IF coalesce(v_cur, '') <> '' AND v_cur <> p_tenant::text THEN
        RAISE EXCEPTION 'audit_purge_expired: another tenant is set in this transaction' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('app.tenant_id', p_tenant::text, true);
    SELECT t.audit_retention_days INTO v_days FROM public.tenants t WHERE t.id = p_tenant;
    IF NOT FOUND THEN
        RETURN 0;
    END IF;
    PERFORM set_config('palemo.audit_purge', 'on', true);
    DELETE FROM public.audit_events a
    WHERE a.tenant_id = p_tenant
      AND a.id IN (SELECT e.id
                   FROM public.audit_events e
                   WHERE e.tenant_id = p_tenant
                     AND e.created_at < now() - make_interval(days => v_days)
                   ORDER BY e.created_at
                   LIMIT least(greatest(coalesce(p_batch, 1000), 1), 10000));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    PERFORM set_config('palemo.audit_purge', 'off', true);
    RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION audit_purge_expired(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION audit_purge_expired(uuid, integer) TO palemo_app;
