ALTER TABLE ecopa_webhook_receipts RENAME COLUMN tenant_id TO target_tenant_id;
ALTER TABLE oidc_pending_onboardings RENAME COLUMN tenant_id TO result_tenant_id;
ALTER TABLE oidc_pending_onboardings RENAME COLUMN user_id TO result_user_id;
