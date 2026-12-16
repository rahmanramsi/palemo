ALTER TABLE oidc_pending_onboardings DROP CONSTRAINT IF EXISTS oidc_pending_onboardings_email_max_254;
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_max_254;
