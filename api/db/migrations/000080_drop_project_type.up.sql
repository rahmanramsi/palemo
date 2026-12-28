SET LOCAL lock_timeout = '5s';

DROP INDEX projects_type_idx;
DROP INDEX projects_completed_idx;

ALTER TABLE projects DROP COLUMN type;
ALTER TABLE project_templates DROP COLUMN project_type;
