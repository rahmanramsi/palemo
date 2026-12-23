SET LOCAL lock_timeout = '5s';

ALTER TABLE tasks DISABLE TRIGGER tasks_set_updated_at;
ALTER TABLE recurring_series DISABLE TRIGGER recurring_series_set_updated_at;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE tasks t
        SET review_required = true,
            version = t.version + 1
        WHERE t.tenant_id = v_tenant AND t.deleted_at IS NULL AND NOT t.review_required
          AND (t.status <> 'done' OR task_counts_done(t.status, true, t.tenant_id, t.id))
          AND (EXISTS (SELECT 1 FROM projects p
                       WHERE p.tenant_id = t.tenant_id AND p.id = t.project_id AND p.deleted_at IS NULL AND p.review_required)
               OR EXISTS (SELECT 1 FROM kpis k
                          JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
                          WHERE k.tenant_id = t.tenant_id AND k.id = t.kpi_id
                            AND k.deleted_at IS NULL AND o.deleted_at IS NULL AND o.review_required));
        UPDATE recurring_series s
        SET review_required = true,
            version = s.version + 1
        WHERE s.tenant_id = v_tenant AND s.ended_at IS NULL AND NOT s.review_required
          AND (EXISTS (SELECT 1 FROM projects p
                       WHERE p.tenant_id = s.tenant_id AND p.id = s.project_id AND p.deleted_at IS NULL AND p.review_required)
               OR EXISTS (SELECT 1 FROM kpis k
                          JOIN objectives o ON o.tenant_id = k.tenant_id AND o.id = k.objective_id
                          WHERE k.tenant_id = s.tenant_id AND k.id = s.kpi_id
                            AND k.deleted_at IS NULL AND o.deleted_at IS NULL AND o.review_required));
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE recurring_series ENABLE TRIGGER recurring_series_set_updated_at;
ALTER TABLE tasks ENABLE TRIGGER tasks_set_updated_at;

ALTER TABLE projects DROP COLUMN review_required;
ALTER TABLE objectives DROP COLUMN review_required;
