SET LOCAL lock_timeout = '5s';

ALTER TABLE project_templates ADD COLUMN project_type text CHECK (char_length(btrim(project_type)) BETWEEN 1 AND 100);
ALTER TABLE projects ADD COLUMN type text CHECK (char_length(btrim(type)) BETWEEN 1 AND 100);

CREATE INDEX projects_completed_idx ON projects (tenant_id, completed_at)
    INCLUDE (division_id, type, start_date, finish_date)
    WHERE status = 'completed' AND deleted_at IS NULL;
CREATE INDEX projects_type_idx ON projects (tenant_id, type, division_id)
    WHERE deleted_at IS NULL AND type IS NOT NULL;
