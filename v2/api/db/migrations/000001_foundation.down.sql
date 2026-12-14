-- Reverse of 000001_foundation.
DROP TABLE IF EXISTS idempotency_keys;
-- audit_events has an append-only trigger; DROP TABLE is not blocked by row/TRUNCATE triggers.
DROP TABLE IF EXISTS audit_events;
DROP TABLE IF EXISTS sessions;
DROP TABLE IF EXISTS users;
DROP FUNCTION IF EXISTS auth_tenant_id_by_ecopa_org(text);
DROP TABLE IF EXISTS tenants;
DROP FUNCTION IF EXISTS forbid_mutation();
DROP FUNCTION IF EXISTS set_updated_at();
DROP FUNCTION IF EXISTS app_current_tenant_id();
