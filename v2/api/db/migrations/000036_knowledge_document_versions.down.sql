SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_documents NO FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM knowledge_documents WHERE content IS NULL) THEN
        RAISE EXCEPTION 'knowledge_documents has documents stored only in object storage; they cannot be represented without knowledge_document_versions'
            USING ERRCODE = 'check_violation';
    END IF;
END;
$$;

ALTER TABLE knowledge_documents FORCE ROW LEVEL SECURITY;

DROP TRIGGER knowledge_documents_legacy_write ON knowledge_documents;
DROP FUNCTION knowledge_documents_legacy_write();

ALTER TABLE knowledge_documents
    DROP CONSTRAINT knowledge_documents_source_check,
    DROP CONSTRAINT knowledge_documents_size_check,
    ADD CONSTRAINT knowledge_documents_size_check CHECK (size_bytes = octet_length(content) AND size_bytes <= 52428800),
    ALTER COLUMN content SET NOT NULL,
    ALTER COLUMN media_type SET NOT NULL,
    ALTER COLUMN size_bytes SET NOT NULL,
    ALTER COLUMN sha256 SET NOT NULL,
    ALTER COLUMN extraction_status SET NOT NULL,
    DROP CONSTRAINT knowledge_documents_current_version_fkey,
    DROP COLUMN current_version_id;

DROP TABLE knowledge_document_versions;
