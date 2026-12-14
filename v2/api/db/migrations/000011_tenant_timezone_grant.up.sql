-- 000011: let the runtime role write tenants.timezone (PATCH /tenant, wave 4).
-- 000006 narrowed the tenants UPDATE grant to (name, tone, version); 000010 added timezone
-- without extending it.
GRANT UPDATE (timezone) ON tenants TO palemo_app;
