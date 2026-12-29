SET LOCAL lock_timeout = '5s';

ALTER TABLE users ALTER COLUMN workspace_tabs SET DEFAULT false;
