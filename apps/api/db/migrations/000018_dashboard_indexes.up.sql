CREATE INDEX tasks_division_completed_idx ON tasks (tenant_id, division_id, completed_at)
    INCLUDE (assignee_id)
    WHERE completed_at IS NOT NULL AND deleted_at IS NULL;

CREATE INDEX projects_completed_idx ON projects (tenant_id, completed_at)
    INCLUDE (division_id, type, start_date, finish_date)
    WHERE status = 'completed' AND deleted_at IS NULL;
