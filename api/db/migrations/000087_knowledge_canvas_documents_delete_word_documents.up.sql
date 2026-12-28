SET LOCAL lock_timeout = '5s';

LOCK TABLE knowledge_items, knowledge_documents, knowledge_document_versions, knowledge_document_working IN ACCESS EXCLUSIVE MODE;

ALTER TABLE knowledge_items NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working NO FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
    emptied  bigint;
    markdown bigint;
    versions bigint;
    working  bigint;
BEGIN
    SELECT count(*) FILTER (WHERE content_format <> 'markdown' OR body_markdown <> ''), count(*) FILTER (WHERE body_markdown <> '')
      INTO emptied, markdown FROM knowledge_items;
    SELECT count(*) INTO versions FROM knowledge_document_versions;
    SELECT count(*) INTO working FROM knowledge_document_working;
    IF emptied + versions + working > 0 THEN
        RAISE WARNING 'deleting all Word and Markdown content of Knowledge: % version(s), % working copies, % Markdown text(s); % item(s) stay as empty documents with their title, division, shares and evidence links',
            versions, working, markdown, emptied;
    END IF;
END;
$$;

TRUNCATE knowledge_documents, knowledge_document_versions, knowledge_document_working;

DROP INDEX knowledge_items_search_idx;
ALTER TABLE knowledge_items DISABLE TRIGGER knowledge_items_set_updated_at;
UPDATE knowledge_items
SET body_markdown = '', document_text = '', open_comment_count = 0, version = version + 1
WHERE content_format <> 'markdown' OR body_markdown <> '';
ALTER TABLE knowledge_items ENABLE TRIGGER knowledge_items_set_updated_at;

ALTER TABLE knowledge_items ALTER COLUMN search_vector SET EXPRESSION AS (
    setweight(to_tsvector('simple'::regconfig, title), 'A') ||
    setweight(to_tsvector('simple'::regconfig, document_text), 'B'));
ALTER TABLE knowledge_items
    DROP COLUMN body_markdown,
    DROP COLUMN content_format;
CREATE INDEX knowledge_items_search_idx ON knowledge_items USING gin (search_vector)
    WHERE deleted_at IS NULL;

