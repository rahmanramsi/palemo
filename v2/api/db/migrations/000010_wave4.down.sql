-- Reverse of 000010_wave4.

-- audit view indexes (back to 000001).
DROP INDEX audit_events_actor_idx;
CREATE INDEX audit_events_actor_idx ON audit_events (tenant_id, actor_id, created_at DESC) WHERE actor_id IS NOT NULL;
DROP INDEX audit_events_entity_type_idx;
DROP INDEX audit_events_entity_idx;
CREATE INDEX audit_events_entity_idx ON audit_events (tenant_id, entity_type, entity_id, created_at DESC);

-- knowledge
DROP TABLE IF EXISTS knowledge_shares;
DROP TABLE IF EXISTS knowledge_items;

-- time tracking
DROP TABLE IF EXISTS time_entries;
DROP FUNCTION IF EXISTS time_entries_guard_update();

-- reviews (back to 000004/000005)
DROP INDEX review_reviewers_user_idx;
CREATE INDEX review_reviewers_user_idx ON review_reviewers (tenant_id, user_id);
DROP INDEX reviews_decided_by_idx;
CREATE INDEX reviews_decided_by_idx ON reviews (tenant_id, decided_by, decided_at) WHERE decided_by IS NOT NULL;
DROP INDEX reviews_pending_division_idx;
DROP INDEX reviews_pending_pool_idx;
CREATE INDEX reviews_pending_pool_idx ON reviews (tenant_id, reviewer_pool, submitted_at) WHERE status = 'pending';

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
        NEW.submitted_at, NEW.reviewer_pool, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.reviewer_pool, OLD.created_at) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

ALTER TABLE reviews DROP CONSTRAINT reviews_task_division_fkey;
ALTER TABLE reviews DROP COLUMN division_id;
ALTER TABLE reviews DROP COLUMN submit_notes;
ALTER TABLE tasks DROP CONSTRAINT tasks_tenant_division_id_key;

-- tenants
ALTER TABLE tenants DROP COLUMN timezone;
