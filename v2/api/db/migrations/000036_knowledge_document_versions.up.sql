SET LOCAL lock_timeout = '5s';

CREATE TABLE knowledge_document_versions (
    id                       uuid        NOT NULL PRIMARY KEY,
    tenant_id                uuid        NOT NULL REFERENCES tenants (id),
    item_id                  uuid        NOT NULL,
    number                   integer     NOT NULL CONSTRAINT knowledge_document_versions_number_check CHECK (number >= 1),
    object_key               text        NOT NULL CONSTRAINT knowledge_document_versions_object_key_check
                                 CHECK (object_key = 'tenants/' || tenant_id || '/knowledge/' || item_id || '/versions/' || id),
    media_type               text        NOT NULL CONSTRAINT knowledge_document_versions_media_type_check CHECK (media_type IN (
                                 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                                 'application/vnd.ms-word.document.macroEnabled.12')),
    size_bytes               bigint      NOT NULL CONSTRAINT knowledge_document_versions_size_check
                                 CHECK (size_bytes BETWEEN 1 AND 52428800),
    sha256                   bytea       NOT NULL CONSTRAINT knowledge_document_versions_sha256_check CHECK (octet_length(sha256) = 32),
    extraction_status        text        NOT NULL CONSTRAINT knowledge_document_versions_extraction_status_check
                                 CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    reading                  jsonb       CONSTRAINT knowledge_document_versions_reading_check
                                 CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304)),
    document_text            text        NOT NULL DEFAULT '' CONSTRAINT knowledge_document_versions_document_text_check
                                 CHECK (octet_length(document_text) <= 262144),
    restored_from_version_id uuid,
    created_by               uuid        NOT NULL,
    created_at               timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, item_id, id),
    CONSTRAINT knowledge_document_versions_number_key UNIQUE (tenant_id, item_id, number),
    CONSTRAINT knowledge_document_versions_restored_from_check CHECK (restored_from_version_id IS NULL OR restored_from_version_id <> id),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, item_id, restored_from_version_id) REFERENCES knowledge_document_versions (tenant_id, item_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

ALTER TABLE knowledge_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_document_versions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT ON knowledge_document_versions TO palemo_app;

ALTER TABLE knowledge_documents
    ADD COLUMN current_version_id uuid,
    ADD CONSTRAINT knowledge_documents_current_version_fkey
        FOREIGN KEY (tenant_id, item_id, current_version_id)
        REFERENCES knowledge_document_versions (tenant_id, item_id, id),
    ALTER COLUMN content DROP NOT NULL,
    ALTER COLUMN media_type DROP NOT NULL,
    ALTER COLUMN size_bytes DROP NOT NULL,
    ALTER COLUMN sha256 DROP NOT NULL,
    ALTER COLUMN extraction_status DROP NOT NULL,
    DROP CONSTRAINT knowledge_documents_size_check,
    ADD CONSTRAINT knowledge_documents_size_check
        CHECK (size_bytes <= 52428800 AND (content IS NULL OR size_bytes = octet_length(content))),
    ADD CONSTRAINT knowledge_documents_source_check CHECK (
        current_version_id IS NOT NULL
        OR (content IS NOT NULL AND media_type IS NOT NULL AND size_bytes IS NOT NULL
            AND sha256 IS NOT NULL AND extraction_status IS NOT NULL));

CREATE FUNCTION knowledge_documents_legacy_write() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.sha256 IS DISTINCT FROM OLD.sha256
       AND NEW.current_version_id IS NOT DISTINCT FROM OLD.current_version_id THEN
        NEW.current_version_id := NULL;
    END IF;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION knowledge_documents_legacy_write() FROM PUBLIC;

CREATE TRIGGER knowledge_documents_legacy_write BEFORE UPDATE ON knowledge_documents
    FOR EACH ROW EXECUTE FUNCTION knowledge_documents_legacy_write();