ALTER TABLE knowledge_document_versions
    DROP COLUMN media_type,
    DROP COLUMN comments,
    DROP COLUMN open_comment_count,
    DROP CONSTRAINT knowledge_document_versions_size_check,
    ADD CONSTRAINT knowledge_document_versions_size_check CHECK (size_bytes BETWEEN 1 AND 33554432),
    DROP CONSTRAINT knowledge_document_versions_extraction_status_check,
    ADD CONSTRAINT knowledge_document_versions_extraction_status_check CHECK (extraction_status IN ('ok', 'partial')),
    ALTER COLUMN reading SET NOT NULL,
    ADD COLUMN comment_group_ids text[] NOT NULL CONSTRAINT knowledge_document_versions_comment_group_ids_check
        CHECK (cardinality(comment_group_ids) <= 2000 AND pg_column_size(comment_group_ids) <= 262144),
    ADD COLUMN original_version_id uuid,
    ADD COLUMN original_media_type text CONSTRAINT knowledge_document_versions_original_media_type_check CHECK (original_media_type IN (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-word.document.macroEnabled.12')),
    ADD COLUMN original_size_bytes bigint CONSTRAINT knowledge_document_versions_original_size_check
        CHECK (original_size_bytes BETWEEN 1 AND 52428800),
    ADD COLUMN original_sha256 bytea CONSTRAINT knowledge_document_versions_original_sha256_check
        CHECK (octet_length(original_sha256) = 32),
    ADD COLUMN conversion_losses jsonb CONSTRAINT knowledge_document_versions_conversion_losses_check
        CHECK (jsonb_typeof(conversion_losses) = 'array' AND pg_column_size(conversion_losses) <= 8192),
    ADD CONSTRAINT knowledge_document_versions_original_check CHECK (
        num_nonnulls(original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses) IN (0, 5)),
    ADD CONSTRAINT knowledge_document_versions_original_version_fkey
        FOREIGN KEY (tenant_id, item_id, original_version_id)
        REFERENCES knowledge_document_versions (tenant_id, item_id, id);

ALTER TABLE knowledge_document_working
    DROP COLUMN media_type,
    DROP COLUMN comments,
    DROP COLUMN open_comment_count,
    DROP CONSTRAINT knowledge_document_working_size_check,
    ADD CONSTRAINT knowledge_document_working_size_check CHECK (size_bytes BETWEEN 1 AND 33554432),
    DROP CONSTRAINT knowledge_document_working_extraction_status_check,
    ADD CONSTRAINT knowledge_document_working_extraction_status_check CHECK (extraction_status IN ('ok', 'partial')),
    ALTER COLUMN reading SET NOT NULL,
    ADD COLUMN comment_group_ids text[] NOT NULL CONSTRAINT knowledge_document_working_comment_group_ids_check
        CHECK (cardinality(comment_group_ids) <= 2000 AND pg_column_size(comment_group_ids) <= 262144);

ALTER TABLE knowledge_document_working FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items FORCE ROW LEVEL SECURITY;

CREATE TABLE knowledge_document_media (
    id         uuid        NOT NULL PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    item_id    uuid        NOT NULL,
    name       text        NOT NULL,
    object_key text        NOT NULL CONSTRAINT knowledge_document_media_object_key_check
                   CHECK (object_key = 'tenants/' || tenant_id || '/knowledge/' || item_id || '/media/' || id),
    media_type text        NOT NULL CONSTRAINT knowledge_document_media_media_type_check
                   CHECK (media_type IN ('image/png', 'image/jpeg', 'image/gif', 'image/webp')),
    size_bytes bigint      NOT NULL CONSTRAINT knowledge_document_media_size_check CHECK (size_bytes BETWEEN 1 AND 20971520),
    sha256     bytea       NOT NULL CONSTRAINT knowledge_document_media_sha256_check CHECK (octet_length(sha256) = 32),
    created_by uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CONSTRAINT knowledge_document_media_name_key UNIQUE (tenant_id, item_id, name),
    CONSTRAINT knowledge_document_media_name_check CHECK (
        name = encode(substring(sha256 FROM 1 FOR 16), 'hex') || CASE media_type
            WHEN 'image/png' THEN '.png' WHEN 'image/jpeg' THEN '.jpg'
            WHEN 'image/gif' THEN '.gif' WHEN 'image/webp' THEN '.webp' END),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

ALTER TABLE knowledge_document_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_media FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_document_media
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT ON knowledge_document_media TO palemo_app;

CREATE TABLE knowledge_document_comments (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    item_id     uuid        NOT NULL,
    parent_id   uuid,
    group_id    text        CONSTRAINT knowledge_document_comments_group_id_check CHECK (group_id ~ '^[A-Za-z0-9_-]{1,64}$'),
    anchor_text text        CONSTRAINT knowledge_document_comments_anchor_text_check CHECK (char_length(anchor_text) BETWEEN 1 AND 160),
    author_id   uuid,
    author_name text        CONSTRAINT knowledge_document_comments_author_name_check CHECK (char_length(author_name) <= 100),
    body        text        NOT NULL CONSTRAINT knowledge_document_comments_body_check CHECK (char_length(body) <= 500),
    created_at  timestamptz NOT NULL DEFAULT now(),
    edited_at   timestamptz,
    resolved_at timestamptz,
    resolved_by uuid,
    version     integer     NOT NULL DEFAULT 1 CONSTRAINT knowledge_document_comments_version_check CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, item_id, id),
    CONSTRAINT knowledge_document_comments_author_check CHECK (num_nonnulls(author_id, author_name) = 1),
    CONSTRAINT knowledge_document_comments_written_check CHECK (author_id IS NULL OR char_length(btrim(body)) >= 1),
    CONSTRAINT knowledge_document_comments_thread_check CHECK (
        CASE WHEN parent_id IS NULL THEN group_id IS NOT NULL
             ELSE parent_id <> id AND num_nonnulls(group_id, anchor_text, resolved_at) = 0 END),
    CONSTRAINT knowledge_document_comments_resolved_check CHECK (resolved_by IS NULL OR resolved_at IS NOT NULL),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, item_id, parent_id) REFERENCES knowledge_document_comments (tenant_id, item_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, resolved_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX knowledge_document_comments_list_idx ON knowledge_document_comments (tenant_id, item_id, created_at, id);
CREATE UNIQUE INDEX knowledge_document_comments_group_uidx ON knowledge_document_comments (tenant_id, item_id, group_id)
    WHERE group_id IS NOT NULL;
CREATE INDEX knowledge_document_comments_parent_idx ON knowledge_document_comments (tenant_id, item_id, parent_id)
    WHERE parent_id IS NOT NULL;

ALTER TABLE knowledge_document_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_comments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_document_comments
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON knowledge_document_comments TO palemo_app;
GRANT UPDATE (body, edited_at, resolved_at, resolved_by, version) ON knowledge_document_comments TO palemo_app;
