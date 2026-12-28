SET LOCAL lock_timeout = '5s';

DROP TABLE user_workspace_tabs;

ALTER TABLE users DROP COLUMN workspace_tabs;
