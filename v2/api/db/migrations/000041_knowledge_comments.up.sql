SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items
    ADD COLUMN open_comment_count integer NOT NULL DEFAULT 0
        CONSTRAINT knowledge_items_open_comment_count_check CHECK (open_comment_count BETWEEN 0 AND 500);

ALTER TABLE knowledge_document_versions
    ADD COLUMN comments jsonb CONSTRAINT knowledge_document_versions_comments_check
        CHECK (comments IS NULL OR (jsonb_typeof(comments) = 'array' AND pg_column_size(comments) <= 2097152)),
    ADD COLUMN open_comment_count integer NOT NULL DEFAULT 0
        CONSTRAINT knowledge_document_versions_open_comment_count_check CHECK (open_comment_count BETWEEN 0 AND 500);

ALTER TABLE knowledge_document_working
    ADD COLUMN comments jsonb CONSTRAINT knowledge_document_working_comments_check
        CHECK (comments IS NULL OR (jsonb_typeof(comments) = 'array' AND pg_column_size(comments) <= 2097152)),
    ADD COLUMN open_comment_count integer NOT NULL DEFAULT 0
        CONSTRAINT knowledge_document_working_open_comment_count_check CHECK (open_comment_count BETWEEN 0 AND 500);

CREATE INDEX knowledge_items_open_comments_idx ON knowledge_items (tenant_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL AND open_comment_count > 0;
