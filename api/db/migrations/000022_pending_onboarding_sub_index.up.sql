CREATE INDEX oidc_pending_onboardings_sub_idx ON oidc_pending_onboardings (ecopa_sub)
    WHERE used_at IS NULL;
