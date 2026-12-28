SET LOCAL lock_timeout = '5s';

CREATE INDEX task_followers_user_idx ON task_followers (tenant_id, user_id);

DROP INDEX tasks_division_status_rank_idx;
DROP INDEX tasks_division_priority_idx;
DROP INDEX tasks_division_updated_idx;

DROP FUNCTION task_status_rank(text);
