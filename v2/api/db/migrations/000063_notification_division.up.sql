SET LOCAL lock_timeout = '5s';

ALTER TABLE notifications DROP CONSTRAINT notifications_subject_check;

ALTER TABLE notifications DISABLE TRIGGER notifications_signal_update;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE notifications n
        SET division_id = t.division_id
        FROM tasks t
        WHERE n.tenant_id = v_tenant AND t.tenant_id = n.tenant_id AND t.id = n.task_id
          AND n.task_id IS NOT NULL AND n.division_id IS NULL;
        UPDATE notifications n
        SET division_id = k.division_id
        FROM kpis k
        WHERE n.tenant_id = v_tenant AND k.tenant_id = n.tenant_id AND k.id = n.kpi_id
          AND n.kpi_id IS NOT NULL AND n.division_id IS NULL;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE notifications ENABLE TRIGGER notifications_signal_update;

ALTER TABLE notifications ADD CONSTRAINT notifications_subject_check CHECK (
    CASE kind
        WHEN 'kpi_feedback' THEN task_id IS NULL AND kpi_id IS NOT NULL AND division_id IS NOT NULL AND digest_scope IS NULL
        WHEN 'team_digest' THEN task_id IS NULL AND kpi_id IS NULL AND overdue_count IS NOT NULL AND review_count IS NOT NULL
            AND ((digest_scope = 'division' AND division_id IS NOT NULL) OR (digest_scope = 'organization' AND division_id IS NULL))
        ELSE task_id IS NOT NULL AND kpi_id IS NULL AND division_id IS NOT NULL AND digest_scope IS NULL
    END);

ALTER TABLE notifications
    ADD CONSTRAINT notifications_task_division_fk FOREIGN KEY (tenant_id, division_id, task_id)
        REFERENCES tasks (tenant_id, division_id, id) ON UPDATE CASCADE NOT VALID,
    ADD CONSTRAINT notifications_kpi_division_fk FOREIGN KEY (tenant_id, division_id, kpi_id)
        REFERENCES kpis (tenant_id, division_id, id) ON UPDATE CASCADE NOT VALID;
ALTER TABLE notifications VALIDATE CONSTRAINT notifications_task_division_fk;
ALTER TABLE notifications VALIDATE CONSTRAINT notifications_kpi_division_fk;

CREATE INDEX notifications_division_inbox_idx ON notifications (tenant_id, recipient_id, division_id, created_at DESC);
