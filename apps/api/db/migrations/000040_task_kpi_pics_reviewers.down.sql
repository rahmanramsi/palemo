SET LOCAL lock_timeout = '5s';

DROP INDEX reviews_pending_task_pool_idx;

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
        NEW.submitted_at, NEW.reviewer_pool, NEW.created_at, NEW.submit_notes, NEW.division_id)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.reviewer_pool, OLD.created_at, OLD.submit_notes, OLD.division_id) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

ALTER TABLE reviews DISABLE TRIGGER USER;
UPDATE reviews SET reviewer_pool = 'assigned_reviewers' WHERE reviewer_pool = 'task_reviewers';
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'division_supervisors', 'managers', 'admins'));

DROP TRIGGER kpis_sync_primary_pic ON kpis;
DROP FUNCTION kpi_pics_sync_primary();
DROP TRIGGER tasks_sync_primary_assignee ON tasks;
DROP FUNCTION task_assignees_sync_primary();

DROP INDEX project_people_pic_idx;
ALTER TABLE project_people DROP CONSTRAINT project_people_pic_member_check;
ALTER TABLE project_people DROP COLUMN is_pic;

DROP TABLE kpi_pics;
DROP TABLE task_reviewers;
DROP TABLE task_assignees;
