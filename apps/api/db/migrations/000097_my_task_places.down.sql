SET LOCAL lock_timeout = '5s';

DROP TRIGGER task_assignees_end_my_place ON task_assignees;
DROP FUNCTION task_assignees_end_my_place();
DROP TABLE my_task_places;
