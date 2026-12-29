SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items DROP COLUMN IF EXISTS version_offset;
