SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION reviews_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.status IN ('approved', 'revision_requested', 'rejected') AND NEW.status = 'pending'
       AND NEW.decided_by IS NULL AND NEW.decided_at IS NULL AND NEW.notes IS NULL
       AND OLD.decided_at > now() - interval '2 minutes' THEN
        IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
            NEW.submitted_at, NEW.created_at, NEW.division_id, NEW.submit_notes, NEW.reviewer_pool)
           IS DISTINCT FROM
           (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
            OLD.submitted_at, OLD.created_at, OLD.division_id, OLD.submit_notes, OLD.reviewer_pool) THEN
            RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'review % is already decided and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
        NEW.submitted_at, NEW.created_at, NEW.division_id)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.created_at, OLD.division_id) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.submit_notes IS DISTINCT FROM OLD.submit_notes AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'review % submit notes change only while pending', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.reviewer_pool IS DISTINCT FROM OLD.reviewer_pool AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'review % reviewer pool changes only while pending', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;
