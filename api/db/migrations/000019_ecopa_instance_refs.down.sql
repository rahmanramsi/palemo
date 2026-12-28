ALTER TABLE oidc_pending_onboardings RENAME COLUMN result_user_id TO user_id;
ALTER TABLE oidc_pending_onboardings RENAME COLUMN result_tenant_id TO tenant_id;
ALTER TABLE ecopa_webhook_receipts RENAME COLUMN target_tenant_id TO tenant_id;
