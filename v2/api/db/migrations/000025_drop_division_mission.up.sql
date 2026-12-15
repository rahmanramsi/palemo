SET LOCAL lock_timeout = '5s';

ALTER TABLE divisions DROP COLUMN IF EXISTS mission;
