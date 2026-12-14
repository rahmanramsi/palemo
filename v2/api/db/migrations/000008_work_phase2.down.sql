-- Reverts 000008.

DROP FUNCTION progress_risk(double precision, double precision, boolean);
DROP FUNCTION progress_span_elapsed(date, date, date);
DROP FUNCTION progress_year_elapsed(integer, date);
DROP FUNCTION progress_kpi_achievement(double precision, double precision, double precision);

DROP INDEX checklist_items_task_idx;
CREATE INDEX checklist_items_task_idx ON checklist_items (tenant_id, task_id, position);

DROP INDEX tasks_due_idx;
DROP INDEX tasks_division_due_idx;
DROP INDEX tasks_project_idx;
CREATE INDEX tasks_project_idx ON tasks (tenant_id, project_id, position) WHERE project_id IS NOT NULL AND deleted_at IS NULL;
DROP INDEX tasks_kpi_position_idx;
DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

DROP INDEX project_templates_name_idx;
DROP INDEX projects_division_finish_idx;
DROP INDEX projects_finish_idx;

DROP INDEX objectives_division_list_idx;
DROP INDEX objectives_list_idx;
CREATE INDEX objectives_division_year_idx ON objectives (tenant_id, division_id, year) WHERE deleted_at IS NULL;
CREATE INDEX objectives_year_idx ON objectives (tenant_id, year) WHERE deleted_at IS NULL;

ALTER TABLE tasks DROP COLUMN priority_rank;

ALTER TABLE projects DROP CONSTRAINT projects_completed_at_check;
ALTER TABLE projects DROP COLUMN completed_at;
