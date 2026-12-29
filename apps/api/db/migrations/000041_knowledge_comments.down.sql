SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS knowledge_items_open_comments_idx;
ALTER TABLE knowledge_document_working DROP COLUMN IF EXISTS open_comment_count, DROP COLUMN IF EXISTS comments;
ALTER TABLE knowledge_document_versions DROP COLUMN IF EXISTS open_comment_count, DROP COLUMN IF EXISTS comments;
ALTER TABLE knowledge_items DROP COLUMN IF EXISTS open_comment_count;
