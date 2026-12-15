SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_items
    ADD COLUMN content_format text NOT NULL DEFAULT 'markdown'
        CONSTRAINT knowledge_items_content_format_check CHECK (content_format IN ('markdown', 'docx')),
    ADD COLUMN document_text text NOT NULL DEFAULT ''
        CONSTRAINT knowledge_items_document_text_check CHECK (octet_length(document_text) <= 262144);

ALTER TABLE knowledge_items ALTER COLUMN search_vector SET EXPRESSION AS (
    setweight(to_tsvector('simple'::regconfig, title), 'A') ||
    setweight(to_tsvector('simple'::regconfig, body_markdown), 'B') ||
    setweight(to_tsvector('simple'::regconfig, document_text), 'B'));

CREATE TABLE knowledge_documents (
    tenant_id         uuid        NOT NULL REFERENCES tenants (id),
    item_id           uuid        NOT NULL,
    media_type        text        NOT NULL CONSTRAINT knowledge_documents_media_type_check CHECK (media_type IN (
                          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                          'application/vnd.ms-word.document.macroEnabled.12')),
    content           bytea       NOT NULL,
    size_bytes        bigint      NOT NULL,
    sha256            bytea       NOT NULL CONSTRAINT knowledge_documents_sha256_check CHECK (octet_length(sha256) = 32),
    extraction_status text        NOT NULL CONSTRAINT knowledge_documents_extraction_status_check
                          CHECK (extraction_status IN ('ok', 'partial', 'failed')),
    reading           jsonb       CONSTRAINT knowledge_documents_reading_check
                          CHECK (reading IS NULL OR (jsonb_typeof(reading) = 'object' AND pg_column_size(reading) <= 4194304)),
    updated_by        uuid        NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    updated_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, item_id),
    CONSTRAINT knowledge_documents_size_check CHECK (size_bytes = octet_length(content) AND size_bytes <= 52428800),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, updated_by) REFERENCES users (tenant_id, id)
);

ALTER TABLE knowledge_documents ALTER COLUMN content SET STORAGE EXTERNAL;

CREATE TRIGGER knowledge_documents_set_updated_at BEFORE UPDATE ON knowledge_documents
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_documents
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON knowledge_documents TO palemo_app;

CREATE TABLE knowledge_links (
    id           uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    knowledge_id uuid        NOT NULL,
    objective_id uuid,
    kpi_id       uuid,
    project_id   uuid,
    task_id      uuid,
    created_by   uuid        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CONSTRAINT knowledge_links_one_target_check CHECK (num_nonnulls(objective_id, kpi_id, project_id, task_id) = 1),
    FOREIGN KEY (tenant_id, knowledge_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, objective_id) REFERENCES objectives (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, kpi_id)       REFERENCES kpis (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, project_id)   REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, task_id)      REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by)   REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX knowledge_links_objective_uidx ON knowledge_links (tenant_id, objective_id, knowledge_id)
    WHERE objective_id IS NOT NULL;
CREATE UNIQUE INDEX knowledge_links_kpi_uidx ON knowledge_links (tenant_id, kpi_id, knowledge_id)
    WHERE kpi_id IS NOT NULL;
CREATE UNIQUE INDEX knowledge_links_project_uidx ON knowledge_links (tenant_id, project_id, knowledge_id)
    WHERE project_id IS NOT NULL;
CREATE UNIQUE INDEX knowledge_links_task_uidx ON knowledge_links (tenant_id, task_id, knowledge_id)
    WHERE task_id IS NOT NULL;
CREATE INDEX knowledge_links_knowledge_idx ON knowledge_links (tenant_id, knowledge_id, created_at DESC, id DESC);

ALTER TABLE knowledge_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_links
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON knowledge_links TO palemo_app;

CREATE TABLE template_task_knowledge_links (
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    template_id  uuid        NOT NULL,
    task_index   smallint    NOT NULL CONSTRAINT template_task_knowledge_links_task_index_check
                     CHECK (task_index BETWEEN 0 AND 999),
    knowledge_id uuid        NOT NULL,
    created_by   uuid        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, template_id, task_index, knowledge_id),
    FOREIGN KEY (tenant_id, template_id)  REFERENCES project_templates (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, knowledge_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by)   REFERENCES users (tenant_id, id)
);

CREATE INDEX template_task_knowledge_links_knowledge_idx ON template_task_knowledge_links (tenant_id, knowledge_id);

ALTER TABLE template_task_knowledge_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE template_task_knowledge_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON template_task_knowledge_links
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON template_task_knowledge_links TO palemo_app;
