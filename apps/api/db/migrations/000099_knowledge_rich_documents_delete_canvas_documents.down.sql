SET LOCAL lock_timeout = '5s';

LOCK TABLE knowledge_items, knowledge_documents, knowledge_document_versions, knowledge_document_working,
    knowledge_document_comments, knowledge_document_media IN ACCESS EXCLUSIVE MODE;

ALTER TABLE knowledge_document_versions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_comments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_media NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
    versions bigint;
    working  bigint;
    comments bigint;
    media    bigint;
BEGIN
    SELECT count(*) INTO versions FROM knowledge_document_versions;
    SELECT count(*) INTO working FROM knowledge_document_working;
    SELECT count(*) INTO comments FROM knowledge_document_comments;
    SELECT count(*) INTO media FROM knowledge_document_media;
    IF versions + working + comments + media > 0 THEN
        RAISE EXCEPTION 'knowledge rich content still exists: % version(s), % working copies, % comment(s), % picture(s); the old schema cannot hold it, remove it before rolling back',
            versions, working, comments, media
            USING ERRCODE = 'check_violation';
    END IF;
    RAISE WARNING 'the canvas content deleted by 000099 does not come back; restore a backup made before it';
END;
$$;

ALTER TABLE knowledge_document_versions
    ADD COLUMN extraction_status text NOT NULL CONSTRAINT knowledge_document_versions_extraction_status_check
        CHECK (extraction_status IN ('ok', 'partial')),
    ADD COLUMN reading jsonb NOT NULL CONSTRAINT knowledge_document_versions_reading_check
        CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304));
ALTER TABLE knowledge_document_working
    ADD COLUMN extraction_status text NOT NULL CONSTRAINT knowledge_document_working_extraction_status_check
        CHECK (extraction_status IN ('ok', 'partial')),
    ADD COLUMN reading jsonb NOT NULL CONSTRAINT knowledge_document_working_reading_check
        CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304));

ALTER TABLE knowledge_document_media FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_comments FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;
