CREATE TABLE task_labels (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    name        text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40 AND name = btrim(name)),
    color       text        NOT NULL CHECK (color IN ('gray', 'blue', 'green', 'yellow', 'orange', 'red')),
    created_by  uuid        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, division_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX task_labels_name_uq ON task_labels (tenant_id, division_id, lower(name));

CREATE TRIGGER task_labels_set_updated_at BEFORE UPDATE ON task_labels
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE task_label_links (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    label_id   uuid        NOT NULL,
    created_by uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, task_id, label_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, label_id) REFERENCES task_labels (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_label_links_label_idx ON task_label_links (tenant_id, label_id, task_id);

CREATE TABLE project_board_columns (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    project_id uuid        NOT NULL,
    name       text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 40 AND name = btrim(name)),
    category   text        NOT NULL CHECK (category IN ('todo', 'in_progress', 'review', 'done')),
    position   smallint    NOT NULL CHECK (position BETWEEN 0 AND 19),
    created_by uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, project_id, id),
    CONSTRAINT project_board_columns_position_uq UNIQUE (tenant_id, project_id, position) DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE TRIGGER project_board_columns_set_updated_at BEFORE UPDATE ON project_board_columns
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE tasks
    ADD COLUMN board_column_id uuid,
    ADD COLUMN archived_at timestamptz,
    ADD COLUMN archived_by uuid,
    ADD CONSTRAINT tasks_board_column_fk FOREIGN KEY (tenant_id, project_id, board_column_id)
        REFERENCES project_board_columns (tenant_id, project_id, id) ON DELETE SET NULL (board_column_id),
    ADD CONSTRAINT tasks_archived_by_fk FOREIGN KEY (tenant_id, archived_by) REFERENCES users (tenant_id, id),
    ADD CONSTRAINT tasks_board_column_project_check CHECK (board_column_id IS NULL OR project_id IS NOT NULL),
    ADD CONSTRAINT tasks_archived_check CHECK (
        (archived_at IS NULL) = (archived_by IS NULL)
        AND (archived_at IS NULL OR status IN ('done', 'rejected'))
    );

CREATE FUNCTION tasks_board_placement_follow_status() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.board_column_id IS NOT DISTINCT FROM OLD.board_column_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.status NOT IN ('done', 'rejected') THEN
        NEW.archived_at := NULL;
        NEW.archived_by := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER tasks_board_placement_follow_status BEFORE UPDATE OF status, project_id ON tasks
    FOR EACH ROW EXECUTE FUNCTION tasks_board_placement_follow_status();

CREATE INDEX tasks_board_column_idx ON tasks (tenant_id, board_column_id, board_rank, id)
    WHERE board_column_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX tasks_archived_idx ON tasks (tenant_id, board_rank, id)
    WHERE archived_at IS NOT NULL AND deleted_at IS NULL;

ALTER TABLE task_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_labels FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_labels
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE task_label_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_label_links FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_label_links
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE project_board_columns ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_board_columns FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON project_board_columns
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON task_labels, task_label_links, project_board_columns TO palemo_app;
