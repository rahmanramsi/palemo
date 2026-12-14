-- 000013 W3 list sort keys (GET /divisions, /teams, /project-templates, /projects ?sort=).
-- Each sort is a keyset on (key, id) per tenant over non-deleted rows, the same shape as
-- the existing name/finish_date indexes (000006/000008), so every sort is an index-ordered
-- scan with a LIMIT. q (substring on name) is a filter on that scan.
CREATE INDEX divisions_tenant_created_id_idx ON divisions (tenant_id, created_at, id) WHERE deleted_at IS NULL;
CREATE INDEX teams_tenant_created_id_idx ON teams (tenant_id, created_at, id) WHERE deleted_at IS NULL;
CREATE INDEX project_templates_created_idx ON project_templates (tenant_id, created_at, id) WHERE deleted_at IS NULL;
CREATE INDEX projects_start_idx ON projects (tenant_id, start_date, id) WHERE deleted_at IS NULL;
CREATE INDEX projects_name_idx ON projects (tenant_id, name, id) WHERE deleted_at IS NULL;
CREATE INDEX projects_created_idx ON projects (tenant_id, created_at, id) WHERE deleted_at IS NULL;
