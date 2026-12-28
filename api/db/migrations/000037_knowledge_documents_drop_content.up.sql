SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_documents NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
    unmigrated bigint;
BEGIN
    SELECT count(*) INTO unmigrated
    FROM knowledge_documents kd
    WHERE kd.current_version_id IS NULL
       OR (kd.content IS NOT NULL AND NOT EXISTS (
               SELECT 1 FROM knowledge_document_versions v
               WHERE v.tenant_id = kd.tenant_id AND v.item_id = kd.item_id AND v.sha256 = kd.sha256));
    IF unmigrated > 0 THEN
        RAISE EXCEPTION '% knowledge document(s) are not yet in object storage with a verified version; run "palemo-api knowledge migrate-documents" first', unmigrated
            USING ERRCODE = 'check_violation';
    END IF;
END;
$$;

ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents FORCE ROW LEVEL SECURITY;

DROP TRIGGER knowledge_documents_legacy_write ON knowledge_documents;
DROP FUNCTION knowledge_documents_legacy_write();

ALTER TABLE knowledge_documents
    DROP CONSTRAINT knowledge_documents_source_check,
    DROP COLUMN content,
    DROP COLUMN media_type,
    DROP COLUMN size_bytes,
    DROP COLUMN sha256,
    DROP COLUMN extraction_status,
    DROP COLUMN reading,
    ALTER COLUMN current_version_id SET NOT NULL;
