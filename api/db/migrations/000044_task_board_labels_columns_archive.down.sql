DROP TRIGGER IF EXISTS tasks_board_placement_follow_status ON tasks;
DROP FUNCTION IF EXISTS tasks_board_placement_follow_status();
DROP INDEX IF EXISTS tasks_archived_idx;
DROP INDEX IF EXISTS tasks_board_column_idx;
ALTER TABLE tasks
    DROP CONSTRAINT IF EXISTS tasks_archived_check,
    DROP CONSTRAINT IF EXISTS tasks_board_column_project_check,
    DROP CONSTRAINT IF EXISTS tasks_archived_by_fk,
    DROP CONSTRAINT IF EXISTS tasks_board_column_fk,
    DROP COLUMN IF EXISTS archived_by,
    DROP COLUMN IF EXISTS archived_at,
    DROP COLUMN IF EXISTS board_column_id;
DROP TABLE IF EXISTS project_board_columns;
DROP TABLE IF EXISTS task_label_links;
DROP TABLE IF EXISTS task_labels;
