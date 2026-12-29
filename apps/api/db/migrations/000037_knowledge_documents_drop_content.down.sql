SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_documents
    ALTER COLUMN current_version_id DROP NOT NULL,
    ADD COLUMN media_type text CONSTRAINT knowledge_documents_media_type_check CHECK (media_type IN (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-word.document.macroEnabled.12')),
    ADD COLUMN content bytea,
    ADD COLUMN size_bytes bigint,
    ADD COLUMN sha256 bytea CONSTRAINT knowledge_documents_sha256_check CHECK (octet_length(sha256) = 32),
    ADD COLUMN extraction_status text CONSTRAINT knowledge_documents_extraction_status_check
        CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    ADD COLUMN reading jsonb CONSTRAINT knowledge_documents_reading_check
        CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304)),
    ADD CONSTRAINT knowledge_documents_size_check
        CHECK (size_bytes <= 52428800 AND (content IS NULL OR size_bytes = octet_length(content))),
    ADD CONSTRAINT knowledge_documents_source_check CHECK (
        current_version_id IS NOT NULL
        OR (content IS NOT NULL AND media_type IS NOT NULL AND size_bytes IS NOT NULL
            AND sha256 IS NOT NULL AND extraction_status IS NOT NULL));

ALTER TABLE knowledge_documents ALTER COLUMN content SET STORAGE EXTERNAL;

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
