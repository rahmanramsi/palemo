SET LOCAL lock_timeout = '5s';

DROP INDEX projects_deadline_idx;
DROP TRIGGER projects_track_finish_date ON projects;
DROP FUNCTION projects_track_finish_date();
DROP FUNCTION progress_project_outcome(text, date, date, date, integer, date);
DROP FUNCTION progress_project_finish_passed(date, date, date);
ALTER TABLE projects
    DROP COLUMN passed_finish_date,
    DROP COLUMN finish_date_set_on;
