SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS divisions_tenant_archived_idx;
ALTER TABLE divisions DROP COLUMN IF EXISTS archived_at;
