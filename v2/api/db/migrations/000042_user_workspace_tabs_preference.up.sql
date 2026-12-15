SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN workspace_tabs boolean NOT NULL DEFAULT false;
