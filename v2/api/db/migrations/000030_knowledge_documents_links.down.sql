-- 000030 down: drop the link and document tables, restore the original search_vector and
-- drop the new knowledge_items columns. Destroys uploaded documents and links.
SET LOCAL lock_timeout = '5s';

DROP TABLE template_task_knowledge_links;
DROP TABLE knowledge_links;
DROP TABLE knowledge_documents;

ALTER TABLE knowledge_items ALTER COLUMN search_vector SET EXPRESSION AS (
    setweight(to_tsvector('simple'::regconfig, title), 'A') ||
    setweight(to_tsvector('simple'::regconfig, body_markdown), 'B'));

ALTER TABLE knowledge_items
    DROP COLUMN document_text,
    DROP COLUMN content_format;
