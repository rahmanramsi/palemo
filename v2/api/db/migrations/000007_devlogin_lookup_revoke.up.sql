-- The dev login lookup (auth_dev_login_lookup, 000006) is a SECURITY DEFINER
-- cross-tenant email -> (user, tenant, status) oracle. It must not be
-- executable by the runtime role in a migrated database: production never
-- grants it. Development opts in explicitly with `make seed-dev` (owner role,
-- refuses APP_ENV=production), which re-grants EXECUTE to palemo_app.
REVOKE EXECUTE ON FUNCTION auth_dev_login_lookup(text) FROM palemo_app;
