SET LOCAL lock_timeout = '5s';

CREATE TABLE task_assignees (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    is_primary boolean     NOT NULL DEFAULT false,
    position   smallint    NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, task_id, user_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX task_assignees_primary_uidx ON task_assignees (tenant_id, task_id) WHERE is_primary;
CREATE INDEX task_assignees_user_idx ON task_assignees (tenant_id, user_id, task_id);

CREATE TABLE task_reviewers (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    position   smallint    NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 4),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, task_id, user_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_reviewers_user_idx ON task_reviewers (tenant_id, user_id, task_id);

CREATE TABLE kpi_pics (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    kpi_id     uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    is_primary boolean     NOT NULL DEFAULT false,
    position   smallint    NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, kpi_id, user_id),
    FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX kpi_pics_primary_uidx ON kpi_pics (tenant_id, kpi_id) WHERE is_primary;
CREATE INDEX kpi_pics_user_idx ON kpi_pics (tenant_id, user_id, kpi_id);

ALTER TABLE project_people ADD COLUMN is_pic boolean NOT NULL DEFAULT false;
ALTER TABLE project_people ADD CONSTRAINT project_people_pic_member_check CHECK (NOT is_pic OR role = 'member');
CREATE INDEX project_people_pic_idx ON project_people (tenant_id, project_id) WHERE is_pic;

CREATE FUNCTION task_assignees_sync_primary() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id THEN
        RETURN NEW;
    END IF;
    IF NEW.assignee_id IS NULL THEN
        DELETE FROM task_assignees WHERE tenant_id = NEW.tenant_id AND task_id = NEW.id;
        RETURN NEW;
    END IF;
    DELETE FROM task_assignees
    WHERE tenant_id = NEW.tenant_id AND task_id = NEW.id AND is_primary AND user_id <> NEW.assignee_id;
    INSERT INTO task_assignees (tenant_id, task_id, user_id, is_primary, position)
    VALUES (NEW.tenant_id, NEW.id, NEW.assignee_id, true, 0)
    ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET is_primary = true, position = 0;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION task_assignees_sync_primary() FROM PUBLIC;

CREATE TRIGGER tasks_sync_primary_assignee AFTER INSERT OR UPDATE OF assignee_id ON tasks
    FOR EACH ROW EXECUTE FUNCTION task_assignees_sync_primary();

CREATE FUNCTION kpi_pics_sync_primary() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.pic_id IS NOT DISTINCT FROM OLD.pic_id THEN
        RETURN NEW;
    END IF;
    IF NEW.pic_id IS NULL THEN
        DELETE FROM kpi_pics WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.id;
        RETURN NEW;
    END IF;
    DELETE FROM kpi_pics
    WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.id AND is_primary AND user_id <> NEW.pic_id;
    INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, is_primary, position)
    VALUES (NEW.tenant_id, NEW.id, NEW.pic_id, true, 0)
    ON CONFLICT (tenant_id, kpi_id, user_id) DO UPDATE SET is_primary = true, position = 0;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION kpi_pics_sync_primary() FROM PUBLIC;

CREATE TRIGGER kpis_sync_primary_pic AFTER INSERT OR UPDATE OF pic_id ON kpis
    FOR EACH ROW EXECUTE FUNCTION kpi_pics_sync_primary();

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        INSERT INTO task_assignees (tenant_id, task_id, user_id, is_primary, position)
        SELECT tenant_id, id, assignee_id, true, 0
        FROM tasks
        WHERE tenant_id = v_tenant AND assignee_id IS NOT NULL
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
        INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, is_primary, position)
        SELECT tenant_id, id, pic_id, true, 0
        FROM kpis
        WHERE tenant_id = v_tenant AND pic_id IS NOT NULL
        ON CONFLICT (tenant_id, kpi_id, user_id) DO NOTHING;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE reviews DROP CONSTRAINT reviews_reviewer_pool_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_reviewer_pool_check
    CHECK (reviewer_pool IN ('assigned_reviewers', 'task_reviewers', 'division_supervisors', 'managers', 'admins'));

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

CREATE INDEX reviews_pending_task_pool_idx ON reviews (tenant_id, task_id)
    WHERE status = 'pending' AND reviewer_pool = 'task_reviewers';

ALTER TABLE task_assignees ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_assignees FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_assignees
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE task_reviewers ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_reviewers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_reviewers
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE kpi_pics ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_pics FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpi_pics
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON task_assignees, task_reviewers, kpi_pics TO palemo_app;
