SET LOCAL lock_timeout = '5s';

ALTER TABLE projects ADD COLUMN review_required boolean NOT NULL DEFAULT false;
ALTER TABLE objectives ADD COLUMN review_required boolean NOT NULL DEFAULT false;
