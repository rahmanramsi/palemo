SET LOCAL lock_timeout = '5s';

ALTER TABLE projects
    ADD COLUMN finish_date_set_on date,
    ADD COLUMN passed_finish_date date;

ALTER TABLE projects DISABLE TRIGGER projects_set_updated_at;

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
    v_zone   text;
BEGIN
    FOR v_tenant, v_zone IN SELECT id, timezone FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        UPDATE projects
        SET finish_date_set_on = timezone(v_zone, created_at)::date
        WHERE tenant_id = v_tenant;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;

ALTER TABLE projects ENABLE TRIGGER projects_set_updated_at;
ALTER TABLE projects ALTER COLUMN finish_date_set_on SET NOT NULL;

CREATE FUNCTION progress_project_finish_passed(finish_date date, finish_date_set_on date, today date)
    RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT finish_date < today AND (finish_date >= finish_date_set_on OR finish_date_set_on < today)
$$;

CREATE FUNCTION progress_project_outcome(status text, finish_date date, passed_finish_date date, completed_on date,
                                         year integer, today date)
    RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$
    SELECT CASE
        WHEN status = 'cancelled' OR coalesce(passed_finish_date, finish_date) IS NULL THEN NULL
        WHEN extract(year FROM coalesce(passed_finish_date, finish_date)) <> year THEN NULL
        WHEN status = 'completed' AND completed_on <= coalesce(passed_finish_date, finish_date) THEN 'on_time'
        WHEN status = 'completed' OR coalesce(passed_finish_date, finish_date) < today THEN 'late'
    END
$$;

CREATE FUNCTION projects_track_finish_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_today date;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        NEW.finish_date_set_on := OLD.finish_date_set_on;
        NEW.passed_finish_date := OLD.passed_finish_date;
        IF NEW.finish_date = OLD.finish_date THEN
            RETURN NEW;
        END IF;
    END IF;
    SELECT timezone(t.timezone, now())::date INTO STRICT v_today FROM tenants t WHERE t.id = NEW.tenant_id;
    IF TG_OP = 'UPDATE' AND OLD.passed_finish_date IS NULL
        AND progress_project_finish_passed(OLD.finish_date, OLD.finish_date_set_on, v_today) THEN
        NEW.passed_finish_date := OLD.finish_date;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.passed_finish_date := NULL;
    END IF;
    NEW.finish_date_set_on := v_today;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION projects_track_finish_date() FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_project_finish_passed(date, date, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION progress_project_outcome(text, date, date, date, integer, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION progress_project_finish_passed(date, date, date) TO palemo_app;
GRANT EXECUTE ON FUNCTION progress_project_outcome(text, date, date, date, integer, date) TO palemo_app;

CREATE TRIGGER projects_track_finish_date
    BEFORE INSERT OR UPDATE OF finish_date, finish_date_set_on, passed_finish_date ON projects
    FOR EACH ROW EXECUTE FUNCTION projects_track_finish_date();

CREATE INDEX projects_deadline_idx ON projects (tenant_id, (coalesce(passed_finish_date, finish_date)))
    WHERE deleted_at IS NULL;
