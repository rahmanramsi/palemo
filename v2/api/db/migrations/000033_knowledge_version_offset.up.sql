-- 000033 knowledge "version 1" after create + first document upload (api-gaps-3 item 7).
--
-- knowledge_items.version stays the ETag / If-Match token and keeps increasing on every change
-- (also on the first document PUT), so optimistic concurrency is unchanged. version_offset is a
-- display-only correction: KnowledgeDetail.display_version = version - version_offset. It is set
-- to 1 (under the row lock, in the PUT transaction) only when the first document is stored while
-- the item is still at version 1 without a document; otherwise it stays 0. Existing items keep 0,
-- so the version they show does not change. Constant default: catalog-only, no table rewrite.
SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items
    ADD COLUMN version_offset smallint NOT NULL DEFAULT 0
        CONSTRAINT knowledge_items_version_offset_check CHECK (version_offset IN (0, 1));
