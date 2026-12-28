SET LOCAL lock_timeout = '5s';

CREATE INDEX tasks_assignee_closed_idx ON tasks (tenant_id, assignee_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL AND status IN ('done', 'rejected');
