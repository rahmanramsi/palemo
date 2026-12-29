SET LOCAL lock_timeout = '5s';

ALTER TABLE projects DROP COLUMN template_id;

DROP TABLE project_templates;
