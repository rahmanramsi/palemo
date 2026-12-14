-- 000006 down: reverse order; leaves no objects from the up file.

-- Function EXECUTE hygiene: restore the PostgreSQL default for future owner functions. Existing
-- functions already had no PUBLIC grant before 000006 (each migration revoked it), so the
-- per-function revokes need no reversal.
ALTER DEFAULT PRIVILEGES FOR ROLE palemo_owner GRANT EXECUTE ON FUNCTIONS TO PUBLIC;

DROP FUNCTION maint_purge_expired_idempotency_keys(integer);
DROP INDEX idempotency_keys_expires_global_idx;
DROP POLICY owner_purge_expired_delete ON idempotency_keys;
DROP POLICY owner_purge_expired_select ON idempotency_keys;

DROP FUNCTION auth_dev_login_lookup(text);
DROP POLICY owner_definer_lookup ON users;

DROP INDEX teams_tenant_name_id_idx;
DROP INDEX divisions_tenant_name_id_idx;

ALTER TABLE sessions DROP CONSTRAINT sessions_idle_expiry_check;
ALTER TABLE sessions DROP COLUMN idle_expires_at;

DROP INDEX users_tenant_name_idx;
ALTER TABLE users DROP COLUMN theme;

-- Table-level REVOKE also removes the column-level grants.
REVOKE UPDATE ON tenants FROM palemo_app;
ALTER TABLE tenants DROP COLUMN tone;
GRANT UPDATE ON tenants TO palemo_app;
