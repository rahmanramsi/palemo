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

REVOKE UPDATE ON tenants FROM palemo_app;
ALTER TABLE tenants DROP COLUMN tone;
GRANT UPDATE ON tenants TO palemo_app;
