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
        RAISE EXCEPTION 'knowledge canvas content still exists: % version(s), % working copies, % comment(s), % picture(s); the old schema cannot hold it, remove it before rolling back',
            versions, working, comments, media
            USING ERRCODE = 'check_violation';
    END IF;
    RAISE WARNING 'the Word and Markdown content deleted by 000087 does not come back; restore a backup made before it';
END;
$$;

ALTER TABLE knowledge_document_working FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;

DROP TABLE knowledge_document_comments;
DROP TABLE knowledge_document_media;

ALTER TABLE knowledge_document_working
    DROP COLUMN comment_group_ids,
    DROP CONSTRAINT knowledge_document_working_size_check,
    ADD CONSTRAINT knowledge_document_working_size_check CHECK (size_bytes BETWEEN 1 AND 52428800),
    DROP CONSTRAINT knowledge_document_working_extraction_status_check,
    ADD CONSTRAINT knowledge_document_working_extraction_status_check CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    ALTER COLUMN reading DROP NOT NULL,
    ADD COLUMN media_type text NOT NULL CONSTRAINT knowledge_document_working_media_type_check CHECK (media_type IN (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-word.document.macroEnabled.12')),
    ADD COLUMN comments jsonb CONSTRAINT knowledge_document_working_comments_check
        CHECK (comments IS NULL OR (jsonb_typeof(comments) = 'array' AND pg_column_size(comments) <= 2097152)),
    ADD COLUMN open_comment_count integer NOT NULL DEFAULT 0
        CONSTRAINT knowledge_document_working_open_comment_count_check CHECK (open_comment_count BETWEEN 0 AND 500);

ALTER TABLE knowledge_document_versions
    DROP CONSTRAINT knowledge_document_versions_original_version_fkey,
    DROP CONSTRAINT knowledge_document_versions_original_check,
    DROP COLUMN conversion_losses,
    DROP COLUMN original_sha256,
    DROP COLUMN original_size_bytes,
    DROP COLUMN original_media_type,
    DROP COLUMN original_version_id,
    DROP COLUMN comment_group_ids,
    DROP CONSTRAINT knowledge_document_versions_size_check,
    ADD CONSTRAINT knowledge_document_versions_size_check CHECK (size_bytes BETWEEN 1 AND 52428800),
    DROP CONSTRAINT knowledge_document_versions_extraction_status_check,
    ADD CONSTRAINT knowledge_document_versions_extraction_status_check CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    ALTER COLUMN reading DROP NOT NULL,
    ADD COLUMN media_type text NOT NULL CONSTRAINT knowledge_document_versions_media_type_check CHECK (media_type IN (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-word.document.macroEnabled.12')),
    ADD COLUMN comments jsonb CONSTRAINT knowledge_document_versions_comments_check
        CHECK (comments IS NULL OR (jsonb_typeof(comments) = 'array' AND pg_column_size(comments) <= 2097152)),
    ADD COLUMN open_comment_count integer NOT NULL DEFAULT 0
        CONSTRAINT knowledge_document_versions_open_comment_count_check CHECK (open_comment_count BETWEEN 0 AND 500);

ALTER TABLE knowledge_items
    ADD COLUMN body_markdown text NOT NULL DEFAULT ''
        CONSTRAINT knowledge_items_body_markdown_check CHECK (octet_length(body_markdown) <= 65536),
    ADD COLUMN content_format text NOT NULL DEFAULT 'markdown'
        CONSTRAINT knowledge_items_content_format_check CHECK (content_format IN ('markdown', 'docx'));
ALTER TABLE knowledge_items ALTER COLUMN search_vector SET EXPRESSION AS (
    setweight(to_tsvector('simple'::regconfig, title), 'A') ||
    setweight(to_tsvector('simple'::regconfig, body_markdown), 'B') ||
    setweight(to_tsvector('simple'::regconfig, document_text), 'B'));
