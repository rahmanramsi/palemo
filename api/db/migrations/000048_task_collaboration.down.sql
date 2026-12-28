SET LOCAL lock_timeout = '5s';

DROP TRIGGER IF EXISTS task_reviewers_follow_reviewer ON task_reviewers;
DROP TRIGGER IF EXISTS task_assignees_follow_pic ON task_assignees;
DROP TRIGGER IF EXISTS tasks_follow_creator ON tasks;
DROP FUNCTION IF EXISTS task_followers_follow_row();

DROP TRIGGER IF EXISTS sessions_signal_revoked ON sessions;
DROP FUNCTION IF EXISTS palemo_signal_session_revoked();

DROP TRIGGER IF EXISTS notifications_signal_update ON notifications;
DROP TRIGGER IF EXISTS notifications_signal_insert ON notifications;
DROP FUNCTION IF EXISTS palemo_signal_inbox();

DROP TRIGGER IF EXISTS project_board_columns_signal_change ON project_board_columns;
DROP FUNCTION IF EXISTS palemo_signal_board_row();

DROP TRIGGER IF EXISTS task_comments_signal_change ON task_comments;
DROP TRIGGER IF EXISTS task_label_links_signal_change ON task_label_links;
DROP TRIGGER IF EXISTS checklist_items_signal_change ON checklist_items;
DROP TRIGGER IF EXISTS task_reviewers_signal_change ON task_reviewers;
DROP TRIGGER IF EXISTS task_assignees_signal_change ON task_assignees;
DROP TRIGGER IF EXISTS tasks_signal_change ON tasks;
DROP FUNCTION IF EXISTS palemo_signal_task_row();
DROP FUNCTION IF EXISTS palemo_signal_task(text, uuid, uuid);

DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS task_followers;
DROP TABLE IF EXISTS task_comment_mentions;
DROP TABLE IF EXISTS task_comment_revisions;
DROP TABLE IF EXISTS task_comments;
