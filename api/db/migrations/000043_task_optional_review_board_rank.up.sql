SET LOCAL lock_timeout = '5s';

ALTER TABLE projects ADD COLUMN review_required boolean NOT NULL DEFAULT false;
ALTER TABLE objectives ADD COLUMN review_required boolean NOT NULL DEFAULT false;

ALTER TABLE tasks
    ADD COLUMN review_required    boolean NOT NULL DEFAULT false,
    ADD COLUMN review_required_by uuid,
    ADD COLUMN board_rank         text COLLATE "C";

ALTER TABLE tasks ADD CONSTRAINT tasks_review_required_by_fkey
    FOREIGN KEY (tenant_id, review_required_by) REFERENCES users (tenant_id, id);
ALTER TABLE tasks ADD CONSTRAINT tasks_review_required_by_check
    CHECK (review_required OR review_required_by IS NULL);

ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE tasks t
        SET review_required = true
        WHERE t.tenant_id = v_tenant
          AND (t.status IN ('review', 'revision', 'done', 'rejected')
               OR EXISTS (SELECT 1 FROM reviews r WHERE r.tenant_id = t.tenant_id AND r.task_id = t.id)
               OR EXISTS (SELECT 1 FROM task_reviewers tr WHERE tr.tenant_id = t.tenant_id AND tr.task_id = t.id));
        UPDATE tasks t
        SET board_rank = '0' || lpad(o.n::text, 12, '0') || 'V'
        FROM (
            SELECT id, row_number() OVER (ORDER BY position, created_at, id) AS n
            FROM tasks
            WHERE tenant_id = v_tenant
        ) o
        WHERE t.tenant_id = v_tenant AND t.id = o.id;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;

CREATE FUNCTION tasks_default_board_rank() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW.board_rank IS NULL THEN
        NEW.board_rank := '1' || replace(NEW.id::text, '-', '') || 'V';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION tasks_default_board_rank() FROM PUBLIC;

CREATE TRIGGER tasks_set_board_rank BEFORE INSERT ON tasks
    FOR EACH ROW EXECUTE FUNCTION tasks_default_board_rank();

ALTER TABLE tasks ALTER COLUMN board_rank SET NOT NULL;
ALTER TABLE tasks ADD CONSTRAINT tasks_board_rank_check
    CHECK (board_rank ~ '^[0-9A-Za-z]+$' AND length(board_rank) <= 1000 AND right(board_rank, 1) <> '0');

CREATE INDEX tasks_board_rank_idx ON tasks (tenant_id, board_rank);
CREATE INDEX tasks_board_status_idx ON tasks (tenant_id, status, board_rank, id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_board_project_idx ON tasks (tenant_id, project_id, status, board_rank, id)
    WHERE project_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX tasks_board_division_idx ON tasks (tenant_id, division_id, status, board_rank, id) WHERE deleted_at IS NULL;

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
