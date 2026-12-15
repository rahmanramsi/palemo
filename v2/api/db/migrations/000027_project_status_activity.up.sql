SET LOCAL lock_timeout = '5s';

ALTER TABLE projects
    ADD COLUMN status_changed_at timestamptz,
    ADD COLUMN status_changed_by uuid,
    ADD COLUMN status_reason     text
        CHECK (char_length(status_reason) BETWEEN 1 AND 500 AND status_reason = btrim(status_reason));

ALTER TABLE projects
    ADD CONSTRAINT projects_status_changed_by_fk
    FOREIGN KEY (tenant_id, status_changed_by) REFERENCES users (tenant_id, id) NOT VALID;
ALTER TABLE projects VALIDATE CONSTRAINT projects_status_changed_by_fk;

CREATE INDEX audit_events_checklist_task_idx
    ON audit_events (tenant_id, (coalesce(after ->> 'task_id', before ->> 'task_id')))
    WHERE entity_type = 'checklist_item';

CREATE INDEX kpis_objective_any_idx ON kpis (tenant_id, objective_id);
