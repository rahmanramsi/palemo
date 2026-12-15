SET LOCAL lock_timeout = '5s';

ALTER TABLE divisions ADD COLUMN archived_at timestamptz;

CREATE INDEX divisions_tenant_archived_idx ON divisions (tenant_id, id)
    WHERE archived_at IS NOT NULL AND deleted_at IS NULL;
