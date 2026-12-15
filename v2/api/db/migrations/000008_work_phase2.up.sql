ALTER TABLE projects ADD COLUMN completed_at timestamptz;
ALTER TABLE projects ADD CONSTRAINT projects_completed_at_check
    CHECK ((status = 'completed') = (completed_at IS NOT NULL));

ALTER TABLE tasks ADD COLUMN priority_rank smallint NOT NULL
    GENERATED ALWAYS AS (CASE priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END) STORED;

DROP INDEX objectives_year_idx;
DROP INDEX objectives_division_year_idx;
CREATE INDEX objectives_list_idx ON objectives (tenant_id, year DESC, name, id) WHERE deleted_at IS NULL;
CREATE INDEX objectives_division_list_idx ON objectives (tenant_id, division_id, year DESC, name, id)
    WHERE deleted_at IS NULL;

CREATE INDEX projects_finish_idx ON projects (tenant_id, finish_date, id) WHERE deleted_at IS NULL;
CREATE INDEX projects_division_finish_idx ON projects (tenant_id, division_id, finish_date, id)
    WHERE deleted_at IS NULL;

CREATE INDEX project_templates_name_idx ON project_templates (tenant_id, name, id) WHERE deleted_at IS NULL;

DROP INDEX tasks_assignee_open_idx;
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date, priority_rank, id)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

CREATE INDEX tasks_kpi_position_idx ON tasks (tenant_id, kpi_id, position, id)
    WHERE kpi_id IS NOT NULL AND deleted_at IS NULL;
DROP INDEX tasks_project_idx;
CREATE INDEX tasks_project_idx ON tasks (tenant_id, project_id, position, id)
    WHERE project_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX tasks_division_due_idx ON tasks (tenant_id, division_id, due_date, id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_due_idx ON tasks (tenant_id, due_date, id) WHERE deleted_at IS NULL;

DROP INDEX checklist_items_task_idx;
CREATE INDEX checklist_items_task_idx ON checklist_items (tenant_id, task_id, position, id);

CREATE FUNCTION progress_kpi_achievement(baseline double precision, target double precision, actual double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN actual IS NULL OR target = baseline THEN NULL
                ELSE (actual - baseline) / (target - baseline) * 100 END
$$;

CREATE FUNCTION progress_year_elapsed(year integer, today date)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today < make_date(year, 1, 1) THEN 0::double precision
                WHEN today > make_date(year, 12, 31) THEN 100::double precision
                ELSE (today - make_date(year, 1, 1) + 1)::double precision
                     / (make_date(year, 12, 31) - make_date(year, 1, 1) + 1)::double precision * 100 END
$$;

CREATE FUNCTION progress_span_elapsed(start_date date, finish_date date, today date)
RETURNS double precision
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN today <= start_date THEN 0::double precision
                WHEN today >= finish_date THEN 100::double precision
                ELSE (today - start_date)::double precision / (finish_date - start_date)::double precision * 100 END
$$;

CREATE FUNCTION progress_risk(progress double precision, elapsed double precision, past_end boolean)
RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE WHEN past_end AND coalesce(progress, 0) < 100 THEN 'late'
                WHEN coalesce(progress, 0) < elapsed - 10 THEN 'at_risk'
                ELSE 'on_track' END
$$;

REVOKE ALL ON FUNCTION progress_kpi_achievement(double precision, double precision, double precision) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_year_elapsed(integer, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_span_elapsed(date, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_risk(double precision, double precision, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_kpi_achievement(double precision, double precision, double precision) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_year_elapsed(integer, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_span_elapsed(date, date, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_risk(double precision, double precision, boolean) TO palemo_app;

