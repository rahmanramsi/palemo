SET LOCAL lock_timeout = '5s';

CREATE INDEX task_followers_user_task_idx ON task_followers (tenant_id, user_id, task_id);
