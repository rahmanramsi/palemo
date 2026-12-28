SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items
    ADD COLUMN status text NOT NULL DEFAULT 'published'
        CONSTRAINT knowledge_items_status_check CHECK (status IN ('draft', 'published')),
    ADD COLUMN published_at timestamptz DEFAULT now();

ALTER TABLE knowledge_items DISABLE TRIGGER knowledge_items_set_updated_at;
UPDATE knowledge_items SET published_at = created_at;
ALTER TABLE knowledge_items ENABLE TRIGGER knowledge_items_set_updated_at;

ALTER TABLE knowledge_items
    ADD CONSTRAINT knowledge_items_published_at_check CHECK (status = 'draft' OR published_at IS NOT NULL);

CREATE INDEX knowledge_items_drafts_idx ON knowledge_items (tenant_id, author_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL AND status = 'draft';

ALTER TABLE knowledge_document_versions
    ADD COLUMN name text CONSTRAINT knowledge_document_versions_name_check
        CHECK (name IS NULL OR (char_length(btrim(name)) BETWEEN 1 AND 100 AND name = btrim(name)));

CREATE TABLE knowledge_document_working (
    tenant_id         uuid        NOT NULL REFERENCES tenants (id),
    item_id           uuid        NOT NULL,
    id                uuid        NOT NULL,
    object_key        text        NOT NULL CONSTRAINT knowledge_document_working_object_key_check
                          CHECK (object_key = 'tenants/' || tenant_id || '/knowledge/' || item_id || '/working/' || id),
    media_type        text        NOT NULL CONSTRAINT knowledge_document_working_media_type_check CHECK (media_type IN (
                          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                          'application/vnd.ms-word.document.macroEnabled.12')),
    size_bytes        bigint      NOT NULL CONSTRAINT knowledge_document_working_size_check
                          CHECK (size_bytes BETWEEN 1 AND 52428800),
    sha256            bytea       NOT NULL CONSTRAINT knowledge_document_working_sha256_check CHECK (octet_length(sha256) = 32),
    extraction_status text        NOT NULL CONSTRAINT knowledge_document_working_extraction_status_check
                          CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    reading           jsonb       CONSTRAINT knowledge_document_working_reading_check
                          CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304)),
    document_text     text        NOT NULL DEFAULT '' CONSTRAINT knowledge_document_working_document_text_check
                          CHECK (octet_length(document_text) <= 262144),
    started_at        timestamptz NOT NULL DEFAULT now(),
    updated_by        uuid        NOT NULL,
    updated_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, item_id),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, updated_by) REFERENCES users (tenant_id, id)
);

ALTER TABLE knowledge_document_working ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_document_working
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON knowledge_document_working TO palemo_app;

CREATE TABLE knowledge_recent_opens (
    tenant_id uuid        NOT NULL REFERENCES tenants (id),
    user_id   uuid        NOT NULL,
    item_id   uuid        NOT NULL,
    opened_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, user_id, item_id),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX knowledge_recent_opens_user_idx ON knowledge_recent_opens (tenant_id, user_id, opened_at DESC, item_id);

ALTER TABLE knowledge_recent_opens ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_recent_opens FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_recent_opens
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON knowledge_recent_opens TO palemo_app;
