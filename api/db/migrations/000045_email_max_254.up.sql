ALTER TABLE users
    ADD CONSTRAINT users_email_max_254 CHECK (char_length(email) <= 254) NOT VALID;
ALTER TABLE oidc_pending_onboardings
    ADD CONSTRAINT oidc_pending_onboardings_email_max_254 CHECK (char_length(email) <= 254) NOT VALID;
