SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items
    ADD COLUMN version_offset smallint NOT NULL DEFAULT 0
        CONSTRAINT knowledge_items_version_offset_check CHECK (version_offset IN (0, 1));
