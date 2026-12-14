-- 000022 (final eval AUTHN-1): Ecopa webhook user.disabled/user.deleted/app.access.revoked,
-- user.updated (status false / platform_admin change) and back-channel logout invalidate the
-- open case-2 onboardings of a subject (GlobalInvalidatePendingOnboardingsBySub). Partial index:
-- only unused rows are ever looked up by subject. Plain CREATE INDEX (testdb rejects the
-- concurrent variant; the table only holds 15-minute rows).
CREATE INDEX oidc_pending_onboardings_sub_idx ON oidc_pending_onboardings (ecopa_sub)
    WHERE used_at IS NULL;
