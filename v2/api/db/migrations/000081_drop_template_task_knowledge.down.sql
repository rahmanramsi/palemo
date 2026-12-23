SET LOCAL lock_timeout = '5s';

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
