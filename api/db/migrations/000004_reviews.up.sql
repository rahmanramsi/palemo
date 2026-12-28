CREATE TABLE reviews (
    id            uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id     uuid        NOT NULL REFERENCES tenants (id),
    task_id       uuid        NOT NULL,
    submission_no integer     NOT NULL CHECK (submission_no >= 1),
    assignee_id   uuid        NOT NULL,
    submitted_by  uuid        NOT NULL,
    submitted_at  timestamptz NOT NULL DEFAULT now(),
    reviewer_pool text        NOT NULL CHECK (reviewer_pool IN ('designated', 'division_supervisors', 'managers', 'admins')),
    status        text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'revision_requested', 'rejected')),
    notes         text        CHECK (char_length(notes) <= 5000),
    decided_by    uuid,
    decided_at    timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, task_id, submission_no),
    CHECK ((status = 'pending') = (decided_by IS NULL)),
    CHECK ((status = 'pending') = (decided_at IS NULL)),
    CHECK (status NOT IN ('revision_requested', 'rejected') OR (notes IS NOT NULL AND char_length(btrim(notes)) >= 1)),
    CHECK (decided_by IS DISTINCT FROM assignee_id AND decided_by IS DISTINCT FROM submitted_by),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, assignee_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, submitted_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, decided_by) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX reviews_task_pending_uidx ON reviews (tenant_id, task_id) WHERE status = 'pending';
CREATE INDEX reviews_pending_pool_idx ON reviews (tenant_id, reviewer_pool, submitted_at) WHERE status = 'pending';
CREATE INDEX reviews_decided_by_idx ON reviews (tenant_id, decided_by, decided_at) WHERE decided_by IS NOT NULL;

CREATE TABLE review_reviewers (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    review_id  uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, review_id, user_id),
    FOREIGN KEY (tenant_id, review_id) REFERENCES reviews (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX review_reviewers_user_idx ON review_reviewers (tenant_id, user_id);

CREATE FUNCTION reviews_guard_update() RETURNS trigger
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

REVOKE ALL ON FUNCTION reviews_guard_update() FROM PUBLIC;

CREATE TRIGGER reviews_guard_update BEFORE UPDATE ON reviews
    FOR EACH ROW EXECUTE FUNCTION reviews_guard_update();
CREATE TRIGGER reviews_no_delete BEFORE DELETE ON reviews
    FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER reviews_no_truncate BEFORE TRUNCATE ON reviews
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

CREATE TRIGGER review_reviewers_append_only BEFORE UPDATE OR DELETE ON review_reviewers
    FOR EACH ROW EXECUTE FUNCTION forbid_mutation();
CREATE TRIGGER review_reviewers_no_truncate BEFORE TRUNCATE ON review_reviewers
    FOR EACH STATEMENT EXECUTE FUNCTION forbid_mutation();

ALTER TABLE reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE reviews FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON reviews
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE review_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_reviewers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON review_reviewers
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON reviews TO palemo_app;
GRANT SELECT, INSERT ON review_reviewers TO palemo_app;
