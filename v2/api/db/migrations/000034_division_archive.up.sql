-- 000034 archive divisions (admin; POST /divisions/{id}/archive | /unarchive).
--
-- archived_at NULL = active. Archiving changes no data inside the division: it is hidden by
-- default from lists/aggregates across divisions (SQL predicates on archived_at) and every
-- mutation of the division or its records is refused (409 division_archived) by the shared
-- guard (authz.Decide + a FOR KEY SHARE re-check in the mutation transaction; archive/unarchive
-- take FOR UPDATE on the division row). The unique name index (divisions_tenant_name_uidx,
-- WHERE deleted_at IS NULL) is unchanged on purpose: an archived division keeps its name.
--
-- divisions_tenant_archived_idx serves the per-request set of archived division ids (principal
-- batch), the NOT EXISTS anti-joins of hidden-by-default lists, and GET /divisions?archived=true.
-- Nullable column without default: catalog-only, no table rewrite. Plain CREATE INDEX: the
-- divisions table is tiny per tenant and v2 is not deployed (db/README.md exception, as 000024).
SET LOCAL lock_timeout = '5s';

ALTER TABLE divisions ADD COLUMN archived_at timestamptz;

CREATE INDEX divisions_tenant_archived_idx ON divisions (tenant_id, id)
    WHERE archived_at IS NOT NULL AND deleted_at IS NULL;
