CREATE INDEX tasks_division_created_idx ON tasks (tenant_id, division_id, created_at DESC, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX tasks_division_title_idx ON tasks (tenant_id, division_id, lower(title), id) WHERE deleted_at IS NULL;
