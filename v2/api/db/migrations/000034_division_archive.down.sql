-- Reverse of 000034: every archived division becomes active again (the archive state is lost;
-- its history stays in audit_events). No other data changes.
SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS divisions_tenant_archived_idx;
ALTER TABLE divisions DROP COLUMN IF EXISTS archived_at;
