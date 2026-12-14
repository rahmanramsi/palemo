DROP FUNCTION audit_purge_expired(uuid, integer);

-- Restore the strict append-only trigger of 000001.
CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    RAISE EXCEPTION '% on %.% is not allowed (append-only table)', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

REVOKE UPDATE (audit_retention_days) ON tenants FROM palemo_app;
ALTER TABLE tenants DROP COLUMN audit_retention_days;
