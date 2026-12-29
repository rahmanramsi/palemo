SET LOCAL lock_timeout = '5s';

DROP INDEX notifications_division_inbox_idx;

ALTER TABLE notifications
    DROP CONSTRAINT notifications_kpi_division_fk,
    DROP CONSTRAINT notifications_task_division_fk,
    DROP CONSTRAINT notifications_subject_check;

ALTER TABLE notifications DISABLE TRIGGER notifications_signal_update;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE notifications
        SET division_id = NULL
        WHERE tenant_id = v_tenant AND kind <> 'team_digest' AND division_id IS NOT NULL;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications ENABLE TRIGGER notifications_signal_update;

ALTER TABLE notifications ADD CONSTRAINT notifications_subject_check CHECK (
    CASE kind
        WHEN 'kpi_feedback' THEN task_id IS NULL AND kpi_id IS NOT NULL AND division_id IS NULL AND digest_scope IS NULL
        WHEN 'team_digest' THEN task_id IS NULL AND kpi_id IS NULL AND overdue_count IS NOT NULL AND review_count IS NOT NULL
            AND ((digest_scope = 'division' AND division_id IS NOT NULL) OR (digest_scope = 'organization' AND division_id IS NULL))
        ELSE task_id IS NOT NULL AND kpi_id IS NULL AND division_id IS NULL AND digest_scope IS NULL
    END);
