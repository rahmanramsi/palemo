SET LOCAL lock_timeout = '5s';

CREATE TABLE checklist_items (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    title      text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 500 AND title = btrim(title)),
    is_done    boolean     NOT NULL DEFAULT false,
    done_at    timestamptz,
    done_by    uuid,
    position   integer     NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 1000000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CHECK (is_done = (done_at IS NOT NULL)),
    CHECK (is_done OR done_by IS NULL),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, done_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX checklist_items_task_idx ON checklist_items (tenant_id, task_id, position, id);

CREATE TRIGGER checklist_items_set_updated_at BEFORE UPDATE ON checklist_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER checklist_items_signal_change AFTER INSERT OR UPDATE OR DELETE ON checklist_items
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');

ALTER TABLE checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE checklist_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON checklist_items
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON checklist_items TO palemo_app;

CREATE INDEX audit_events_checklist_task_idx
    ON audit_events (tenant_id, (coalesce(after ->> 'task_id', before ->> 'task_id')))
    WHERE entity_type = 'checklist_item';
