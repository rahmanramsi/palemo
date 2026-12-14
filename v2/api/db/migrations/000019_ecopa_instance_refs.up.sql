-- 000019: instance-level Ecopa tables (no RLS, PLAN K2' instance exceptions) must not carry
-- a column named tenant_id: the RLS catalog rule treats every such table as tenant data.
-- These columns are nullable references to the tenant an event/onboarding resolved to.
ALTER TABLE ecopa_webhook_receipts RENAME COLUMN tenant_id TO target_tenant_id;
ALTER TABLE oidc_pending_onboardings RENAME COLUMN tenant_id TO result_tenant_id;
ALTER TABLE oidc_pending_onboardings RENAME COLUMN user_id TO result_user_id;
