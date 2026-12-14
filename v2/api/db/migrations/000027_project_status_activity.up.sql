-- 000027 project status who/when/why (F-before-060) and record activity lookups (F-before-032).
--
-- projects: status_changed_at / status_changed_by / status_reason, all nullable (expand only;
-- existing rows stay NULL = "not changed since this column exists"). status_changed_by points
-- at a user of the same tenant (composite FK, added NOT VALID then VALIDATEd: every existing
-- value is NULL, so the validation scan is trivial and holds only SHARE UPDATE EXCLUSIVE).
-- status_reason: trimmed plain text, 1..500 characters (the API trims; the CHECK enforces it).
--
-- audit_events_checklist_task_idx: the task activity view (GET /tasks/{id}/activity) also
-- shows events of checklist items that were deleted (hard delete, so the item ids survive only
-- in the audit trail). Their task is the task_id recorded in the create (after) or delete
-- (before) event. This partial expression index finds those item ids per task without walking
-- every checklist event of the tenant. Plain CREATE INDEX: v2 is not deployed yet (db/README.md
-- index rule exception before the first deploy; testdb rejects the concurrent variant).
--
-- kpis_objective_any_idx: the objective activity view includes soft-deleted KPIs, which the
-- partial kpis_objective_idx (live rows only) cannot serve.
--
-- lock_timeout: ALTER TABLE takes a short ACCESS EXCLUSIVE lock (catalog-only, no rewrite for
-- nullable columns without default); fail fast instead of queueing behind long transactions.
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
