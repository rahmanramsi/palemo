SET LOCAL lock_timeout = '5s';

CREATE TABLE project_templates (
    id             uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id      uuid        NOT NULL REFERENCES tenants (id),
    name           text        NOT NULL CHECK (char_length(btrim(name)) >= 1 AND char_length(btrim(name)) <= 200 AND name = btrim(name)),
    description    text        CHECK (char_length(description) <= 10000),
    structure_json jsonb       NOT NULL CHECK (jsonb_typeof(structure_json) = 'object' AND pg_column_size(structure_json) <= 262144),
    created_by     uuid        NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX project_templates_tenant_name_uidx ON project_templates (tenant_id, lower(name)) WHERE deleted_at IS NULL;
CREATE INDEX project_templates_name_idx ON project_templates (tenant_id, name, id) WHERE deleted_at IS NULL;
CREATE INDEX project_templates_created_idx ON project_templates (tenant_id, created_at, id) WHERE deleted_at IS NULL;

ALTER TABLE projects ADD COLUMN template_id uuid;

ALTER TABLE projects NO FORCE ROW LEVEL SECURITY;
ALTER TABLE projects DISABLE TRIGGER projects_set_updated_at;

INSERT INTO project_templates (tenant_id, name, structure_json, created_by, deleted_at)
SELECT DISTINCT ON (p.tenant_id) p.tenant_id, 'Removed template', '{"tasks": [], "duration_days": 0}'::jsonb, p.created_by, now()
FROM projects p
WHERE p.source = 'template'
ORDER BY p.tenant_id, p.created_at, p.id;

UPDATE projects p
SET template_id = t.id
FROM project_templates t
WHERE t.tenant_id = p.tenant_id AND p.source = 'template';

ALTER TABLE projects ENABLE TRIGGER projects_set_updated_at;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;

ALTER TABLE projects ADD CONSTRAINT projects_check1 CHECK (source <> 'template' OR template_id IS NOT NULL);
ALTER TABLE projects ADD FOREIGN KEY (tenant_id, template_id) REFERENCES project_templates (tenant_id, id);
CREATE INDEX projects_template_idx ON projects (tenant_id, template_id) WHERE template_id IS NOT NULL;

CREATE TRIGGER project_templates_set_updated_at BEFORE UPDATE ON project_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE project_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON project_templates
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON project_templates TO palemo_app;
