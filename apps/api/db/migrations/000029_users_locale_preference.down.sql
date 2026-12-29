SET LOCAL lock_timeout = '5s';

ALTER TABLE users DROP COLUMN IF EXISTS locale_follow_browser;
