DROP FUNCTION maint_list_tenants(uuid, integer, boolean);
DROP FUNCTION auth_provision_tenant_for_ecopa_org(text, text, text, text, text, boolean);
DROP FUNCTION auth_ecopa_user_refs_by_sub(text);
DROP TABLE platform_audit_events;
DROP TABLE oidc_logout_tokens;
DROP TABLE oidc_pending_onboardings;
DROP TABLE oidc_login_states;
DROP TABLE ecopa_webhook_receipts;
ALTER TABLE sessions DROP COLUMN identity_provider;
DROP INDEX users_tenant_ecopa_idx;
ALTER TABLE users
    DROP COLUMN ecopa_synced_at,
    DROP COLUMN ecopa_access_event_at,
    DROP COLUMN ecopa_identity_event_at,
    DROP COLUMN platform_admin,
    DROP COLUMN app_access_status,
    DROP COLUMN identity_status;
DROP TABLE ecopa_config_integration;
