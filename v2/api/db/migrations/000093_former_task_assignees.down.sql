SET LOCAL lock_timeout = '5s';

DROP FUNCTION task_earns_project_points(text, boolean, uuid, uuid, uuid);
DROP TRIGGER task_assignees_end_former ON task_assignees;
DROP FUNCTION task_assignees_end_former();
DROP TABLE task_former_assignees;
