-- Reverse of 000029: users who follow the browser keep their last stored locale.
SET LOCAL lock_timeout = '5s';

ALTER TABLE users DROP COLUMN IF EXISTS locale_follow_browser;
