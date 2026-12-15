CREATE INDEX projects_type_idx ON projects (tenant_id, type, division_id)
    WHERE deleted_at IS NULL AND type IS NOT NULL;
