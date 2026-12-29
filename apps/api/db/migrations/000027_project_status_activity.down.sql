SET LOCAL lock_timeout = '5s';

DROP INDEX IF EXISTS kpis_objective_any_idx;
DROP INDEX IF EXISTS audit_events_checklist_task_idx;
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_status_changed_by_fk;
ALTER TABLE projects
    DROP COLUMN IF EXISTS status_reason,
    DROP COLUMN IF EXISTS status_changed_by,
    DROP COLUMN IF EXISTS status_changed_at;
