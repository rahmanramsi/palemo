-- 000025 contract step of 000024 (expand/contract, PLAN §2c G3): drop the frozen free-text
-- divisions.mission column. Since 000024 no query reads or writes it (the deprecated
-- Division.mission response field is composed from the active division_missions list), and
-- every query lists divisions columns explicitly (no SELECT *), so a running post-000024
-- binary is unaffected. Do not apply while a pre-000024 binary is still serving.
-- lock_timeout: DROP COLUMN takes a short ACCESS EXCLUSIVE lock (catalog-only change, no
-- rewrite); fail fast instead of queueing behind long transactions.
SET LOCAL lock_timeout = '5s';

ALTER TABLE divisions DROP COLUMN IF EXISTS mission;
