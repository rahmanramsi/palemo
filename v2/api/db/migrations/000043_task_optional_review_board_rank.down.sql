SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION reviews_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'review % is already decided and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
        NEW.submitted_at, NEW.created_at, NEW.submit_notes, NEW.division_id)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.created_at, OLD.submit_notes, OLD.division_id) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.reviewer_pool IS DISTINCT FROM OLD.reviewer_pool AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'review % reviewer pool changes only while pending', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

DROP INDEX IF EXISTS tasks_board_division_idx;
DROP INDEX IF EXISTS tasks_board_project_idx;
DROP INDEX IF EXISTS tasks_board_status_idx;
DROP INDEX IF EXISTS tasks_board_rank_idx;

DROP TRIGGER IF EXISTS tasks_set_board_rank ON tasks;
DROP FUNCTION IF EXISTS tasks_default_board_rank();

ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_board_rank_check;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_review_required_by_check;
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_review_required_by_fkey;
ALTER TABLE tasks
    DROP COLUMN IF EXISTS board_rank,
    DROP COLUMN IF EXISTS review_required_by,
    DROP COLUMN IF EXISTS review_required;

ALTER TABLE objectives DROP COLUMN IF EXISTS review_required;
ALTER TABLE projects DROP COLUMN IF EXISTS review_required;
