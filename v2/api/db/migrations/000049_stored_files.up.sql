SET LOCAL lock_timeout = '5s';

CREATE TABLE stored_files (
    id           uuid        NOT NULL PRIMARY KEY,
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    purpose      text        NOT NULL CHECK (purpose IN ('task_attachment', 'kpi_evidence')),
    object_key   text        NOT NULL UNIQUE CHECK (char_length(object_key) BETWEEN 1 AND 200),
    media_type   text        NOT NULL CHECK (media_type IN (
                                 'image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'text/csv',
                                 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                                 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                                 'application/vnd.openxmlformats-officedocument.presentationml.presentation')),
    size_bytes   bigint      NOT NULL CHECK (size_bytes > 0),
    sha256       bytea       NOT NULL CHECK (octet_length(sha256) = 32),
    display_name text        NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 200),
    status       text        NOT NULL CHECK (status IN ('pending', 'available', 'blocked')),
    created_by   uuid        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    scanned_at   timestamptz,
    deleted_at   timestamptz,
    deleted_by   uuid,
    purged_at    timestamptz,
    UNIQUE (tenant_id, id),
    CHECK (purged_at IS NULL OR deleted_at IS NOT NULL),
    CHECK (status <> 'blocked' OR deleted_at IS NOT NULL),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, deleted_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX stored_files_purge_idx ON stored_files (tenant_id, deleted_at) WHERE deleted_at IS NOT NULL AND purged_at IS NULL;
CREATE INDEX stored_files_pending_idx ON stored_files (tenant_id, created_at) WHERE status = 'pending' AND deleted_at IS NULL;

CREATE TABLE tenant_file_usage (
    tenant_id  uuid        NOT NULL PRIMARY KEY REFERENCES tenants (id),
    used_bytes bigint      NOT NULL DEFAULT 0 CHECK (used_bytes >= 0),
    file_count integer     NOT NULL DEFAULT 0 CHECK (file_count >= 0),
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE stored_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE stored_files FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON stored_files
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE tenant_file_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_file_usage FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_file_usage
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON stored_files, tenant_file_usage TO palemo_app;

CREATE FUNCTION stored_files_release_usage() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    UPDATE tenant_file_usage
    SET used_bytes = greatest(used_bytes - NEW.size_bytes, 0),
        file_count = greatest(file_count - 1, 0),
        updated_at = now()
    WHERE tenant_id = NEW.tenant_id;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION stored_files_release_usage() FROM PUBLIC;

CREATE TRIGGER stored_files_release_usage AFTER UPDATE OF deleted_at ON stored_files
    FOR EACH ROW WHEN (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
    EXECUTE FUNCTION stored_files_release_usage();
