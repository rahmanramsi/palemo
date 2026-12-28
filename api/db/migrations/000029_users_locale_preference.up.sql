SET LOCAL lock_timeout = '5s';

ALTER TABLE users ADD COLUMN locale_follow_browser boolean NOT NULL DEFAULT false;
