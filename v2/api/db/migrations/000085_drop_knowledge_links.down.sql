SET LOCAL lock_timeout = '5s';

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
