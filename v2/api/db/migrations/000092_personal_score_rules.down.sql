SET LOCAL lock_timeout = '5s';

ALTER TABLE personal_score_kpis DROP COLUMN zero_periods;

DROP TRIGGER personal_scores_guard_self_set ON personal_scores;
DROP FUNCTION personal_scores_guard_self_set();
ALTER TABLE personal_scores DROP CONSTRAINT personal_scores_self_set_check;
ALTER TABLE personal_scores ADD CONSTRAINT personal_scores_check1 CHECK (set_by <> user_id) NOT VALID;
ALTER TABLE personal_scores DROP COLUMN self_set;

DROP TRIGGER users_lock_score_setters_update ON users;
DROP TRIGGER users_lock_score_setters_insert ON users;
DROP FUNCTION users_lock_score_setters();
DROP FUNCTION is_only_score_setter(uuid, uuid);
DROP FUNCTION lock_score_setters(uuid);

DROP TRIGGER kpi_pics_end_former ON kpi_pics;
DROP FUNCTION kpi_pics_end_former();
DROP TABLE kpi_former_pics;
