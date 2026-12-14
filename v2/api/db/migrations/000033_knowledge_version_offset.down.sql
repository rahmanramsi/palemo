-- Reverse of 000033: display_version falls back to version (items that got the offset show one
-- higher again). No data other than the offset is lost.
SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items DROP COLUMN IF EXISTS version_offset;
