SET LOCAL lock_timeout = '5s';

DROP TABLE knowledge_recent_opens;
DROP TABLE knowledge_document_working;

ALTER TABLE knowledge_document_versions DROP COLUMN name;

DROP INDEX knowledge_items_drafts_idx;

ALTER TABLE knowledge_items
    DROP CONSTRAINT knowledge_items_published_at_check,
    DROP COLUMN published_at,
    DROP COLUMN status;
