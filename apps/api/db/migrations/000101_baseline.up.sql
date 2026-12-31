SET LOCAL lock_timeout = '5s';
SET LOCAL check_function_bodies = false;

CREATE TYPE public.river_job_state AS ENUM (
    'available',
    'cancelled',
    'completed',
    'discarded',
    'pending',
    'retryable',
    'running',
    'scheduled'
);

CREATE FUNCTION public.app_current_tenant_id() RETURNS uuid
    LANGUAGE sql STABLE PARALLEL SAFE
    RETURN (NULLIF(current_setting('app.tenant_id'::text, true), ''::text))::uuid;

CREATE FUNCTION public.app_prefix_tsquery(p_query text) RETURNS tsquery
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
    SELECT pg_catalog.string_agg(pg_catalog.quote_literal(l.lexeme) || ':*', ' & ' ORDER BY l.lexeme)::pg_catalog.tsquery
    FROM pg_catalog.unnest(pg_catalog.to_tsvector('pg_catalog.simple'::pg_catalog.regconfig, pg_catalog.left(p_query, 200))) AS l;
$$;

CREATE FUNCTION public.audit_purge_expired(p_tenant uuid, p_batch integer) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_cur  text := current_setting('app.tenant_id', true);
    v_days integer;
    v_n    integer;
BEGIN
    IF p_tenant IS NULL THEN
        RAISE EXCEPTION 'audit_purge_expired: tenant required' USING ERRCODE = '22004';
    END IF;
    IF coalesce(v_cur, '') <> '' AND v_cur <> p_tenant::text THEN
        RAISE EXCEPTION 'audit_purge_expired: another tenant is set in this transaction' USING ERRCODE = '42501';
    END IF;
    PERFORM set_config('app.tenant_id', p_tenant::text, true);
    SELECT t.audit_retention_days INTO v_days FROM public.tenants t WHERE t.id = p_tenant;
    IF NOT FOUND THEN
        RETURN 0;
    END IF;
    PERFORM set_config('palemo.audit_purge', 'on', true);
    DELETE FROM public.audit_events a
    WHERE a.tenant_id = p_tenant
      AND a.id IN (SELECT e.id
                   FROM public.audit_events e
                   WHERE e.tenant_id = p_tenant
                     AND e.created_at < now() - make_interval(days => v_days)
                   ORDER BY e.created_at
                   LIMIT least(greatest(coalesce(p_batch, 1000), 1), 10000));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    PERFORM set_config('palemo.audit_purge', 'off', true);
    RETURN v_n;
END;
$$;

CREATE FUNCTION public.auth_ecopa_user_refs_by_sub(p_sub text) RETURNS TABLE(tenant_id uuid, user_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT u.tenant_id, u.id
    FROM public.users u
    WHERE u.ecopa_sub = p_sub
    ORDER BY u.tenant_id, u.id
    LIMIT 100;
$$;

CREATE FUNCTION public.auth_provision_tenant_for_ecopa_org(p_org_id text, p_tenant_name text, p_sub text, p_email text, p_display_name text, p_platform_admin boolean) RETURNS TABLE(tenant_id uuid, user_id uuid, outcome text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_tenant uuid := pg_catalog.uuidv7();
    v_user   uuid;
BEGIN
    IF p_org_id IS NULL OR p_sub IS NULL OR p_email IS NULL OR p_display_name IS NULL OR p_tenant_name IS NULL THEN
        RAISE EXCEPTION 'auth_provision_tenant_for_ecopa_org: missing argument' USING ERRCODE = '22004';
    END IF;
    PERFORM pg_catalog.set_config('app.tenant_id', v_tenant::text, true);
    INSERT INTO public.tenants (id, name, ecopa_organization_id)
    VALUES (v_tenant, p_tenant_name, p_org_id)
    ON CONFLICT (ecopa_organization_id) DO NOTHING;
    IF NOT FOUND THEN
        PERFORM pg_catalog.set_config('app.tenant_id', '', true);
        RETURN QUERY
            SELECT t.id, NULL::uuid, 'already_linked'::text
            FROM public.tenants t WHERE t.ecopa_organization_id = p_org_id;
        RETURN;
    END IF;
    INSERT INTO public.users (tenant_id, email, display_name, tenant_role, ecopa_sub, platform_admin, ecopa_synced_at)
    VALUES (v_tenant, p_email, p_display_name, 'admin', p_sub, coalesce(p_platform_admin, false), now())
    RETURNING id INTO v_user;
    RETURN QUERY SELECT v_tenant, v_user, 'created'::text;
END;
$$;

CREATE FUNCTION public.auth_tenant_id_by_ecopa_org(p_ecopa_organization_id text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT t.id FROM public.tenants t WHERE t.ecopa_organization_id = p_ecopa_organization_id;
$$;

CREATE FUNCTION public.forbid_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF TG_OP = 'DELETE' AND TG_LEVEL = 'ROW'
       AND TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'audit_events'
       AND current_setting('palemo.audit_purge', true) = 'on'
       AND current_user = (SELECT pg_get_userbyid(c.relowner) FROM pg_class c WHERE c.oid = TG_RELID) THEN
        RETURN OLD;
    END IF;
    RAISE EXCEPTION '% on %.% is not allowed (append-only table)', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE FUNCTION public.is_only_score_setter(p_tenant_id uuid, p_user_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT count(*) = 1 AND coalesce(bool_and(u.id = p_user_id), false)
    FROM users u
    WHERE u.tenant_id = p_tenant_id
      AND u.tenant_role IN ('admin', 'manager')
      AND u.deactivated_at IS NULL
      AND u.identity_status = 'active'
      AND u.app_access_status = 'active';
$$;

CREATE FUNCTION public.knowledge_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT k.id
          FROM public.knowledge_items k
          WHERE k.tenant_id = public.app_current_tenant_id()
            AND k.deleted_at IS NULL
            AND k.search_vector @@ websearch_to_tsquery('simple', p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;

CREATE FUNCTION public.kpi_checkin_due(source text, frequency text, year integer, today date, has_due boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT source = 'checkins' AND kpi_checkin_due_period(frequency, year, today) IS NOT NULL
           AND NOT coalesce(has_due, false)
$$;

CREATE FUNCTION public.kpi_checkin_due_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT source = 'checkins' AND kpi_checkin_due_period_from(frequency, year, today, tracked_from) IS NOT NULL
           AND NOT coalesce(has_due, false)
$$;

CREATE FUNCTION public.kpi_checkin_due_period(frequency text, year integer, today date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN kpi_period_end(frequency, kpi_period_start(frequency, today)) - today < 7
                THEN CASE WHEN extract(year FROM today)::integer = year
                          THEN kpi_period_start(frequency, today) END
                WHEN today - kpi_period_start(frequency, today) < 6
                 AND extract(year FROM kpi_period_start(frequency, today) - 1)::integer = year
                THEN kpi_period_start(frequency, kpi_period_start(frequency, today) - 1) END
$$;

CREATE FUNCTION public.kpi_checkin_due_period_from(frequency text, year integer, today date, tracked_from date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN kpi_checkin_due_period(frequency, year, today) >= tracked_from
                THEN kpi_checkin_due_period(frequency, year, today) END
$$;

CREATE FUNCTION public.kpi_checkin_evidence_release_file() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    UPDATE stored_files SET deleted_at = now()
    WHERE tenant_id = OLD.tenant_id AND id = OLD.file_id AND deleted_at IS NULL;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.kpi_checkin_needs(source text, frequency text, year integer, today date, has_due boolean, overdue_have bigint) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT kpi_checkin_due(source, frequency, year, today, has_due)
           OR kpi_checkin_overdue(source, frequency, year, today, overdue_have)
$$;

CREATE FUNCTION public.kpi_checkin_needs_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean, overdue_have bigint) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT kpi_checkin_due_from(source, frequency, year, today, tracked_from, has_due)
           OR kpi_checkin_overdue_from(source, frequency, year, today, tracked_from, overdue_have)
$$;

CREATE FUNCTION public.kpi_checkin_overdue(source text, frequency text, year integer, today date, overdue_have bigint) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT source = 'checkins' AND coalesce(overdue_have, 0) < kpi_periods_overdue(frequency, year, today)
$$;

CREATE FUNCTION public.kpi_checkin_overdue_from(source text, frequency text, year integer, today date, tracked_from date, overdue_have bigint) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT source = 'checkins'
           AND coalesce(overdue_have, 0) < kpi_periods_overdue_from(frequency, year, today, tracked_from)
$$;

CREATE FUNCTION public.kpi_checkin_tracked_from(frequency text, year integer, created_on date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN created_on IS NULL OR created_on <= make_date(year, 1, 1) THEN make_date(year, 1, 1)
                ELSE coalesce(kpi_period_start(frequency, created_on), make_date(year, 1, 1)) END
$$;

CREATE FUNCTION public.kpi_overdue_before(frequency text, year integer, today date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT (make_date(year, 1, 1)
            + make_interval(months => kpi_periods_overdue(frequency, year, today) * kpi_period_months(frequency)))::date
$$;

CREATE FUNCTION public.kpi_period_end(frequency text, period_start date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT (period_start + make_interval(months => kpi_period_months(frequency)) - interval '1 day')::date
$$;

CREATE FUNCTION public.kpi_period_months(frequency text) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE frequency WHEN 'monthly' THEN 1 WHEN 'quarterly' THEN 3 WHEN 'yearly' THEN 12 END
$$;

CREATE FUNCTION public.kpi_period_start(frequency text, d date) RETURNS date
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT make_date(extract(year FROM d)::integer,
                     ((extract(month FROM d)::integer - 1) / kpi_period_months(frequency))
                         * kpi_period_months(frequency) + 1,
                     1)
$$;

CREATE FUNCTION public.kpi_periods_before_tracked_from(frequency text, year integer, tracked_from date) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT least(12 / kpi_period_months(frequency),
                 greatest(0, (extract(year FROM tracked_from)::integer - year) * 12
                             + extract(month FROM tracked_from)::integer - 1) / kpi_period_months(frequency))
$$;

CREATE FUNCTION public.kpi_periods_completed(frequency text, year integer, today date) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL THEN 0
                WHEN extract(year FROM today)::integer < year THEN 0
                WHEN extract(year FROM today)::integer > year THEN 12 / kpi_period_months(frequency)
                ELSE (extract(month FROM today)::integer - 1) / kpi_period_months(frequency) END
$$;

CREATE FUNCTION public.kpi_periods_overdue(frequency text, year integer, today date) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN kpi_period_months(frequency) IS NULL
                  OR today > make_date(year, 12, 31) + 31 THEN 0
                ELSE kpi_periods_completed(frequency, year, today - 6) END
$$;

CREATE FUNCTION public.kpi_periods_overdue_from(frequency text, year integer, today date, tracked_from date) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT greatest(0, kpi_periods_overdue(frequency, year, today)
                       - kpi_periods_before_tracked_from(frequency, year, tracked_from))
$$;

CREATE FUNCTION public.kpi_pics_end_former() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    DELETE FROM kpi_former_pics
    WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.kpi_id AND user_id = NEW.user_id;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.kpi_pics_sync_primary() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.pic_id IS NOT DISTINCT FROM OLD.pic_id THEN
        RETURN NEW;
    END IF;
    IF NEW.pic_id IS NULL THEN
        DELETE FROM kpi_pics WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.id;
        RETURN NEW;
    END IF;
    DELETE FROM kpi_pics
    WHERE tenant_id = NEW.tenant_id AND kpi_id = NEW.id AND is_primary AND user_id <> NEW.pic_id;
    INSERT INTO kpi_pics (tenant_id, kpi_id, user_id, is_primary, position)
    VALUES (NEW.tenant_id, NEW.id, NEW.pic_id, true, 0)
    ON CONFLICT (tenant_id, kpi_id, user_id) DO UPDATE SET is_primary = true, position = 0;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.lock_score_setters(p_tenant_id uuid) RETURNS void
    LANGUAGE sql
    AS $$
    SELECT pg_advisory_xact_lock(hashtextextended('score_setters:' || p_tenant_id::text, 0));
$$;

CREATE FUNCTION public.maint_list_tenants(p_after uuid, p_limit integer, p_linked_only boolean) RETURNS TABLE(tenant_id uuid)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT t.id
    FROM public.tenants t
    WHERE (p_after IS NULL OR t.id > p_after)
      AND (NOT coalesce(p_linked_only, false) OR t.ecopa_organization_id IS NOT NULL)
    ORDER BY t.id
    LIMIT least(greatest(coalesce(p_limit, 100), 1), 1000);
$$;

CREATE FUNCTION public.maint_purge_expired_idempotency_keys(p_batch integer) RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    WITH deleted AS (
        DELETE FROM public.idempotency_keys k
        WHERE (k.tenant_id, k.actor_id, k.key) IN (
            SELECT e.tenant_id, e.actor_id, e.key
            FROM public.idempotency_keys e
            WHERE e.expires_at < now()
            ORDER BY e.expires_at
            LIMIT least(greatest(p_batch, 1), 10000))
        RETURNING 1
    )
    SELECT count(*) FROM deleted;
$$;

CREATE FUNCTION public.palemo_notify_knowledge(p_kind text, p_tenant uuid, p_item uuid, p_divisions uuid[], p_users uuid[]) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    c_ids_per_payload CONSTANT integer := 90;
BEGIN
    PERFORM pg_notify('palemo_events', json_strip_nulls(json_build_object(
        'k', p_kind, 't', p_tenant, 'id', p_item, 'ds', d.ids, 'u', u.ids))::text)
    FROM (SELECT (x.n - 1) / c_ids_per_payload AS part, array_agg(x.id ORDER BY x.n) AS ids
          FROM unnest(p_divisions) WITH ORDINALITY AS x (id, n) GROUP BY 1) d
    FULL JOIN (SELECT (x.n - 1) / c_ids_per_payload AS part, array_agg(x.id ORDER BY x.n) AS ids
               FROM unnest(p_users) WITH ORDINALITY AS x (id, n) GROUP BY 1) u ON u.part = d.part;
END;
$$;

CREATE FUNCTION public.palemo_signal_board_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_row      record;
    v_division uuid;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := OLD;
    ELSE
        v_row := NEW;
    END IF;
    SELECT p.division_id INTO v_division FROM projects p WHERE p.tenant_id = v_row.tenant_id AND p.id = v_row.project_id;
    IF v_division IS NOT NULL THEN
        PERFORM pg_notify('palemo_events',
            json_build_object('k', 'board', 't', v_row.tenant_id, 'd', v_division, 'id', v_row.project_id)::text);
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_former_parent() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM public.palemo_signal_task('task', OLD.tenant_id, OLD.parent_task_id);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_inbox() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id FROM changed_notifications n) r;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_inbox_arrival() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id FROM changed_notifications n WHERE n.snoozed_until IS NULL) r;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_inbox_of_task() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id
          FROM notifications n
          WHERE n.tenant_id = NEW.tenant_id AND n.task_id = NEW.id) r;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_knowledge(p_kind text, p_tenant uuid, p_item uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_division uuid;
    v_author   uuid;
    v_status   text;
BEGIN
    SELECT k.division_id, k.author_id, k.status INTO v_division, v_author, v_status
    FROM knowledge_items k WHERE k.tenant_id = p_tenant AND k.id = p_item;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    IF v_status = 'draft' THEN
        PERFORM public.palemo_notify_knowledge(p_kind, p_tenant, p_item, '{}', ARRAY[v_author]);
        RETURN;
    END IF;
    PERFORM public.palemo_notify_knowledge(p_kind, p_tenant, p_item,
        ARRAY(SELECT v_division
              UNION
              SELECT s.division_id
              FROM knowledge_shares s
              JOIN divisions d ON d.tenant_id = s.tenant_id AND d.id = s.division_id AND d.deleted_at IS NULL
              WHERE s.tenant_id = p_tenant AND s.item_id = p_item
              ORDER BY 1),
        ARRAY(SELECT v_author
              UNION
              SELECT m.user_id
              FROM knowledge_shares s
              JOIN teams t ON t.tenant_id = s.tenant_id AND t.id = s.team_id AND t.deleted_at IS NULL
              JOIN team_members m ON m.tenant_id = s.tenant_id AND m.team_id = s.team_id
              WHERE s.tenant_id = p_tenant AND s.item_id = p_item
              ORDER BY 1));
END;
$$;

CREATE FUNCTION public.palemo_signal_knowledge_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM public.palemo_signal_knowledge('knowledge', NEW.tenant_id, NEW.id);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_knowledge_comments() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM public.palemo_signal_knowledge('knowledge_comment', c.tenant_id, c.item_id)
    FROM (SELECT DISTINCT r.tenant_id, r.item_id FROM changed_comments r) c;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_knowledge_unshared() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM 1 FROM knowledge_items k WHERE k.tenant_id = OLD.tenant_id AND k.id = OLD.item_id AND k.status = 'published';
    IF NOT FOUND THEN
        RETURN NULL;
    END IF;
    PERFORM 1 FROM knowledge_shares s
    WHERE s.tenant_id = OLD.tenant_id AND s.item_id = OLD.item_id
      AND (s.division_id = OLD.division_id OR s.team_id = OLD.team_id);
    IF FOUND THEN
        RETURN NULL;
    END IF;
    PERFORM public.palemo_notify_knowledge('knowledge', OLD.tenant_id, OLD.item_id,
        array_remove(ARRAY[OLD.division_id], NULL),
        ARRAY(SELECT m.user_id FROM team_members m
              WHERE m.tenant_id = OLD.tenant_id AND m.team_id = OLD.team_id ORDER BY 1));
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_left_team() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM 1 FROM team_members m
    WHERE m.tenant_id = OLD.tenant_id AND m.team_id = OLD.team_id AND m.user_id = OLD.user_id;
    IF FOUND THEN
        RETURN NULL;
    END IF;
    PERFORM pg_notify('palemo_events', json_build_object('k', 'access', 't', OLD.tenant_id, 'u', OLD.user_id)::text)
    WHERE EXISTS (SELECT 1 FROM knowledge_shares s WHERE s.tenant_id = OLD.tenant_id AND s.team_id = OLD.team_id);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_lost_access() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'access', 't', OLD.tenant_id, 'u', OLD.user_id)::text);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_session_revoked() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events',
        json_build_object('k', 'session', 't', NEW.tenant_id, 'u', NEW.user_id, 's', NEW.id)::text);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_snooze() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.user_id)::text)
    FROM (SELECT DISTINCT s.tenant_id, s.user_id FROM changed_snoozes s) r;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_division uuid;
    v_parent   uuid;
    v_people   uuid[];
BEGIN
    SELECT t.division_id, t.parent_task_id INTO v_division, v_parent
    FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task;
    IF v_division IS NULL THEN
        RETURN;
    END IF;
    v_people := ARRAY(
        SELECT a.user_id FROM task_assignees a WHERE a.tenant_id = p_tenant AND a.task_id = p_task
        UNION
        SELECT r.user_id FROM task_reviewers r WHERE r.tenant_id = p_tenant AND r.task_id = p_task
        UNION
        SELECT t.created_by FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task
        LIMIT 32);
    PERFORM pg_notify('palemo_events',
        json_build_object('k', p_kind, 't', p_tenant, 'd', v_division, 'id', p_task, 'u', v_people)::text);
    IF p_kind = 'task' AND v_parent IS NOT NULL THEN
        PERFORM public.palemo_signal_task(p_kind, p_tenant, v_parent);
    END IF;
END;
$$;

CREATE FUNCTION public.palemo_signal_task_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
    v_row record;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := OLD;
    ELSE
        v_row := NEW;
    END IF;
    IF TG_TABLE_NAME = 'tasks' THEN
        PERFORM palemo_signal_task(TG_ARGV[0], v_row.tenant_id, v_row.id);
    ELSE
        PERFORM palemo_signal_task(TG_ARGV[0], v_row.tenant_id, v_row.task_id);
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.personal_scores_guard_self_set() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM lock_score_setters(NEW.tenant_id);
    IF NOT is_only_score_setter(NEW.tenant_id, NEW.user_id) THEN
        RAISE EXCEPTION 'only the sole active admin or manager sets their own score'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'personal_scores_only_score_setter';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.progress_kpi_achievement(baseline double precision, target double precision, actual double precision) RETURNS double precision
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN actual IS NULL OR target IS NULL OR target = coalesce(baseline, 0) THEN NULL
                ELSE greatest(-1e12::double precision,
                              least(1e12::double precision,
                                    (actual - coalesce(baseline, 0)) / (target - coalesce(baseline, 0)) * 100)) END
$$;

CREATE FUNCTION public.progress_kpi_checkin_actual(aggregation text, total double precision, mean double precision, latest double precision) RETURNS double precision
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE aggregation WHEN 'sum' THEN total WHEN 'average' THEN mean WHEN 'latest' THEN latest END
$$;

CREATE FUNCTION public.progress_kpi_monitoring(tracking_only boolean, target double precision) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT coalesce(tracking_only, false) OR target IS NULL
$$;

CREATE FUNCTION public.progress_kpi_risk(achievement double precision, year integer, today date, monitoring boolean) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN monitoring THEN 'not_measured' ELSE progress_year_risk(achievement, year, today) END
$$;

CREATE FUNCTION public.progress_kpi_value(source text, done bigint, total bigint, checkin_actual double precision) RETURNS double precision
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE source
               WHEN 'checkins' THEN checkin_actual
               WHEN 'tasks_done' THEN done::double precision
               WHEN 'tasks_done_percent' THEN
                   CASE WHEN total > 0 THEN done::double precision / total::double precision * 100 END
           END
$$;

CREATE FUNCTION public.progress_project_finish_passed(finish_date date, finish_date_set_on date, today date) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT finish_date < today AND (finish_date >= finish_date_set_on OR finish_date_set_on < today)
$$;

CREATE FUNCTION public.progress_project_outcome(status text, finish_date date, passed_finish_date date, completed_on date, year integer, today date) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE
        WHEN status = 'cancelled' OR coalesce(passed_finish_date, finish_date) IS NULL THEN NULL
        WHEN extract(year FROM coalesce(passed_finish_date, finish_date)) <> year THEN NULL
        WHEN status = 'completed' AND completed_on <= coalesce(passed_finish_date, finish_date) THEN 'on_time'
        WHEN status = 'completed' OR coalesce(passed_finish_date, finish_date) < today THEN 'late'
    END
$$;

CREATE FUNCTION public.progress_risk(progress double precision, past_end boolean) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN past_end AND coalesce(progress, 0) < 100 THEN 'late' ELSE 'on_track' END
$$;

CREATE FUNCTION public.progress_year_risk(achievement double precision, year integer, today date) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT CASE WHEN achievement IS NULL AND today <= make_date(year, 12, 31) THEN 'not_measured'
                ELSE progress_risk(achievement, today > make_date(year, 12, 31)) END
$$;

CREATE FUNCTION public.projects_track_finish_date() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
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

CREATE FUNCTION public.reviews_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF OLD.status IN ('approved', 'revision_requested', 'rejected') AND NEW.status = 'pending'
       AND NEW.decided_by IS NULL AND NEW.decided_at IS NULL AND NEW.notes IS NULL
       AND OLD.decided_at > now() - interval '2 minutes' THEN
        IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
            NEW.submitted_at, NEW.created_at, NEW.division_id, NEW.submit_notes, NEW.reviewer_pool)
           IS DISTINCT FROM
           (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
            OLD.submitted_at, OLD.created_at, OLD.division_id, OLD.submit_notes, OLD.reviewer_pool) THEN
            RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
                USING ERRCODE = 'integrity_constraint_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'review % is already decided and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
        NEW.submitted_at, NEW.created_at, NEW.division_id)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.created_at, OLD.division_id) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.submit_notes IS DISTINCT FROM OLD.submit_notes AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'review % submit notes change only while pending', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF NEW.reviewer_pool IS DISTINCT FROM OLD.reviewer_pool AND NEW.status <> 'pending' THEN
        RAISE EXCEPTION 'review % reviewer pool changes only while pending', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.river_job_state_in_bitmask(bitmask bit, state public.river_job_state) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
    SELECT CASE state
        WHEN 'available' THEN get_bit(bitmask, 7)
        WHEN 'cancelled' THEN get_bit(bitmask, 6)
        WHEN 'completed' THEN get_bit(bitmask, 5)
        WHEN 'discarded' THEN get_bit(bitmask, 4)
        WHEN 'pending'   THEN get_bit(bitmask, 3)
        WHEN 'retryable' THEN get_bit(bitmask, 2)
        WHEN 'running'   THEN get_bit(bitmask, 1)
        WHEN 'scheduled' THEN get_bit(bitmask, 0)
        ELSE 0
    END = 1;
$$;

CREATE FUNCTION public.set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.stored_files_release_usage() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    UPDATE tenant_file_usage
    SET used_bytes = greatest(used_bytes - NEW.size_bytes, 0),
        file_count = greatest(file_count - 1, 0),
        updated_at = now()
    WHERE tenant_id = NEW.tenant_id;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.task_assignees_end_former() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    DELETE FROM task_former_assignees
    WHERE tenant_id = NEW.tenant_id AND task_id = NEW.task_id AND user_id = NEW.user_id;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.task_assignees_end_my_place() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    DELETE FROM my_task_places mp
    WHERE mp.tenant_id = OLD.tenant_id AND mp.user_id = OLD.user_id AND mp.task_id = OLD.task_id
      AND NOT EXISTS (SELECT 1 FROM task_assignees ta
                      WHERE ta.tenant_id = OLD.tenant_id AND ta.task_id = OLD.task_id AND ta.user_id = OLD.user_id);
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.task_assignees_sync_primary() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    IF TG_OP = 'UPDATE' AND NEW.assignee_id IS NOT DISTINCT FROM OLD.assignee_id THEN
        RETURN NEW;
    END IF;
    IF NEW.assignee_id IS NULL THEN
        DELETE FROM task_assignees WHERE tenant_id = NEW.tenant_id AND task_id = NEW.id;
        RETURN NEW;
    END IF;
    DELETE FROM task_assignees
    WHERE tenant_id = NEW.tenant_id AND task_id = NEW.id AND is_primary AND user_id <> NEW.assignee_id;
    INSERT INTO task_assignees (tenant_id, task_id, user_id, is_primary, position)
    VALUES (NEW.tenant_id, NEW.id, NEW.assignee_id, true, 0)
    ON CONFLICT (tenant_id, task_id, user_id) DO UPDATE SET is_primary = true, position = 0;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT CASE
        WHEN p_status IS DISTINCT FROM 'done' THEN false
        WHEN NOT p_review_required THEN true
        ELSE coalesce((
            SELECT r.status = 'approved'
            FROM reviews r
            WHERE r.tenant_id = p_tenant_id AND r.task_id = p_task_id
            ORDER BY r.submission_no DESC
            LIMIT 1
        ), false)
    END;
$$;

CREATE FUNCTION public.task_counts_open(p_status text, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT p_parent_task_id IS NULL AND task_is_open(p_status);
$$;

CREATE FUNCTION public.task_counts_total(p_status text, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT p_parent_task_id IS NULL AND p_status IS DISTINCT FROM 'rejected';
$$;

CREATE FUNCTION public.task_earns_project_points(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid, p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
    SELECT task_counts_done(p_status, p_review_required, p_tenant_id, p_task_id)
       AND NOT EXISTS (SELECT 1 FROM tasks pt
                       WHERE pt.tenant_id = p_tenant_id AND pt.id = p_parent_task_id AND pt.status = 'rejected');
$$;

CREATE FUNCTION public.task_followers_follow_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    IF TG_TABLE_NAME = 'tasks' THEN
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        VALUES (NEW.tenant_id, NEW.id, NEW.created_by, TG_ARGV[0])
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
    ELSE
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        VALUES (NEW.tenant_id, NEW.task_id, NEW.user_id, TG_ARGV[0])
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

CREATE FUNCTION public.task_in_due_scope(p_parent_task_id uuid) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT true;
$$;

CREATE FUNCTION public.task_is_open(p_status text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT p_status IN ('backlog', 'todo', 'in_progress', 'review', 'blocked');
$$;

CREATE FUNCTION public.task_prefix_base(p_name text) RETURNS text
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'pg_temp'
    RETURN COALESCE(NULLIF(upper("left"(regexp_replace(NORMALIZE(p_name, NFD), '[^A-Za-z]'::text, ''::text, 'g'::text), 3)), ''::text), 'DIV'::text);

CREATE FUNCTION public.task_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT t.id
          FROM public.tasks t
          WHERE t.tenant_id = public.app_current_tenant_id()
            AND t.deleted_at IS NULL
            AND t.parent_task_id IS NULL
            AND to_tsvector('simple'::regconfig, t.title) @@ public.app_prefix_tsquery(p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;

CREATE FUNCTION public.task_status_rank(p_status text) RETURNS smallint
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $$
    SELECT (array_position(ARRAY['backlog', 'todo', 'in_progress', 'review', 'blocked', 'done', 'rejected'], p_status) - 1)::smallint;
$$;

CREATE FUNCTION public.tasks_board_placement_follow_status() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.board_column_id IS NOT DISTINCT FROM OLD.board_column_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.project_id IS DISTINCT FROM OLD.project_id THEN
        NEW.board_column_id := NULL;
    END IF;
    IF NEW.status NOT IN ('done', 'rejected') AND NOT NEW.archived_with_parent THEN
        NEW.archived_at := NULL;
        NEW.archived_by := NULL;
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.tasks_default_board_rank() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF NEW.board_rank IS NULL THEN
        NEW.board_rank := '1' || replace(NEW.id::text, '-', '') || 'V';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.tasks_parent_one_level() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
    v_grandparent uuid;
BEGIN
    IF NEW.parent_task_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW.parent_task_id = NEW.id THEN
        RAISE EXCEPTION 'a task cannot be its own parent'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_not_self_check';
    END IF;
    SELECT p.parent_task_id INTO v_grandparent
    FROM tasks p
    WHERE p.tenant_id = NEW.tenant_id AND p.id = NEW.parent_task_id
    FOR SHARE;
    IF v_grandparent IS NOT NULL THEN
        RAISE EXCEPTION 'sub-tasks are one level deep'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_one_level';
    END IF;
    IF EXISTS (SELECT 1 FROM tasks c
               WHERE c.tenant_id = NEW.tenant_id AND c.parent_task_id = NEW.id AND c.deleted_at IS NULL) THEN
        RAISE EXCEPTION 'sub-tasks are one level deep'
            USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_parent_one_level';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.time_entries_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'pg_temp'
    AS $$
BEGIN
    IF OLD.ended_at IS NOT NULL THEN
        RAISE EXCEPTION 'time entry % is closed and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.user_id, NEW.task_id, NEW.started_at, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.user_id, OLD.task_id, OLD.started_at, OLD.created_at) THEN
        RAISE EXCEPTION 'time entry % identity columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION public.users_lock_score_setters() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
BEGIN
    PERFORM pg_advisory_xact_lock_shared(hashtextextended('score_setters:' || NEW.tenant_id::text, 0));
    RETURN NEW;
END;
$$;

CREATE TABLE public.audit_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    actor_type text DEFAULT 'user'::text NOT NULL,
    actor_id uuid,
    action text NOT NULL,
    entity_type text NOT NULL,
    entity_id uuid,
    request_id text,
    before jsonb,
    after jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    member_user_id uuid GENERATED ALWAYS AS (
CASE
    WHEN ((entity_type = 'division'::text) AND (action = ANY (ARRAY['division.member_add'::text, 'division.member_role'::text, 'division.member_release'::text]))) THEN ((after ->> 'user_id'::text))::uuid
    WHEN ((entity_type = 'division'::text) AND (action = 'division.member_remove'::text)) THEN (COALESCE((after ->> 'user_id'::text), (before ->> 'user_id'::text)))::uuid
    ELSE NULL::uuid
END) STORED,
    CONSTRAINT audit_events_action_check CHECK ((char_length(action) BETWEEN 1 AND 100)),
    CONSTRAINT audit_events_actor_type_check CHECK ((actor_type = ANY (ARRAY['user'::text, 'system'::text]))),
    CONSTRAINT audit_events_after_check CHECK ((pg_column_size(after) <= 65536)),
    CONSTRAINT audit_events_before_check CHECK ((pg_column_size(before) <= 65536)),
    CONSTRAINT audit_events_check CHECK (((actor_type = 'user'::text) = (actor_id IS NOT NULL))),
    CONSTRAINT audit_events_entity_type_check CHECK ((char_length(entity_type) BETWEEN 1 AND 64)),
    CONSTRAINT audit_events_request_id_check CHECK ((char_length(request_id) BETWEEN 1 AND 128))
);

ALTER TABLE ONLY public.audit_events FORCE ROW LEVEL SECURITY;

CREATE TABLE public.division_members (
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    CONSTRAINT division_members_role_check CHECK ((role = ANY (ARRAY['supervisor'::text, 'staff'::text])))
);

ALTER TABLE ONLY public.division_members FORCE ROW LEVEL SECURITY;

CREATE TABLE public.division_missions (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    "position" integer NOT NULL,
    text text NOT NULL,
    archived_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT division_missions_position_check CHECK (("position" BETWEEN 1 AND 10000)),
    CONSTRAINT division_missions_text_check CHECK (((char_length(text) BETWEEN 1 AND 1000) AND (text = btrim(text)))),
    CONSTRAINT division_missions_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.division_missions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.divisions (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    vision text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    archived_at timestamp with time zone,
    task_prefix text NOT NULL,
    task_counter bigint DEFAULT 0 NOT NULL,
    CONSTRAINT divisions_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT divisions_task_counter_check CHECK ((task_counter BETWEEN 0 AND '9007199254740991'::bigint)),
    CONSTRAINT divisions_task_prefix_check CHECK ((task_prefix ~ '^[A-Z0-9]{1,10}$'::text)),
    CONSTRAINT divisions_version_check CHECK ((version >= 1)),
    CONSTRAINT divisions_vision_check CHECK ((char_length(vision) <= 5000))
);

ALTER TABLE ONLY public.divisions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.ecopa_config_integration (
    id bigint NOT NULL,
    name character varying(100) NOT NULL,
    value text,
    CONSTRAINT ecopa_config_integration_id_check CHECK ((id > 0))
);

ALTER TABLE public.ecopa_config_integration ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.ecopa_config_integration_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.ecopa_integration_state (
    id boolean DEFAULT true NOT NULL,
    registration_message_code text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ecopa_integration_state_id_check CHECK (id),
    CONSTRAINT ecopa_integration_state_message_code_check CHECK ((registration_message_code = ANY (ARRAY['registration_prepared'::text, 'registration_failed'::text, 'awaiting_approval'::text, 'registration_rejected'::text, 'configured_manually_dev'::text])))
);

CREATE TABLE public.ecopa_webhook_receipts (
    id uuid DEFAULT uuidv7() NOT NULL,
    event_id text NOT NULL,
    event text NOT NULL,
    delivery_id text NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    target_tenant_id uuid,
    status text NOT NULL,
    code text,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ecopa_webhook_receipts_code_check CHECK ((char_length(code) BETWEEN 1 AND 64)),
    CONSTRAINT ecopa_webhook_receipts_delivery_id_check CHECK ((char_length(delivery_id) BETWEEN 1 AND 128)),
    CONSTRAINT ecopa_webhook_receipts_event_check CHECK ((char_length(event) BETWEEN 1 AND 100)),
    CONSTRAINT ecopa_webhook_receipts_event_id_check CHECK ((char_length(event_id) BETWEEN 1 AND 128)),
    CONSTRAINT ecopa_webhook_receipts_status_check CHECK ((status = ANY (ARRAY['applied'::text, 'ignored'::text, 'stale'::text])))
);

CREATE TABLE public.idempotency_keys (
    tenant_id uuid NOT NULL,
    actor_id uuid NOT NULL,
    key text NOT NULL,
    method text NOT NULL,
    route text NOT NULL,
    request_fingerprint bytea NOT NULL,
    status text DEFAULT 'processing'::text NOT NULL,
    response_status smallint,
    response_headers jsonb,
    response_body bytea,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    CONSTRAINT idempotency_keys_check CHECK ((expires_at > created_at)),
    CONSTRAINT idempotency_keys_check1 CHECK (((status = 'completed'::text) = ((response_status IS NOT NULL) AND (completed_at IS NOT NULL)))),
    CONSTRAINT idempotency_keys_key_check CHECK ((char_length(key) BETWEEN 1 AND 255)),
    CONSTRAINT idempotency_keys_method_check CHECK ((method = ANY (ARRAY['POST'::text, 'PUT'::text, 'PATCH'::text, 'DELETE'::text]))),
    CONSTRAINT idempotency_keys_request_fingerprint_check CHECK ((octet_length(request_fingerprint) = 32)),
    CONSTRAINT idempotency_keys_response_body_check CHECK ((octet_length(response_body) <= 1048576)),
    CONSTRAINT idempotency_keys_response_headers_check CHECK ((pg_column_size(response_headers) <= 16384)),
    CONSTRAINT idempotency_keys_response_status_check CHECK ((response_status BETWEEN 100 AND 599)),
    CONSTRAINT idempotency_keys_route_check CHECK ((char_length(route) BETWEEN 1 AND 255)),
    CONSTRAINT idempotency_keys_status_check CHECK ((status = ANY (ARRAY['processing'::text, 'completed'::text])))
);

ALTER TABLE ONLY public.idempotency_keys FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_document_comments (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    parent_id uuid,
    group_id text,
    anchor_text text,
    author_id uuid,
    author_name text,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    edited_at timestamp with time zone,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    version integer DEFAULT 1 NOT NULL,
    passage jsonb,
    CONSTRAINT knowledge_document_comments_anchor_text_check CHECK ((char_length(anchor_text) BETWEEN 1 AND 160)),
    CONSTRAINT knowledge_document_comments_author_check CHECK ((num_nonnulls(author_id, author_name) = 1)),
    CONSTRAINT knowledge_document_comments_author_name_check CHECK ((char_length(author_name) <= 100)),
    CONSTRAINT knowledge_document_comments_body_check CHECK ((char_length(body) <= 500)),
    CONSTRAINT knowledge_document_comments_group_id_check CHECK ((group_id ~ '^[A-Za-z0-9_-]{1,64}$'::text)),
    CONSTRAINT knowledge_document_comments_passage_check CHECK (((passage IS NULL) OR ((parent_id IS NULL) AND (jsonb_typeof(passage) = 'object'::text) AND (octet_length((passage)::text) <= 16384)))),
    CONSTRAINT knowledge_document_comments_resolved_check CHECK (((resolved_by IS NULL) OR (resolved_at IS NOT NULL))),
    CONSTRAINT knowledge_document_comments_thread_check CHECK (
CASE
    WHEN (parent_id IS NULL) THEN (group_id IS NOT NULL)
    ELSE ((parent_id <> id) AND (num_nonnulls(group_id, anchor_text, resolved_at) = 0))
END),
    CONSTRAINT knowledge_document_comments_version_check CHECK ((version >= 1)),
    CONSTRAINT knowledge_document_comments_written_check CHECK (((author_id IS NULL) OR (char_length(btrim(body)) >= 1)))
);

ALTER TABLE ONLY public.knowledge_document_comments FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_document_media (
    id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    name text NOT NULL,
    object_key text NOT NULL,
    media_type text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 bytea NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT knowledge_document_media_media_type_check CHECK ((media_type = ANY (ARRAY['image/png'::text, 'image/jpeg'::text, 'image/gif'::text, 'image/webp'::text]))),
    CONSTRAINT knowledge_document_media_name_check CHECK ((name = (encode(SUBSTRING(sha256 FROM 1 FOR 16), 'hex'::text) ||
CASE media_type
    WHEN 'image/png'::text THEN '.png'::text
    WHEN 'image/jpeg'::text THEN '.jpg'::text
    WHEN 'image/gif'::text THEN '.gif'::text
    WHEN 'image/webp'::text THEN '.webp'::text
    ELSE NULL::text
END))),
    CONSTRAINT knowledge_document_media_object_key_check CHECK ((object_key = ((((('tenants/'::text || tenant_id) || '/knowledge/'::text) || item_id) || '/media/'::text) || id))),
    CONSTRAINT knowledge_document_media_sha256_check CHECK ((octet_length(sha256) = 32)),
    CONSTRAINT knowledge_document_media_size_check CHECK ((size_bytes BETWEEN 1 AND 20971520))
);

ALTER TABLE ONLY public.knowledge_document_media FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_document_versions (
    id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    number integer NOT NULL,
    object_key text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 bytea NOT NULL,
    document_text text DEFAULT ''::text NOT NULL,
    restored_from_version_id uuid,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name text,
    comment_group_ids text[] NOT NULL,
    original_version_id uuid,
    original_media_type text,
    original_size_bytes bigint,
    original_sha256 bytea,
    conversion_losses jsonb,
    handover_since timestamp with time zone,
    CONSTRAINT knowledge_document_versions_comment_group_ids_check CHECK (((cardinality(comment_group_ids) <= 2000) AND (pg_column_size(comment_group_ids) <= 262144))),
    CONSTRAINT knowledge_document_versions_conversion_losses_check CHECK (((jsonb_typeof(conversion_losses) = 'array'::text) AND (pg_column_size(conversion_losses) <= 8192))),
    CONSTRAINT knowledge_document_versions_document_text_check CHECK ((octet_length(document_text) <= 262144)),
    CONSTRAINT knowledge_document_versions_name_check CHECK (((name IS NULL) OR ((char_length(btrim(name)) BETWEEN 1 AND 100) AND (name = btrim(name))))),
    CONSTRAINT knowledge_document_versions_number_check CHECK ((number >= 1)),
    CONSTRAINT knowledge_document_versions_object_key_check CHECK ((object_key = ((((('tenants/'::text || tenant_id) || '/knowledge/'::text) || item_id) || '/versions/'::text) || id))),
    CONSTRAINT knowledge_document_versions_original_check CHECK ((num_nonnulls(original_version_id, original_media_type, original_size_bytes, original_sha256, conversion_losses) = ANY (ARRAY[0, 5]))),
    CONSTRAINT knowledge_document_versions_original_media_type_check CHECK ((original_media_type = ANY (ARRAY['application/vnd.openxmlformats-officedocument.wordprocessingml.document'::text, 'application/vnd.ms-word.document.macroEnabled.12'::text]))),
    CONSTRAINT knowledge_document_versions_original_sha256_check CHECK ((octet_length(original_sha256) = 32)),
    CONSTRAINT knowledge_document_versions_original_size_check CHECK ((original_size_bytes BETWEEN 1 AND 52428800)),
    CONSTRAINT knowledge_document_versions_restored_from_check CHECK (((restored_from_version_id IS NULL) OR (restored_from_version_id <> id))),
    CONSTRAINT knowledge_document_versions_sha256_check CHECK ((octet_length(sha256) = 32)),
    CONSTRAINT knowledge_document_versions_size_check CHECK ((size_bytes BETWEEN 1 AND 33554432))
);

ALTER TABLE ONLY public.knowledge_document_versions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_document_working (
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    id uuid NOT NULL,
    object_key text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 bytea NOT NULL,
    document_text text DEFAULT ''::text NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_by uuid NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    comment_group_ids text[] NOT NULL,
    CONSTRAINT knowledge_document_working_comment_group_ids_check CHECK (((cardinality(comment_group_ids) <= 2000) AND (pg_column_size(comment_group_ids) <= 262144))),
    CONSTRAINT knowledge_document_working_document_text_check CHECK ((octet_length(document_text) <= 262144)),
    CONSTRAINT knowledge_document_working_object_key_check CHECK ((object_key = ((((('tenants/'::text || tenant_id) || '/knowledge/'::text) || item_id) || '/working/'::text) || id))),
    CONSTRAINT knowledge_document_working_sha256_check CHECK ((octet_length(sha256) = 32)),
    CONSTRAINT knowledge_document_working_size_check CHECK ((size_bytes BETWEEN 1 AND 33554432))
);

ALTER TABLE ONLY public.knowledge_document_working FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_documents (
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    updated_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    current_version_id uuid NOT NULL
);

ALTER TABLE ONLY public.knowledge_documents FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_items (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    author_id uuid NOT NULL,
    kind text NOT NULL,
    title text NOT NULL,
    search_vector tsvector GENERATED ALWAYS AS ((setweight(to_tsvector('simple'::regconfig, title), 'A'::"char") || setweight(to_tsvector('simple'::regconfig, document_text), 'B'::"char"))) STORED NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    document_text text DEFAULT ''::text NOT NULL,
    version_offset smallint DEFAULT 0 NOT NULL,
    status text DEFAULT 'published'::text NOT NULL,
    published_at timestamp with time zone DEFAULT now(),
    open_comment_count integer DEFAULT 0 NOT NULL,
    CONSTRAINT knowledge_items_document_text_check CHECK ((octet_length(document_text) <= 262144)),
    CONSTRAINT knowledge_items_kind_check CHECK ((kind = ANY (ARRAY['sop'::text, 'guide'::text, 'reference'::text, 'note'::text]))),
    CONSTRAINT knowledge_items_open_comment_count_check CHECK ((open_comment_count BETWEEN 0 AND 500)),
    CONSTRAINT knowledge_items_published_at_check CHECK (((status = 'draft'::text) OR (published_at IS NOT NULL))),
    CONSTRAINT knowledge_items_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'published'::text]))),
    CONSTRAINT knowledge_items_title_check CHECK (((char_length(btrim(title)) BETWEEN 1 AND 200) AND (title = btrim(title)))),
    CONSTRAINT knowledge_items_version_check CHECK ((version >= 1)),
    CONSTRAINT knowledge_items_version_offset_check CHECK ((version_offset = ANY (ARRAY[0, 1])))
);

ALTER TABLE ONLY public.knowledge_items FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_recent_opens (
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    item_id uuid NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.knowledge_recent_opens FORCE ROW LEVEL SECURITY;

CREATE TABLE public.knowledge_shares (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    item_id uuid NOT NULL,
    division_id uuid,
    team_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT knowledge_shares_check CHECK ((num_nonnulls(division_id, team_id) = 1))
);

ALTER TABLE ONLY public.knowledge_shares FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpi_checkin_evidence (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    checkin_id uuid NOT NULL,
    kind text NOT NULL,
    file_id uuid,
    url text,
    title text,
    knowledge_id uuid,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT kpi_checkin_evidence_check CHECK (((kind = 'file'::text) = (file_id IS NOT NULL))),
    CONSTRAINT kpi_checkin_evidence_check1 CHECK (((kind = 'url'::text) = (url IS NOT NULL))),
    CONSTRAINT kpi_checkin_evidence_check2 CHECK (((kind = 'knowledge'::text) = (knowledge_id IS NOT NULL))),
    CONSTRAINT kpi_checkin_evidence_kind_check CHECK ((kind = ANY (ARRAY['file'::text, 'url'::text, 'knowledge'::text]))),
    CONSTRAINT kpi_checkin_evidence_title_check CHECK (((title IS NULL) OR (char_length(title) BETWEEN 1 AND 200))),
    CONSTRAINT kpi_checkin_evidence_url_check CHECK (((url IS NULL) OR ((char_length(url) BETWEEN 8 AND 2048) AND (url ~ '^https?://'::text))))
);

ALTER TABLE ONLY public.kpi_checkin_evidence FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpi_checkin_feedback (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    checkin_id uuid NOT NULL,
    kind text NOT NULL,
    note text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT kpi_checkin_feedback_check CHECK (((kind = 'evidence_missing'::text) OR (note IS NOT NULL))),
    CONSTRAINT kpi_checkin_feedback_kind_check CHECK ((kind = ANY (ARRAY['evidence_missing'::text, 'note'::text]))),
    CONSTRAINT kpi_checkin_feedback_note_check CHECK (((note IS NULL) OR ((char_length(note) BETWEEN 1 AND 1000) AND (note = btrim(note)))))
);

ALTER TABLE ONLY public.kpi_checkin_feedback FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpi_checkins (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    period_start date NOT NULL,
    value numeric(18,4) NOT NULL,
    note text,
    created_by uuid NOT NULL,
    updated_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT kpi_checkins_note_check CHECK (((note IS NULL) OR (char_length(note) <= 1000))),
    CONSTRAINT kpi_checkins_period_start_check CHECK ((EXTRACT(day FROM period_start) = (1)::numeric)),
    CONSTRAINT kpi_checkins_value_check CHECK ((value BETWEEN ('-1000000000000'::bigint)::numeric AND ('1000000000000'::bigint)::numeric)),
    CONSTRAINT kpi_checkins_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.kpi_checkins FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpi_former_pics (
    tenant_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    user_id uuid NOT NULL,
    removed_by uuid,
    removed_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.kpi_former_pics FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpi_pics (
    tenant_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    user_id uuid NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    "position" smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT kpi_pics_position_check CHECK (("position" BETWEEN 0 AND 9))
);

ALTER TABLE ONLY public.kpi_pics FORCE ROW LEVEL SECURITY;

CREATE TABLE public.kpis (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    objective_id uuid NOT NULL,
    name text NOT NULL,
    unit text,
    baseline numeric(18,4) DEFAULT 0,
    target numeric(18,4),
    actual_source text DEFAULT 'checkins'::text NOT NULL,
    direction text DEFAULT 'higher_is_better'::text NOT NULL,
    weight integer NOT NULL,
    pic_id uuid,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    "position" integer DEFAULT 0 NOT NULL,
    frequency text DEFAULT 'monthly'::text NOT NULL,
    aggregation text DEFAULT 'sum'::text NOT NULL,
    definition text,
    tracking_only boolean DEFAULT false NOT NULL,
    evidence_required boolean DEFAULT false NOT NULL,
    CONSTRAINT kpis_actual_source_check CHECK ((actual_source = ANY (ARRAY['checkins'::text, 'tasks_done'::text, 'tasks_done_percent'::text]))),
    CONSTRAINT kpis_aggregation_check CHECK ((aggregation = ANY (ARRAY['sum'::text, 'average'::text, 'latest'::text]))),
    CONSTRAINT kpis_check CHECK ((target <> baseline)),
    CONSTRAINT kpis_check2 CHECK (((actual_source <> 'tasks_done_percent'::text) OR ((target BETWEEN (0)::numeric AND (100)::numeric) AND (baseline BETWEEN (0)::numeric AND (100)::numeric)))),
    CONSTRAINT kpis_definition_check CHECK (((definition IS NULL) OR (char_length(definition) <= 1000))),
    CONSTRAINT kpis_direction_check CHECK ((direction = ANY (ARRAY['higher_is_better'::text, 'lower_is_better'::text]))),
    CONSTRAINT kpis_frequency_check CHECK ((frequency = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'yearly'::text]))),
    CONSTRAINT kpis_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT kpis_position_check CHECK (("position" BETWEEN 0 AND 1000)),
    CONSTRAINT kpis_unit_check CHECK ((char_length(btrim(unit)) BETWEEN 1 AND 50)),
    CONSTRAINT kpis_version_check CHECK ((version >= 1)),
    CONSTRAINT kpis_weight_check CHECK ((weight BETWEEN 1 AND 100))
);

ALTER TABLE ONLY public.kpis FORCE ROW LEVEL SECURITY;

CREATE TABLE public.my_task_places (
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    task_id uuid NOT NULL,
    task_group text NOT NULL,
    "position" double precision,
    previous_group text,
    previous_position double precision,
    version integer DEFAULT 1 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT my_task_places_position_check CHECK ((("position" >= ('-1000000000000000'::numeric)::double precision) AND ("position" <= ('1000000000000000'::numeric)::double precision))),
    CONSTRAINT my_task_places_previous_group_check CHECK ((previous_group = ANY (ARRAY['new'::text, 'today'::text, 'next_week'::text, 'later'::text]))),
    CONSTRAINT my_task_places_previous_position_check CHECK (((previous_position >= ('-1000000000000000'::numeric)::double precision) AND (previous_position <= ('1000000000000000'::numeric)::double precision))),
    CONSTRAINT my_task_places_task_group_check CHECK ((task_group = ANY (ARRAY['new'::text, 'today'::text, 'next_week'::text, 'later'::text]))),
    CONSTRAINT my_task_places_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.my_task_places FORCE ROW LEVEL SECURITY;

CREATE TABLE public.notification_undo_tokens (
    token_hash bytea NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    division_id uuid NOT NULL,
    kind text NOT NULL,
    subject_id uuid,
    follow_before text,
    job_id bigint,
    action_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    CONSTRAINT notification_undo_tokens_check CHECK ((expires_at > action_at)),
    CONSTRAINT notification_undo_tokens_check1 CHECK ((((kind = 'unfollow'::text) AND (subject_id IS NOT NULL) AND (follow_before IS NOT NULL) AND (job_id IS NULL)) OR ((kind = 'bulk'::text) AND (subject_id IS NULL) AND (follow_before IS NULL)))),
    CONSTRAINT notification_undo_tokens_follow_before_check CHECK ((follow_before = ANY (ARRAY['none'::text, 'on'::text, 'muted'::text]))),
    CONSTRAINT notification_undo_tokens_job_id_check CHECK ((job_id > 0)),
    CONSTRAINT notification_undo_tokens_kind_check CHECK ((kind = ANY (ARRAY['unfollow'::text, 'bulk'::text]))),
    CONSTRAINT notification_undo_tokens_token_hash_check CHECK ((octet_length(token_hash) = 32))
);

ALTER TABLE ONLY public.notification_undo_tokens FORCE ROW LEVEL SECURITY;

CREATE TABLE public.notifications (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    recipient_id uuid NOT NULL,
    kind text NOT NULL,
    task_id uuid,
    source_id uuid NOT NULL,
    actor_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_at timestamp with time zone,
    kpi_id uuid,
    division_id uuid,
    digest_scope text,
    task_status text,
    overdue_count integer,
    review_count integer,
    subject_id uuid GENERATED ALWAYS AS (COALESCE(task_id, kpi_id, division_id,
CASE
    WHEN (digest_scope = 'organization'::text) THEN tenant_id
    ELSE NULL::uuid
END)) STORED,
    archived_at timestamp with time zone,
    returned_at timestamp with time zone,
    received_at timestamp with time zone GENERATED ALWAYS AS (GREATEST(created_at, returned_at)) STORED,
    archived boolean GENERATED ALWAYS AS ((archived_at IS NOT NULL)) STORED NOT NULL,
    snoozed_until timestamp with time zone,
    snooze_returned_at timestamp with time zone,
    snoozed_updates integer,
    CONSTRAINT notifications_check CHECK ((actor_id IS DISTINCT FROM recipient_id)),
    CONSTRAINT notifications_digest_counts_check CHECK ((((kind = 'team_digest'::text) = (overdue_count IS NOT NULL)) AND ((overdue_count IS NULL) = (review_count IS NULL)))),
    CONSTRAINT notifications_digest_scope_check CHECK ((digest_scope = ANY (ARRAY['division'::text, 'organization'::text]))),
    CONSTRAINT notifications_kind_check CHECK ((kind = ANY (ARRAY['task_assigned'::text, 'reviewer_assigned'::text, 'mentioned'::text, 'comment_added'::text, 'review_requested'::text, 'review_approved'::text, 'review_revision_requested'::text, 'review_rejected'::text, 'due_tomorrow'::text, 'due_today'::text, 'task_status_changed'::text, 'kpi_feedback'::text, 'team_digest'::text, 'snooze_reminder'::text]))),
    CONSTRAINT notifications_overdue_count_check CHECK ((overdue_count >= 0)),
    CONSTRAINT notifications_review_count_check CHECK ((review_count >= 0)),
    CONSTRAINT notifications_snooze_marker_check CHECK (((snooze_returned_at IS NULL) = (snoozed_updates IS NULL))),
    CONSTRAINT notifications_snoozed_updates_check CHECK ((snoozed_updates >= 0)),
    CONSTRAINT notifications_status_kind_check CHECK (((kind = 'task_status_changed'::text) = (task_status IS NOT NULL))),
    CONSTRAINT notifications_subject_check CHECK (
CASE kind
    WHEN 'kpi_feedback'::text THEN ((task_id IS NULL) AND (kpi_id IS NOT NULL) AND (division_id IS NOT NULL) AND (digest_scope IS NULL))
    WHEN 'team_digest'::text THEN ((task_id IS NULL) AND (kpi_id IS NULL) AND (overdue_count IS NOT NULL) AND (review_count IS NOT NULL) AND (((digest_scope = 'division'::text) AND (division_id IS NOT NULL)) OR ((digest_scope = 'organization'::text) AND (division_id IS NULL))))
    ELSE ((task_id IS NOT NULL) AND (kpi_id IS NULL) AND (division_id IS NOT NULL) AND (digest_scope IS NULL))
END),
    CONSTRAINT notifications_task_status_check CHECK ((task_status = ANY (ARRAY['backlog'::text, 'todo'::text, 'in_progress'::text, 'review'::text, 'blocked'::text, 'done'::text, 'rejected'::text])))
);

ALTER TABLE ONLY public.notifications FORCE ROW LEVEL SECURITY;

CREATE TABLE public.objective_people (
    tenant_id uuid NOT NULL,
    objective_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT objective_people_role_check CHECK ((role = ANY (ARRAY['member'::text, 'reviewer'::text])))
);

ALTER TABLE ONLY public.objective_people FORCE ROW LEVEL SECURITY;

CREATE TABLE public.objectives (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    year smallint NOT NULL,
    name text NOT NULL,
    description text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    mission_id uuid NOT NULL,
    CONSTRAINT objectives_description_check CHECK ((char_length(description) <= 10000)),
    CONSTRAINT objectives_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT objectives_version_check CHECK ((version >= 1)),
    CONSTRAINT objectives_year_check CHECK ((year BETWEEN 2000 AND 2100))
);

ALTER TABLE ONLY public.objectives FORCE ROW LEVEL SECURITY;

CREATE TABLE public.oidc_login_states (
    state_hash bytea NOT NULL,
    binding_hash bytea NOT NULL,
    return_to text NOT NULL,
    code_verifier text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    CONSTRAINT oidc_login_states_binding_hash_check CHECK ((octet_length(binding_hash) = 32)),
    CONSTRAINT oidc_login_states_check CHECK ((expires_at > created_at)),
    CONSTRAINT oidc_login_states_code_verifier_check CHECK ((char_length(code_verifier) BETWEEN 43 AND 128)),
    CONSTRAINT oidc_login_states_return_to_check CHECK ((char_length(return_to) BETWEEN 1 AND 512)),
    CONSTRAINT oidc_login_states_state_hash_check CHECK ((octet_length(state_hash) = 32))
);

CREATE TABLE public.oidc_logout_tokens (
    issuer text NOT NULL,
    jti text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT oidc_logout_tokens_issuer_check CHECK ((char_length(issuer) BETWEEN 1 AND 2048)),
    CONSTRAINT oidc_logout_tokens_jti_check CHECK ((char_length(jti) BETWEEN 1 AND 255))
);

CREATE TABLE public.oidc_pending_onboardings (
    token_hash bytea NOT NULL,
    ecopa_sub text NOT NULL,
    ecopa_organization_id text NOT NULL,
    organization_name text NOT NULL,
    email text NOT NULL,
    display_name text NOT NULL,
    platform_admin boolean DEFAULT false NOT NULL,
    can_create_workspace boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    idempotency_key_hash bytea,
    result_tenant_id uuid,
    result_user_id uuid,
    CONSTRAINT oidc_pending_onboardings_check CHECK ((expires_at > created_at)),
    CONSTRAINT oidc_pending_onboardings_check1 CHECK (((result_user_id IS NULL) = (result_tenant_id IS NULL))),
    CONSTRAINT oidc_pending_onboardings_display_name_check CHECK ((char_length(display_name) BETWEEN 1 AND 200)),
    CONSTRAINT oidc_pending_onboardings_ecopa_organization_id_check CHECK ((char_length(ecopa_organization_id) BETWEEN 1 AND 255)),
    CONSTRAINT oidc_pending_onboardings_ecopa_sub_check CHECK ((char_length(ecopa_sub) BETWEEN 1 AND 255)),
    CONSTRAINT oidc_pending_onboardings_email_check CHECK ((char_length(email) BETWEEN 3 AND 320)),
    CONSTRAINT oidc_pending_onboardings_idempotency_key_hash_check CHECK ((octet_length(idempotency_key_hash) = 32)),
    CONSTRAINT oidc_pending_onboardings_organization_name_check CHECK ((char_length(organization_name) BETWEEN 1 AND 255)),
    CONSTRAINT oidc_pending_onboardings_token_hash_check CHECK ((octet_length(token_hash) = 32))
);

CREATE TABLE public.personal_score_checks (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    year smallint NOT NULL,
    division_id uuid NOT NULL,
    note text,
    checked_by uuid NOT NULL,
    checked_at timestamp with time zone NOT NULL,
    CONSTRAINT personal_score_checks_check CHECK ((checked_by <> user_id)),
    CONSTRAINT personal_score_checks_note_check CHECK ((char_length(btrim(note)) BETWEEN 1 AND 1000)),
    CONSTRAINT personal_score_checks_year_check CHECK ((year BETWEEN 2000 AND 2100))
);

ALTER TABLE ONLY public.personal_score_checks FORCE ROW LEVEL SECURITY;

CREATE TABLE public.personal_score_kpis (
    tenant_id uuid NOT NULL,
    score_id uuid NOT NULL,
    kpi_id uuid NOT NULL,
    division_id uuid NOT NULL,
    division_name text NOT NULL,
    objective_name text NOT NULL,
    name text NOT NULL,
    unit text,
    baseline numeric(18,4),
    target numeric(18,4),
    actual double precision,
    achievement double precision,
    counted double precision NOT NULL,
    missing_periods integer NOT NULL,
    zero_periods integer DEFAULT 0 NOT NULL,
    CONSTRAINT personal_score_kpis_counted_check CHECK (((counted >= (0)::double precision) AND (counted <= (100)::double precision))),
    CONSTRAINT personal_score_kpis_missing_periods_check CHECK ((missing_periods >= 0)),
    CONSTRAINT personal_score_kpis_zero_periods_check CHECK ((zero_periods >= 0))
);

ALTER TABLE ONLY public.personal_score_kpis FORCE ROW LEVEL SECURITY;

CREATE TABLE public.personal_score_projects (
    tenant_id uuid NOT NULL,
    score_id uuid NOT NULL,
    project_id uuid NOT NULL,
    division_id uuid NOT NULL,
    division_name text NOT NULL,
    name text NOT NULL,
    due_date date NOT NULL,
    completed_on date,
    on_time boolean NOT NULL
);

ALTER TABLE ONLY public.personal_score_projects FORCE ROW LEVEL SECURITY;

CREATE TABLE public.personal_scores (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    year smallint NOT NULL,
    kpi_average double precision NOT NULL,
    project_points double precision NOT NULL,
    calculated_score double precision NOT NULL,
    final_score double precision NOT NULL,
    adjustment_reason text,
    missing_periods integer NOT NULL,
    set_by uuid NOT NULL,
    set_at timestamp with time zone NOT NULL,
    unlocked_by uuid,
    unlocked_at timestamp with time zone,
    unlock_reason text,
    self_set boolean DEFAULT false NOT NULL,
    CONSTRAINT personal_scores_adjustment_reason_check CHECK ((char_length(btrim(adjustment_reason)) BETWEEN 1 AND 1000)),
    CONSTRAINT personal_scores_calculated_score_check CHECK (((calculated_score >= (0)::double precision) AND (calculated_score <= (120)::double precision))),
    CONSTRAINT personal_scores_check CHECK (((final_score = calculated_score) OR (adjustment_reason IS NOT NULL))),
    CONSTRAINT personal_scores_check2 CHECK ((unlocked_by <> user_id)),
    CONSTRAINT personal_scores_check3 CHECK (((unlocked_at IS NULL) = (unlocked_by IS NULL))),
    CONSTRAINT personal_scores_check4 CHECK (((unlocked_at IS NULL) = (unlock_reason IS NULL))),
    CONSTRAINT personal_scores_final_score_check CHECK (((final_score >= (0)::double precision) AND (final_score <= (120)::double precision))),
    CONSTRAINT personal_scores_kpi_average_check CHECK (((kpi_average >= (0)::double precision) AND (kpi_average <= (100)::double precision))),
    CONSTRAINT personal_scores_missing_periods_check CHECK ((missing_periods >= 0)),
    CONSTRAINT personal_scores_project_points_check CHECK (((project_points >= (0)::double precision) AND (project_points <= (20)::double precision))),
    CONSTRAINT personal_scores_self_set_check CHECK ((self_set = (set_by = user_id))),
    CONSTRAINT personal_scores_unlock_reason_check CHECK ((char_length(btrim(unlock_reason)) BETWEEN 1 AND 1000)),
    CONSTRAINT personal_scores_year_check CHECK ((year BETWEEN 2000 AND 2100))
);

ALTER TABLE ONLY public.personal_scores FORCE ROW LEVEL SECURITY;

CREATE TABLE public.platform_audit_events (
    id uuid DEFAULT uuidv7() NOT NULL,
    actor_type text NOT NULL,
    actor_tenant_id uuid,
    actor_id uuid,
    action text NOT NULL,
    request_id text,
    before jsonb,
    after jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT platform_audit_events_action_check CHECK ((char_length(action) BETWEEN 1 AND 100)),
    CONSTRAINT platform_audit_events_actor_type_check CHECK ((actor_type = ANY (ARRAY['user'::text, 'system'::text, 'cli'::text]))),
    CONSTRAINT platform_audit_events_after_check CHECK ((pg_column_size(after) <= 65536)),
    CONSTRAINT platform_audit_events_before_check CHECK ((pg_column_size(before) <= 65536)),
    CONSTRAINT platform_audit_events_check CHECK (((actor_type = 'user'::text) = (actor_id IS NOT NULL))),
    CONSTRAINT platform_audit_events_check1 CHECK (((actor_id IS NULL) = (actor_tenant_id IS NULL))),
    CONSTRAINT platform_audit_events_request_id_check CHECK ((char_length(request_id) BETWEEN 1 AND 128))
);

CREATE TABLE public.project_board_columns (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    project_id uuid NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    "position" smallint NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT project_board_columns_category_check CHECK ((category = ANY (ARRAY['todo'::text, 'in_progress'::text, 'review'::text, 'done'::text]))),
    CONSTRAINT project_board_columns_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 40) AND (name = btrim(name)))),
    CONSTRAINT project_board_columns_position_check CHECK (("position" BETWEEN 0 AND 19))
);

ALTER TABLE ONLY public.project_board_columns FORCE ROW LEVEL SECURITY;

CREATE TABLE public.project_people (
    tenant_id uuid NOT NULL,
    project_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_pic boolean DEFAULT false NOT NULL,
    CONSTRAINT project_people_pic_member_check CHECK (((NOT is_pic) OR (role = 'member'::text))),
    CONSTRAINT project_people_role_check CHECK ((role = ANY (ARRAY['member'::text, 'reviewer'::text])))
);

ALTER TABLE ONLY public.project_people FORCE ROW LEVEL SECURITY;

CREATE TABLE public.projects (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    status text DEFAULT 'active'::text NOT NULL,
    start_date date NOT NULL,
    finish_date date NOT NULL,
    source text DEFAULT 'manual'::text NOT NULL,
    source_ref text,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    completed_at timestamp with time zone,
    status_changed_at timestamp with time zone,
    status_changed_by uuid,
    status_reason text,
    finish_date_set_on date NOT NULL,
    passed_finish_date date,
    CONSTRAINT projects_check CHECK ((finish_date >= start_date)),
    CONSTRAINT projects_check2 CHECK (((source <> 'external'::text) OR (source_ref IS NOT NULL))),
    CONSTRAINT projects_completed_at_check CHECK (((status = 'completed'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT projects_description_check CHECK ((char_length(description) <= 10000)),
    CONSTRAINT projects_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT projects_source_check CHECK ((source = ANY (ARRAY['manual'::text, 'template'::text, 'external'::text]))),
    CONSTRAINT projects_source_ref_check CHECK ((char_length(source_ref) BETWEEN 1 AND 200)),
    CONSTRAINT projects_status_check CHECK ((status = ANY (ARRAY['active'::text, 'completed'::text, 'cancelled'::text]))),
    CONSTRAINT projects_status_reason_check CHECK (((char_length(status_reason) BETWEEN 1 AND 500) AND (status_reason = btrim(status_reason)))),
    CONSTRAINT projects_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.projects FORCE ROW LEVEL SECURITY;

CREATE TABLE public.recurring_series (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    kpi_id uuid,
    project_id uuid,
    title text NOT NULL,
    description text,
    priority text DEFAULT 'normal'::text NOT NULL,
    assignee_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    reviewer_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    review_required boolean DEFAULT false NOT NULL,
    frequency text NOT NULL,
    weekdays smallint[] DEFAULT '{}'::smallint[] NOT NULL,
    month_day smallint,
    non_working_day_rule text DEFAULT 'none'::text NOT NULL,
    start_date date NOT NULL,
    end_date date,
    due_offset_days smallint DEFAULT 0 NOT NULL,
    last_occurrence_date date,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    ended_by uuid,
    end_reason text,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT recurring_series_assignee_ids_check CHECK ((cardinality(assignee_ids) <= 10)),
    CONSTRAINT recurring_series_check CHECK ((num_nonnulls(kpi_id, project_id) <= 1)),
    CONSTRAINT recurring_series_check1 CHECK (((end_date IS NULL) OR (end_date >= start_date))),
    CONSTRAINT recurring_series_check2 CHECK (((frequency = 'weekly'::text) = (cardinality(weekdays) >= 1))),
    CONSTRAINT recurring_series_check3 CHECK (((frequency = 'monthly'::text) = (month_day IS NOT NULL))),
    CONSTRAINT recurring_series_check4 CHECK (((ended_at IS NULL) = (end_reason IS NULL))),
    CONSTRAINT recurring_series_check5 CHECK (((ended_by IS NULL) OR (ended_at IS NOT NULL))),
    CONSTRAINT recurring_series_description_check CHECK ((char_length(description) <= 10000)),
    CONSTRAINT recurring_series_due_offset_days_check CHECK ((due_offset_days BETWEEN 0 AND 31)),
    CONSTRAINT recurring_series_end_reason_check CHECK ((end_reason = ANY (ARRAY['stopped'::text, 'project_closed'::text, 'parent_removed'::text, 'division_archived'::text, 'end_date'::text]))),
    CONSTRAINT recurring_series_frequency_check CHECK ((frequency = ANY (ARRAY['daily'::text, 'weekly'::text, 'monthly'::text]))),
    CONSTRAINT recurring_series_month_day_check CHECK ((month_day BETWEEN 1 AND 31)),
    CONSTRAINT recurring_series_non_working_day_rule_check CHECK ((non_working_day_rule = ANY (ARRAY['none'::text, 'next_working_day'::text]))),
    CONSTRAINT recurring_series_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text]))),
    CONSTRAINT recurring_series_reviewer_ids_check CHECK ((cardinality(reviewer_ids) <= 5)),
    CONSTRAINT recurring_series_title_check CHECK (((char_length(btrim(title)) BETWEEN 1 AND 200) AND (title = btrim(title)))),
    CONSTRAINT recurring_series_version_check CHECK ((version >= 1)),
    CONSTRAINT recurring_series_weekdays_check CHECK ((weekdays <@ ARRAY[(1)::smallint, (2)::smallint, (3)::smallint, (4)::smallint, (5)::smallint, (6)::smallint, (7)::smallint]))
);

ALTER TABLE ONLY public.recurring_series FORCE ROW LEVEL SECURITY;

CREATE TABLE public.review_reviewers (
    tenant_id uuid NOT NULL,
    review_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.review_reviewers FORCE ROW LEVEL SECURITY;

CREATE TABLE public.reviews (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    submission_no integer NOT NULL,
    assignee_id uuid NOT NULL,
    submitted_by uuid NOT NULL,
    submitted_at timestamp with time zone DEFAULT now() NOT NULL,
    reviewer_pool text NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    notes text,
    decided_by uuid,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    submit_notes text,
    division_id uuid NOT NULL,
    CONSTRAINT reviews_check1 CHECK (((status = 'pending'::text) = (decided_at IS NULL))),
    CONSTRAINT reviews_check2 CHECK (((status <> ALL (ARRAY['revision_requested'::text, 'rejected'::text])) OR ((notes IS NOT NULL) AND (char_length(btrim(notes)) >= 1)))),
    CONSTRAINT reviews_check3 CHECK (((decided_by IS DISTINCT FROM assignee_id) AND (decided_by IS DISTINCT FROM submitted_by))),
    CONSTRAINT reviews_decided_by_check CHECK (((status = ANY (ARRAY['pending'::text, 'withdrawn'::text])) = (decided_by IS NULL))),
    CONSTRAINT reviews_notes_check CHECK ((char_length(notes) <= 5000)),
    CONSTRAINT reviews_reviewer_pool_check CHECK ((reviewer_pool = ANY (ARRAY['assigned_reviewers'::text, 'task_reviewers'::text, 'supervisors'::text, 'managers'::text, 'admins'::text]))),
    CONSTRAINT reviews_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'revision_requested'::text, 'rejected'::text, 'withdrawn'::text]))),
    CONSTRAINT reviews_submission_no_check CHECK ((submission_no >= 1)),
    CONSTRAINT reviews_submit_notes_check CHECK ((char_length(submit_notes) <= 4000))
);

ALTER TABLE ONLY public.reviews FORCE ROW LEVEL SECURITY;

CREATE TABLE public.river_job (
    id bigint NOT NULL,
    state public.river_job_state DEFAULT 'available'::public.river_job_state NOT NULL,
    attempt smallint DEFAULT 0 NOT NULL,
    max_attempts smallint DEFAULT 25 NOT NULL,
    attempted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    finalized_at timestamp with time zone,
    scheduled_at timestamp with time zone DEFAULT now() NOT NULL,
    priority smallint DEFAULT 1 NOT NULL,
    args jsonb NOT NULL,
    attempted_by text[],
    errors jsonb[],
    kind text NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    queue text DEFAULT 'default'::text NOT NULL,
    tags character varying(255)[] DEFAULT '{}'::character varying[] NOT NULL,
    unique_key bytea,
    unique_states bit(8),
    CONSTRAINT finalized_or_finalized_at_null CHECK ((((finalized_at IS NULL) AND (state <> ALL (ARRAY['cancelled'::public.river_job_state, 'completed'::public.river_job_state, 'discarded'::public.river_job_state]))) OR ((finalized_at IS NOT NULL) AND (state = ANY (ARRAY['cancelled'::public.river_job_state, 'completed'::public.river_job_state, 'discarded'::public.river_job_state]))))),
    CONSTRAINT kind_length CHECK (((char_length(kind) > 0) AND (char_length(kind) < 128))),
    CONSTRAINT max_attempts_is_positive CHECK ((max_attempts > 0)),
    CONSTRAINT priority_in_range CHECK ((priority BETWEEN 1 AND 4)),
    CONSTRAINT queue_length CHECK (((char_length(queue) > 0) AND (char_length(queue) < 128)))
);

CREATE SEQUENCE public.river_job_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.river_job_id_seq OWNED BY public.river_job.id;

CREATE UNLOGGED TABLE public.river_leader (
    elected_at timestamp with time zone NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    leader_id text NOT NULL,
    name text DEFAULT 'default'::text NOT NULL,
    CONSTRAINT leader_id_length CHECK (((char_length(leader_id) > 0) AND (char_length(leader_id) < 128))),
    CONSTRAINT name_length CHECK ((name = 'default'::text))
);

CREATE TABLE public.river_notification (
    id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    payload text NOT NULL,
    topic text NOT NULL,
    CONSTRAINT topic_length CHECK (((length(topic) > 0) AND (length(topic) < 128)))
);

CREATE SEQUENCE public.river_notification_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

ALTER SEQUENCE public.river_notification_id_seq OWNED BY public.river_notification.id;

CREATE TABLE public.river_queue (
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    metadata jsonb DEFAULT '{}'::jsonb NOT NULL,
    paused_at timestamp with time zone,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);

CREATE TABLE public.sessions (
    id uuid DEFAULT uuidv7() NOT NULL,
    token_hash bytea NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    oidc_sid text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    idle_expires_at timestamp with time zone NOT NULL,
    identity_provider text DEFAULT 'dev'::text NOT NULL,
    CONSTRAINT sessions_check CHECK ((expires_at > created_at)),
    CONSTRAINT sessions_identity_provider_check CHECK ((identity_provider = ANY (ARRAY['dev'::text, 'ecopa'::text]))),
    CONSTRAINT sessions_idle_expiry_check CHECK ((idle_expires_at <= expires_at)),
    CONSTRAINT sessions_oidc_sid_check CHECK ((char_length(oidc_sid) BETWEEN 1 AND 255)),
    CONSTRAINT sessions_token_hash_check CHECK ((octet_length(token_hash) = 32))
);

CREATE TABLE public.stored_files (
    id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    purpose text NOT NULL,
    object_key text NOT NULL,
    media_type text NOT NULL,
    size_bytes bigint NOT NULL,
    sha256 bytea NOT NULL,
    display_name text NOT NULL,
    status text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    scanned_at timestamp with time zone,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    purged_at timestamp with time zone,
    CONSTRAINT stored_files_check CHECK (((purged_at IS NULL) OR (deleted_at IS NOT NULL))),
    CONSTRAINT stored_files_check1 CHECK (((status <> 'blocked'::text) OR (deleted_at IS NOT NULL))),
    CONSTRAINT stored_files_display_name_check CHECK ((char_length(display_name) BETWEEN 1 AND 200)),
    CONSTRAINT stored_files_media_type_check CHECK ((media_type = ANY (ARRAY['image/jpeg'::text, 'image/png'::text, 'image/webp'::text, 'application/pdf'::text, 'text/csv'::text, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'::text, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'::text, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'::text]))),
    CONSTRAINT stored_files_object_key_check CHECK ((char_length(object_key) BETWEEN 1 AND 200)),
    CONSTRAINT stored_files_purpose_check CHECK ((purpose = ANY (ARRAY['task_attachment'::text, 'kpi_evidence'::text]))),
    CONSTRAINT stored_files_sha256_check CHECK ((octet_length(sha256) = 32)),
    CONSTRAINT stored_files_size_bytes_check CHECK ((size_bytes > 0)),
    CONSTRAINT stored_files_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'available'::text, 'blocked'::text])))
);

ALTER TABLE ONLY public.stored_files FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_assignees (
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    user_id uuid NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    "position" smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_assignees_position_check CHECK (("position" BETWEEN 0 AND 9))
);

ALTER TABLE ONLY public.task_assignees FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_attachments (
    id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    CONSTRAINT task_attachments_check CHECK (((deleted_at IS NULL) = (deleted_by IS NULL)))
);

ALTER TABLE ONLY public.task_attachments FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_comment_mentions (
    tenant_id uuid NOT NULL,
    comment_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.task_comment_mentions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_comment_revisions (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    comment_id uuid NOT NULL,
    body text NOT NULL,
    edited_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_comment_revisions_body_check CHECK ((char_length(body) BETWEEN 1 AND 4000))
);

ALTER TABLE ONLY public.task_comment_revisions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_comments (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    author_id uuid NOT NULL,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    edited_at timestamp with time zone,
    deleted_at timestamp with time zone,
    deleted_by uuid,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT task_comments_body_check CHECK ((char_length(body) <= 4000)),
    CONSTRAINT task_comments_check CHECK (((deleted_at IS NULL) = (deleted_by IS NULL))),
    CONSTRAINT task_comments_check1 CHECK (((deleted_at IS NULL) OR (body = ''::text))),
    CONSTRAINT task_comments_check2 CHECK (((deleted_at IS NOT NULL) OR (char_length(btrim(body)) >= 1))),
    CONSTRAINT task_comments_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.task_comments FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_followers (
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    user_id uuid NOT NULL,
    reason text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    muted_at timestamp with time zone,
    added_by uuid,
    CONSTRAINT task_followers_added_by_check CHECK (((reason = 'added'::text) = (added_by IS NOT NULL))),
    CONSTRAINT task_followers_reason_check CHECK ((reason = ANY (ARRAY['creator'::text, 'pic'::text, 'reviewer'::text, 'commenter'::text, 'mention'::text, 'manual'::text, 'added'::text])))
);

ALTER TABLE ONLY public.task_followers FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_former_assignees (
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    user_id uuid NOT NULL,
    removed_by uuid,
    removed_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.task_former_assignees FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_label_links (
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    label_id uuid NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.task_label_links FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_labels (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    name text NOT NULL,
    color text NOT NULL,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT task_labels_color_check CHECK ((color = ANY (ARRAY['gray'::text, 'blue'::text, 'green'::text, 'yellow'::text, 'orange'::text, 'red'::text]))),
    CONSTRAINT task_labels_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 40) AND (name = btrim(name)))),
    CONSTRAINT task_labels_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.task_labels FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_reviewers (
    tenant_id uuid NOT NULL,
    task_id uuid NOT NULL,
    user_id uuid NOT NULL,
    "position" smallint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT task_reviewers_position_check CHECK (("position" BETWEEN 0 AND 4))
);

ALTER TABLE ONLY public.task_reviewers FORCE ROW LEVEL SECURITY;

CREATE TABLE public.task_snoozes (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    user_id uuid NOT NULL,
    task_id uuid NOT NULL,
    until timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    read_state_before jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT task_snoozes_read_state_before_check CHECK ((jsonb_typeof(read_state_before) = 'object'::text))
);

ALTER TABLE ONLY public.task_snoozes FORCE ROW LEVEL SECURITY;

CREATE TABLE public.tasks (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    kpi_id uuid,
    project_id uuid,
    title text NOT NULL,
    description text,
    assignee_id uuid,
    status text DEFAULT 'todo'::text NOT NULL,
    priority text DEFAULT 'normal'::text NOT NULL,
    due_date date,
    "position" integer DEFAULT 0 NOT NULL,
    completed_at timestamp with time zone,
    created_by uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    start_date date,
    priority_rank smallint GENERATED ALWAYS AS (
CASE priority
    WHEN 'urgent'::text THEN 0
    WHEN 'high'::text THEN 1
    WHEN 'normal'::text THEN 2
    ELSE 3
END) STORED NOT NULL,
    due_sort date GENERATED ALWAYS AS (COALESCE(due_date, 'infinity'::date)) STORED NOT NULL,
    review_required boolean DEFAULT false NOT NULL,
    review_required_by uuid,
    board_rank text NOT NULL COLLATE pg_catalog."C",
    board_column_id uuid,
    archived_at timestamp with time zone,
    archived_by uuid,
    attachment_count integer DEFAULT 0 NOT NULL,
    recurring_series_id uuid,
    occurrence_date date,
    revision_requested_at timestamp with time zone,
    number bigint NOT NULL,
    parent_task_id uuid,
    archived_with_parent boolean DEFAULT false NOT NULL,
    CONSTRAINT tasks_archived_check CHECK ((((archived_at IS NULL) = (archived_by IS NULL)) AND ((archived_at IS NULL) OR (status = ANY (ARRAY['done'::text, 'rejected'::text])) OR archived_with_parent))),
    CONSTRAINT tasks_archived_with_parent_check CHECK (((NOT archived_with_parent) OR (archived_at IS NOT NULL))),
    CONSTRAINT tasks_attachment_count_check CHECK ((attachment_count BETWEEN 0 AND 1000)),
    CONSTRAINT tasks_board_column_project_check CHECK (((board_column_id IS NULL) OR (project_id IS NOT NULL))),
    CONSTRAINT tasks_board_rank_check CHECK (((board_rank ~ '^[0-9A-Za-z]+$'::text) AND (length(board_rank) <= 1000) AND ("right"(board_rank, 1) <> '0'::text))),
    CONSTRAINT tasks_check CHECK ((num_nonnulls(kpi_id, project_id) <= 1)),
    CONSTRAINT tasks_check1 CHECK (((status = 'done'::text) = (completed_at IS NOT NULL))),
    CONSTRAINT tasks_date_range_check CHECK (((start_date IS NULL) OR (due_date IS NULL) OR (due_date >= start_date))),
    CONSTRAINT tasks_description_check CHECK ((char_length(description) <= 10000)),
    CONSTRAINT tasks_number_check CHECK ((number BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT tasks_occurrence_check CHECK (((recurring_series_id IS NULL) = (occurrence_date IS NULL))),
    CONSTRAINT tasks_parent_not_self_check CHECK ((parent_task_id IS DISTINCT FROM id)),
    CONSTRAINT tasks_position_check CHECK (("position" BETWEEN 0 AND 1000000)),
    CONSTRAINT tasks_priority_check CHECK ((priority = ANY (ARRAY['low'::text, 'normal'::text, 'high'::text, 'urgent'::text]))),
    CONSTRAINT tasks_review_required_by_check CHECK ((review_required OR (review_required_by IS NULL))),
    CONSTRAINT tasks_status_check CHECK ((status = ANY (ARRAY['backlog'::text, 'todo'::text, 'in_progress'::text, 'review'::text, 'blocked'::text, 'done'::text, 'rejected'::text]))),
    CONSTRAINT tasks_title_check CHECK (((char_length(btrim(title)) BETWEEN 1 AND 200) AND (title = btrim(title)))),
    CONSTRAINT tasks_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.tasks FORCE ROW LEVEL SECURITY;

CREATE TABLE public.team_members (
    tenant_id uuid NOT NULL,
    team_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    division_id uuid NOT NULL
);

ALTER TABLE ONLY public.team_members FORCE ROW LEVEL SECURITY;

CREATE TABLE public.teams (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    name text NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    version integer DEFAULT 1 NOT NULL,
    CONSTRAINT teams_description_check CHECK ((char_length(description) <= 10000)),
    CONSTRAINT teams_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT teams_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.teams FORCE ROW LEVEL SECURITY;

CREATE TABLE public.tenant_file_usage (
    tenant_id uuid NOT NULL,
    used_bytes bigint DEFAULT 0 NOT NULL,
    file_count integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenant_file_usage_file_count_check CHECK ((file_count >= 0)),
    CONSTRAINT tenant_file_usage_used_bytes_check CHECK ((used_bytes >= 0))
);

ALTER TABLE ONLY public.tenant_file_usage FORCE ROW LEVEL SECURITY;

CREATE TABLE public.tenants (
    id uuid DEFAULT uuidv7() NOT NULL,
    name text NOT NULL,
    ecopa_organization_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    timezone text DEFAULT 'Asia/Jakarta'::text NOT NULL,
    audit_retention_days integer DEFAULT 365 NOT NULL,
    CONSTRAINT tenants_audit_retention_days_check CHECK ((audit_retention_days BETWEEN 30 AND 3650)),
    CONSTRAINT tenants_ecopa_organization_id_check CHECK ((char_length(ecopa_organization_id) BETWEEN 1 AND 255)),
    CONSTRAINT tenants_name_check CHECK (((char_length(btrim(name)) BETWEEN 1 AND 200) AND (name = btrim(name)))),
    CONSTRAINT tenants_timezone_check CHECK (((char_length(timezone) BETWEEN 1 AND 64) AND (timezone <> 'Local'::text) AND (timezone ~ '^[A-Za-z][A-Za-z0-9_+./-]*$'::text))),
    CONSTRAINT tenants_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.tenants FORCE ROW LEVEL SECURITY;

CREATE TABLE public.time_entries (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    user_id uuid NOT NULL,
    task_id uuid NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    auto_closed boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT time_entries_auto_closed_check CHECK (((NOT auto_closed) OR (ended_at = (started_at + '12:00:00'::interval)))),
    CONSTRAINT time_entries_range_check CHECK (((ended_at IS NULL) OR ((ended_at > started_at) AND (ended_at <= (started_at + '12:00:00'::interval)))))
);

ALTER TABLE ONLY public.time_entries FORCE ROW LEVEL SECURITY;

CREATE TABLE public.users (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    email text NOT NULL,
    display_name text NOT NULL,
    locale text DEFAULT 'en'::text NOT NULL,
    ecopa_sub text,
    deactivated_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    theme text DEFAULT 'system'::text NOT NULL,
    identity_status text DEFAULT 'active'::text NOT NULL,
    app_access_status text DEFAULT 'active'::text NOT NULL,
    platform_admin boolean DEFAULT false NOT NULL,
    ecopa_identity_event_at timestamp with time zone,
    ecopa_access_event_at timestamp with time zone,
    ecopa_synced_at timestamp with time zone,
    locale_follow_browser boolean DEFAULT false NOT NULL,
    tenant_role text,
    active_division_id uuid,
    CONSTRAINT users_app_access_status_check CHECK ((app_access_status = ANY (ARRAY['active'::text, 'revoked'::text]))),
    CONSTRAINT users_display_name_check CHECK (((char_length(btrim(display_name)) BETWEEN 1 AND 200) AND (display_name = btrim(display_name)))),
    CONSTRAINT users_ecopa_sub_check CHECK ((char_length(ecopa_sub) BETWEEN 1 AND 255)),
    CONSTRAINT users_email_check CHECK (((char_length(email) BETWEEN 3 AND 320) AND (email = lower(btrim(email))) AND (POSITION(('@'::text) IN (email)) > 1))),
    CONSTRAINT users_identity_status_check CHECK ((identity_status = ANY (ARRAY['active'::text, 'disabled'::text, 'deleted'::text]))),
    CONSTRAINT users_locale_check CHECK ((locale = ANY (ARRAY['en'::text, 'id'::text]))),
    CONSTRAINT users_tenant_role_check CHECK ((tenant_role = ANY (ARRAY['admin'::text, 'manager'::text]))),
    CONSTRAINT users_theme_check CHECK ((theme = ANY (ARRAY['light'::text, 'dark'::text, 'system'::text]))),
    CONSTRAINT users_version_check CHECK ((version >= 1))
);

ALTER TABLE ONLY public.users FORCE ROW LEVEL SECURITY;

CREATE TABLE public.work_pins (
    id uuid DEFAULT uuidv7() NOT NULL,
    tenant_id uuid NOT NULL,
    division_id uuid NOT NULL,
    user_id uuid NOT NULL,
    item_type text NOT NULL,
    item_id uuid NOT NULL,
    "position" double precision NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_pins_item_type_check CHECK ((item_type = ANY (ARRAY['task'::text, 'project'::text, 'knowledge'::text]))),
    CONSTRAINT work_pins_position_check CHECK ((("position" >= ('-1000000000000000'::numeric)::double precision) AND ("position" <= ('1000000000000000'::numeric)::double precision)))
);

ALTER TABLE ONLY public.work_pins FORCE ROW LEVEL SECURITY;

ALTER TABLE ONLY public.river_job ALTER COLUMN id SET DEFAULT nextval('public.river_job_id_seq'::regclass);

ALTER TABLE ONLY public.river_notification ALTER COLUMN id SET DEFAULT nextval('public.river_notification_id_seq'::regclass);

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.division_members
    ADD CONSTRAINT division_members_pkey PRIMARY KEY (tenant_id, division_id, user_id);

ALTER TABLE ONLY public.division_missions
    ADD CONSTRAINT division_missions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.division_missions
    ADD CONSTRAINT division_missions_tenant_id_division_id_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.division_missions
    ADD CONSTRAINT division_missions_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.divisions
    ADD CONSTRAINT divisions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.divisions
    ADD CONSTRAINT divisions_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.divisions
    ADD CONSTRAINT divisions_tenant_task_prefix_key UNIQUE (tenant_id, task_prefix);

ALTER TABLE ONLY public.ecopa_config_integration
    ADD CONSTRAINT ecopa_config_integration_name_key UNIQUE (name);

ALTER TABLE ONLY public.ecopa_config_integration
    ADD CONSTRAINT ecopa_config_integration_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecopa_integration_state
    ADD CONSTRAINT ecopa_integration_state_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.ecopa_webhook_receipts
    ADD CONSTRAINT ecopa_webhook_receipts_event_id_key UNIQUE (event_id);

ALTER TABLE ONLY public.ecopa_webhook_receipts
    ADD CONSTRAINT ecopa_webhook_receipts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_pkey PRIMARY KEY (tenant_id, actor_id, key);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_item_id_id_key UNIQUE (tenant_id, item_id, id);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_name_key UNIQUE (tenant_id, item_id, name);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_number_key UNIQUE (tenant_id, item_id, number);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_item_id_id_key UNIQUE (tenant_id, item_id, id);

ALTER TABLE ONLY public.knowledge_document_working
    ADD CONSTRAINT knowledge_document_working_pkey PRIMARY KEY (tenant_id, item_id);

ALTER TABLE ONLY public.knowledge_document_working
    ADD CONSTRAINT knowledge_document_working_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_pkey PRIMARY KEY (tenant_id, item_id);

ALTER TABLE ONLY public.knowledge_items
    ADD CONSTRAINT knowledge_items_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.knowledge_items
    ADD CONSTRAINT knowledge_items_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.knowledge_recent_opens
    ADD CONSTRAINT knowledge_recent_opens_pkey PRIMARY KEY (tenant_id, user_id, item_id);

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_file_id_key UNIQUE (tenant_id, file_id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_period_key UNIQUE (tenant_id, kpi_id, period_start);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.kpi_former_pics
    ADD CONSTRAINT kpi_former_pics_pkey PRIMARY KEY (tenant_id, kpi_id, user_id);

ALTER TABLE ONLY public.kpi_pics
    ADD CONSTRAINT kpi_pics_pkey PRIMARY KEY (tenant_id, kpi_id, user_id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_division_id_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.my_task_places
    ADD CONSTRAINT my_task_places_pkey PRIMARY KEY (tenant_id, user_id, task_id);

ALTER TABLE ONLY public.notification_undo_tokens
    ADD CONSTRAINT notification_undo_tokens_pkey PRIMARY KEY (token_hash);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_recipient_id_kind_source_id_key UNIQUE (tenant_id, recipient_id, kind, source_id);

ALTER TABLE ONLY public.objective_people
    ADD CONSTRAINT objective_people_pkey PRIMARY KEY (tenant_id, objective_id, user_id, role);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_tenant_id_division_id_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.oidc_login_states
    ADD CONSTRAINT oidc_login_states_pkey PRIMARY KEY (state_hash);

ALTER TABLE ONLY public.oidc_logout_tokens
    ADD CONSTRAINT oidc_logout_tokens_pkey PRIMARY KEY (issuer, jti);

ALTER TABLE public.oidc_pending_onboardings
    ADD CONSTRAINT oidc_pending_onboardings_email_max_254 CHECK ((char_length(email) <= 254)) NOT VALID;

ALTER TABLE ONLY public.oidc_pending_onboardings
    ADD CONSTRAINT oidc_pending_onboardings_pkey PRIMARY KEY (token_hash);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_user_id_year_division_id_key UNIQUE (tenant_id, user_id, year, division_id);

ALTER TABLE ONLY public.personal_score_kpis
    ADD CONSTRAINT personal_score_kpis_pkey PRIMARY KEY (tenant_id, score_id, kpi_id);

ALTER TABLE ONLY public.personal_score_projects
    ADD CONSTRAINT personal_score_projects_pkey PRIMARY KEY (tenant_id, score_id, project_id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.platform_audit_events
    ADD CONSTRAINT platform_audit_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_position_uq UNIQUE (tenant_id, project_id, "position") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_tenant_id_project_id_id_key UNIQUE (tenant_id, project_id, id);

ALTER TABLE ONLY public.project_people
    ADD CONSTRAINT project_people_pkey PRIMARY KEY (tenant_id, project_id, user_id, role);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_division_id_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.review_reviewers
    ADD CONSTRAINT review_reviewers_pkey PRIMARY KEY (tenant_id, review_id, user_id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_task_id_submission_no_key UNIQUE (tenant_id, task_id, submission_no);

ALTER TABLE ONLY public.river_job
    ADD CONSTRAINT river_job_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.river_leader
    ADD CONSTRAINT river_leader_pkey PRIMARY KEY (name);

ALTER TABLE ONLY public.river_notification
    ADD CONSTRAINT river_notification_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.river_queue
    ADD CONSTRAINT river_queue_pkey PRIMARY KEY (name);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_token_hash_key UNIQUE (token_hash);

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_object_key_key UNIQUE (object_key);

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_pkey PRIMARY KEY (tenant_id, task_id, user_id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.task_comment_mentions
    ADD CONSTRAINT task_comment_mentions_pkey PRIMARY KEY (tenant_id, comment_id, user_id);

ALTER TABLE ONLY public.task_comment_revisions
    ADD CONSTRAINT task_comment_revisions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.task_followers
    ADD CONSTRAINT task_followers_pkey PRIMARY KEY (tenant_id, task_id, user_id);

ALTER TABLE ONLY public.task_former_assignees
    ADD CONSTRAINT task_former_assignees_pkey PRIMARY KEY (tenant_id, task_id, user_id);

ALTER TABLE ONLY public.task_label_links
    ADD CONSTRAINT task_label_links_pkey PRIMARY KEY (tenant_id, task_id, label_id);

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_tenant_id_division_id_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.task_reviewers
    ADD CONSTRAINT task_reviewers_pkey PRIMARY KEY (tenant_id, task_id, user_id);

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_user_id_task_id_key UNIQUE (tenant_id, user_id, task_id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_division_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_division_number_key UNIQUE (tenant_id, division_id, number);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_pkey PRIMARY KEY (tenant_id, team_id, user_id);

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.tenant_file_usage
    ADD CONSTRAINT tenant_file_usage_pkey PRIMARY KEY (tenant_id);

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_ecopa_organization_id_key UNIQUE (ecopa_organization_id);

ALTER TABLE ONLY public.tenants
    ADD CONSTRAINT tenants_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE public.users
    ADD CONSTRAINT users_email_max_254 CHECK ((char_length(email) <= 254)) NOT VALID;

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_ecopa_sub_key UNIQUE (tenant_id, ecopa_sub);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_tenant_id_id_key UNIQUE (tenant_id, id);

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_tenant_id_user_id_item_type_item_id_key UNIQUE (tenant_id, user_id, item_type, item_id);

CREATE INDEX audit_events_actor_idx ON public.audit_events USING btree (tenant_id, actor_id, created_at DESC, id DESC) WHERE (actor_id IS NOT NULL);

CREATE INDEX audit_events_actor_type_idx ON public.audit_events USING btree (tenant_id, actor_id, entity_type, created_at DESC, id DESC) WHERE (actor_id IS NOT NULL);

CREATE INDEX audit_events_entity_idx ON public.audit_events USING btree (tenant_id, entity_type, entity_id, created_at DESC, id DESC);

CREATE INDEX audit_events_entity_type_idx ON public.audit_events USING btree (tenant_id, entity_type, created_at DESC, id DESC);

CREATE INDEX audit_events_member_user_idx ON public.audit_events USING btree (tenant_id, member_user_id, created_at DESC, id DESC) WHERE (member_user_id IS NOT NULL);

CREATE INDEX audit_events_tenant_created_idx ON public.audit_events USING btree (tenant_id, created_at DESC, id DESC);

CREATE INDEX division_members_user_idx ON public.division_members USING btree (tenant_id, user_id);

CREATE INDEX division_missions_active_idx ON public.division_missions USING btree (tenant_id, division_id, "position", id) WHERE (archived_at IS NULL);

CREATE INDEX divisions_tenant_archived_idx ON public.divisions USING btree (tenant_id, id) WHERE ((archived_at IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX divisions_tenant_created_id_idx ON public.divisions USING btree (tenant_id, created_at, id) WHERE (deleted_at IS NULL);

CREATE INDEX divisions_tenant_name_id_idx ON public.divisions USING btree (tenant_id, name, id) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX divisions_tenant_name_uidx ON public.divisions USING btree (tenant_id, lower(name)) WHERE (deleted_at IS NULL);

CREATE INDEX ecopa_webhook_receipts_received_idx ON public.ecopa_webhook_receipts USING btree (received_at);

CREATE INDEX idempotency_keys_expires_global_idx ON public.idempotency_keys USING btree (expires_at);

CREATE INDEX idempotency_keys_expires_idx ON public.idempotency_keys USING btree (tenant_id, expires_at);

CREATE UNIQUE INDEX knowledge_document_comments_group_uidx ON public.knowledge_document_comments USING btree (tenant_id, item_id, group_id) WHERE (group_id IS NOT NULL);

CREATE INDEX knowledge_document_comments_list_idx ON public.knowledge_document_comments USING btree (tenant_id, item_id, created_at, id);

CREATE INDEX knowledge_document_comments_parent_idx ON public.knowledge_document_comments USING btree (tenant_id, item_id, parent_id) WHERE (parent_id IS NOT NULL);

CREATE INDEX knowledge_items_author_list_idx ON public.knowledge_items USING btree (tenant_id, author_id, updated_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX knowledge_items_division_list_idx ON public.knowledge_items USING btree (tenant_id, division_id, updated_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX knowledge_items_drafts_idx ON public.knowledge_items USING btree (tenant_id, author_id, updated_at DESC, id DESC) WHERE ((deleted_at IS NULL) AND (status = 'draft'::text));

CREATE INDEX knowledge_items_kind_list_idx ON public.knowledge_items USING btree (tenant_id, kind, updated_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX knowledge_items_list_idx ON public.knowledge_items USING btree (tenant_id, updated_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX knowledge_items_open_comments_idx ON public.knowledge_items USING btree (tenant_id, updated_at DESC, id DESC) WHERE ((deleted_at IS NULL) AND (open_comment_count > 0));

CREATE INDEX knowledge_items_search_idx ON public.knowledge_items USING gin (search_vector) WHERE (deleted_at IS NULL);

CREATE INDEX knowledge_recent_opens_user_idx ON public.knowledge_recent_opens USING btree (tenant_id, user_id, opened_at DESC, item_id);

CREATE INDEX knowledge_shares_division_idx ON public.knowledge_shares USING btree (tenant_id, division_id, item_id) WHERE (division_id IS NOT NULL);

CREATE UNIQUE INDEX knowledge_shares_division_uidx ON public.knowledge_shares USING btree (tenant_id, item_id, division_id) WHERE (division_id IS NOT NULL);

CREATE INDEX knowledge_shares_item_idx ON public.knowledge_shares USING btree (tenant_id, item_id);

CREATE INDEX knowledge_shares_team_idx ON public.knowledge_shares USING btree (tenant_id, team_id, item_id) WHERE (team_id IS NOT NULL);

CREATE UNIQUE INDEX knowledge_shares_team_uidx ON public.knowledge_shares USING btree (tenant_id, item_id, team_id) WHERE (team_id IS NOT NULL);

CREATE INDEX kpi_checkin_evidence_checkin_idx ON public.kpi_checkin_evidence USING btree (tenant_id, checkin_id, created_at, id);

CREATE INDEX kpi_checkin_evidence_kpi_idx ON public.kpi_checkin_evidence USING btree (tenant_id, kpi_id);

CREATE INDEX kpi_checkin_feedback_checkin_idx ON public.kpi_checkin_feedback USING btree (tenant_id, checkin_id, created_at, id);

CREATE INDEX kpi_checkin_feedback_kpi_idx ON public.kpi_checkin_feedback USING btree (tenant_id, kpi_id);

CREATE INDEX kpi_former_pics_user_idx ON public.kpi_former_pics USING btree (tenant_id, user_id, kpi_id);

CREATE UNIQUE INDEX kpi_pics_primary_uidx ON public.kpi_pics USING btree (tenant_id, kpi_id) WHERE is_primary;

CREATE INDEX kpi_pics_user_idx ON public.kpi_pics USING btree (tenant_id, user_id, kpi_id);

CREATE INDEX kpis_objective_any_idx ON public.kpis USING btree (tenant_id, objective_id);

CREATE INDEX kpis_objective_idx ON public.kpis USING btree (tenant_id, objective_id, "position") WHERE (deleted_at IS NULL);

CREATE INDEX kpis_pic_idx ON public.kpis USING btree (tenant_id, pic_id) WHERE ((pic_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX my_task_places_task_idx ON public.my_task_places USING btree (tenant_id, task_id);

CREATE INDEX notification_undo_tokens_expires_idx ON public.notification_undo_tokens USING btree (tenant_id, expires_at);

CREATE INDEX notification_undo_tokens_user_idx ON public.notification_undo_tokens USING btree (tenant_id, user_id, expires_at);

CREATE INDEX notifications_active_unread_idx ON public.notifications USING btree (tenant_id, recipient_id, division_id, received_at DESC) WHERE ((read_at IS NULL) AND (archived_at IS NULL));

CREATE INDEX notifications_archived_idx ON public.notifications USING btree (tenant_id, recipient_id, division_id, archived_at DESC, subject_id DESC) WHERE (archived_at IS NOT NULL);

CREATE INDEX notifications_retention_idx ON public.notifications USING btree (tenant_id, created_at);

CREATE INDEX notifications_snoozed_idx ON public.notifications USING btree (tenant_id, snoozed_until) WHERE (snoozed_until IS NOT NULL);

CREATE INDEX notifications_state_idx ON public.notifications USING btree (tenant_id, recipient_id, division_id, archived, received_at DESC, subject_id DESC);

CREATE INDEX notifications_subject_state_idx ON public.notifications USING btree (tenant_id, recipient_id, subject_id, archived, received_at DESC, id DESC);

CREATE INDEX objective_people_user_idx ON public.objective_people USING btree (tenant_id, user_id);

CREATE INDEX objectives_division_list_idx ON public.objectives USING btree (tenant_id, division_id, year DESC, name, id) WHERE (deleted_at IS NULL);

CREATE INDEX objectives_list_idx ON public.objectives USING btree (tenant_id, year DESC, name, id) WHERE (deleted_at IS NULL);

CREATE INDEX objectives_mission_idx ON public.objectives USING btree (tenant_id, mission_id, year) WHERE (deleted_at IS NULL);

CREATE INDEX oidc_login_states_expires_idx ON public.oidc_login_states USING btree (expires_at);

CREATE INDEX oidc_logout_tokens_expires_idx ON public.oidc_logout_tokens USING btree (expires_at);

CREATE INDEX oidc_pending_onboardings_expires_idx ON public.oidc_pending_onboardings USING btree (expires_at);

CREATE INDEX oidc_pending_onboardings_sub_idx ON public.oidc_pending_onboardings USING btree (ecopa_sub) WHERE (used_at IS NULL);

CREATE INDEX personal_score_kpis_division_idx ON public.personal_score_kpis USING btree (tenant_id, division_id, score_id);

CREATE UNIQUE INDEX personal_scores_locked_uidx ON public.personal_scores USING btree (tenant_id, user_id, year) WHERE (unlocked_at IS NULL);

CREATE INDEX platform_audit_events_created_idx ON public.platform_audit_events USING btree (created_at DESC, id DESC);

CREATE INDEX project_people_pic_idx ON public.project_people USING btree (tenant_id, project_id) WHERE is_pic;

CREATE INDEX project_people_user_idx ON public.project_people USING btree (tenant_id, user_id);

CREATE INDEX projects_created_idx ON public.projects USING btree (tenant_id, created_at, id) WHERE (deleted_at IS NULL);

CREATE INDEX projects_deadline_idx ON public.projects USING btree (tenant_id, COALESCE(passed_finish_date, finish_date)) WHERE (deleted_at IS NULL);

CREATE INDEX projects_division_finish_idx ON public.projects USING btree (tenant_id, division_id, finish_date, id) WHERE (deleted_at IS NULL);

CREATE INDEX projects_division_status_idx ON public.projects USING btree (tenant_id, division_id, status) WHERE (deleted_at IS NULL);

CREATE INDEX projects_finish_idx ON public.projects USING btree (tenant_id, finish_date, id) WHERE (deleted_at IS NULL);

CREATE INDEX projects_name_idx ON public.projects USING btree (tenant_id, name, id) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX projects_source_ref_uidx ON public.projects USING btree (tenant_id, source, source_ref) WHERE (source_ref IS NOT NULL);

CREATE INDEX projects_start_idx ON public.projects USING btree (tenant_id, start_date, id) WHERE (deleted_at IS NULL);

CREATE INDEX projects_status_finish_idx ON public.projects USING btree (tenant_id, status, finish_date) WHERE (deleted_at IS NULL);

CREATE INDEX recurring_series_active_idx ON public.recurring_series USING btree (tenant_id, division_id, lower(title), id) WHERE (ended_at IS NULL);

CREATE INDEX recurring_series_kpi_idx ON public.recurring_series USING btree (tenant_id, kpi_id) WHERE ((ended_at IS NULL) AND (kpi_id IS NOT NULL));

CREATE INDEX recurring_series_project_idx ON public.recurring_series USING btree (tenant_id, project_id) WHERE ((ended_at IS NULL) AND (project_id IS NOT NULL));

CREATE INDEX review_reviewers_user_idx ON public.review_reviewers USING btree (tenant_id, user_id, review_id);

CREATE INDEX reviews_decided_by_idx ON public.reviews USING btree (tenant_id, decided_by, division_id, decided_at DESC, id DESC) WHERE (decided_by IS NOT NULL);

CREATE INDEX reviews_pending_division_idx ON public.reviews USING btree (tenant_id, division_id, submitted_at, id) WHERE ((status = 'pending'::text) AND (reviewer_pool = 'supervisors'::text));

CREATE INDEX reviews_pending_pool_idx ON public.reviews USING btree (tenant_id, reviewer_pool, submitted_at, id) WHERE (status = 'pending'::text);

CREATE INDEX reviews_pending_task_pool_idx ON public.reviews USING btree (tenant_id, task_id) WHERE ((status = 'pending'::text) AND (reviewer_pool = 'task_reviewers'::text));

CREATE UNIQUE INDEX reviews_task_pending_uidx ON public.reviews USING btree (tenant_id, task_id) WHERE (status = 'pending'::text);

CREATE INDEX river_job_args_index ON public.river_job USING gin (args);

CREATE INDEX river_job_kind ON public.river_job USING btree (kind);

CREATE INDEX river_job_metadata_index ON public.river_job USING gin (metadata);

CREATE INDEX river_job_prioritized_fetching_index ON public.river_job USING btree (state, queue, priority, scheduled_at, id);

CREATE INDEX river_job_state_and_finalized_at_index ON public.river_job USING btree (state, finalized_at) WHERE (finalized_at IS NOT NULL);

CREATE UNIQUE INDEX river_job_unique_idx ON public.river_job USING btree (unique_key) WHERE ((unique_key IS NOT NULL) AND (unique_states IS NOT NULL) AND public.river_job_state_in_bitmask(unique_states, state));

CREATE INDEX river_notification_created_at_idx ON public.river_notification USING btree (created_at);

CREATE INDEX river_notification_topic_id_idx ON public.river_notification USING btree (topic, id);

CREATE INDEX sessions_expires_at_idx ON public.sessions USING btree (expires_at);

CREATE INDEX sessions_oidc_sid_idx ON public.sessions USING btree (oidc_sid) WHERE (oidc_sid IS NOT NULL);

CREATE INDEX sessions_user_idx ON public.sessions USING btree (tenant_id, user_id);

CREATE INDEX stored_files_kpi_evidence_live_idx ON public.stored_files USING btree (tenant_id, created_at) WHERE ((purpose = 'kpi_evidence'::text) AND (deleted_at IS NULL));

CREATE INDEX stored_files_pending_idx ON public.stored_files USING btree (tenant_id, created_at) WHERE ((status = 'pending'::text) AND (deleted_at IS NULL));

CREATE INDEX stored_files_purge_idx ON public.stored_files USING btree (tenant_id, deleted_at) WHERE ((deleted_at IS NOT NULL) AND (purged_at IS NULL));

CREATE UNIQUE INDEX task_assignees_primary_uidx ON public.task_assignees USING btree (tenant_id, task_id) WHERE is_primary;

CREATE INDEX task_assignees_user_idx ON public.task_assignees USING btree (tenant_id, user_id, task_id);

CREATE INDEX task_attachments_task_idx ON public.task_attachments USING btree (tenant_id, task_id, created_at, id) WHERE (deleted_at IS NULL);

CREATE INDEX task_comment_mentions_user_idx ON public.task_comment_mentions USING btree (tenant_id, user_id);

CREATE INDEX task_comment_revisions_comment_idx ON public.task_comment_revisions USING btree (tenant_id, comment_id, created_at DESC, id DESC);

CREATE INDEX task_comments_task_idx ON public.task_comments USING btree (tenant_id, task_id, created_at, id);

CREATE INDEX task_followers_explicit_idx ON public.task_followers USING btree (tenant_id, task_id) WHERE ((muted_at IS NULL) AND (reason = ANY (ARRAY['manual'::text, 'added'::text])));

CREATE INDEX task_followers_user_task_idx ON public.task_followers USING btree (tenant_id, user_id, task_id);

CREATE INDEX task_former_assignees_user_idx ON public.task_former_assignees USING btree (tenant_id, user_id, task_id);

CREATE INDEX task_label_links_label_idx ON public.task_label_links USING btree (tenant_id, label_id, task_id);

CREATE UNIQUE INDEX task_labels_name_uq ON public.task_labels USING btree (tenant_id, division_id, lower(name));

CREATE INDEX task_reviewers_user_idx ON public.task_reviewers USING btree (tenant_id, user_id, task_id);

CREATE INDEX task_snoozes_task_idx ON public.task_snoozes USING btree (tenant_id, task_id);

CREATE INDEX task_snoozes_until_idx ON public.task_snoozes USING btree (tenant_id, until);

CREATE INDEX task_snoozes_user_division_idx ON public.task_snoozes USING btree (tenant_id, user_id, division_id, until, task_id);

CREATE INDEX tasks_archived_idx ON public.tasks USING btree (tenant_id, board_rank, id) WHERE ((archived_at IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_assignee_closed_idx ON public.tasks USING btree (tenant_id, assignee_id, updated_at DESC, id DESC) WHERE ((deleted_at IS NULL) AND (status = ANY (ARRAY['done'::text, 'rejected'::text])));

CREATE INDEX tasks_assignee_open_idx ON public.tasks USING btree (tenant_id, assignee_id, due_sort, priority_rank, id) WHERE ((deleted_at IS NULL) AND public.task_is_open(status));

CREATE INDEX tasks_board_column_idx ON public.tasks USING btree (tenant_id, board_column_id, board_rank, id) WHERE ((board_column_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_board_division_idx ON public.tasks USING btree (tenant_id, division_id, status, board_rank, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_board_division_rank_idx ON public.tasks USING btree (tenant_id, division_id, board_rank, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_board_project_idx ON public.tasks USING btree (tenant_id, project_id, status, board_rank, id) WHERE ((project_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_board_rank_idx ON public.tasks USING btree (tenant_id, board_rank);

CREATE INDEX tasks_board_status_idx ON public.tasks USING btree (tenant_id, status, board_rank, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_completed_idx ON public.tasks USING btree (tenant_id, assignee_id, completed_at) WHERE ((completed_at IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_division_completed_idx ON public.tasks USING btree (tenant_id, division_id, completed_at) INCLUDE (assignee_id) WHERE ((completed_at IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_division_created_idx ON public.tasks USING btree (tenant_id, division_id, created_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_due_idx ON public.tasks USING btree (tenant_id, division_id, due_sort, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_priority_idx ON public.tasks USING btree (tenant_id, division_id, priority_rank, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_status_idx ON public.tasks USING btree (tenant_id, division_id, status, due_date) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_status_rank_idx ON public.tasks USING btree (tenant_id, division_id, public.task_status_rank(status), id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_title_idx ON public.tasks USING btree (tenant_id, division_id, lower(title), id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_division_updated_idx ON public.tasks USING btree (tenant_id, division_id, updated_at DESC, id DESC) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_due_idx ON public.tasks USING btree (tenant_id, due_sort, id) WHERE (deleted_at IS NULL);

CREATE INDEX tasks_due_open_idx ON public.tasks USING btree (tenant_id, due_date, id) WHERE ((deleted_at IS NULL) AND (due_date IS NOT NULL) AND public.task_is_open(status));

CREATE INDEX tasks_kpi_idx ON public.tasks USING btree (tenant_id, kpi_id, status) WHERE ((kpi_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_kpi_position_idx ON public.tasks USING btree (tenant_id, kpi_id, "position", id) WHERE ((kpi_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE INDEX tasks_parent_idx ON public.tasks USING btree (tenant_id, parent_task_id) WHERE (parent_task_id IS NOT NULL);

CREATE INDEX tasks_project_idx ON public.tasks USING btree (tenant_id, project_id, "position", id) WHERE ((project_id IS NOT NULL) AND (deleted_at IS NULL));

CREATE UNIQUE INDEX tasks_series_occurrence_uidx ON public.tasks USING btree (tenant_id, recurring_series_id, occurrence_date) WHERE (recurring_series_id IS NOT NULL);

CREATE INDEX tasks_title_search_idx ON public.tasks USING gin (to_tsvector('simple'::regconfig, title)) WHERE (deleted_at IS NULL);

CREATE INDEX team_members_division_user_idx ON public.team_members USING btree (tenant_id, division_id, user_id);

CREATE INDEX team_members_user_idx ON public.team_members USING btree (tenant_id, user_id);

CREATE INDEX teams_division_idx ON public.teams USING btree (tenant_id, division_id) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX teams_division_name_uidx ON public.teams USING btree (tenant_id, division_id, lower(name)) WHERE (deleted_at IS NULL);

CREATE INDEX teams_tenant_created_id_idx ON public.teams USING btree (tenant_id, created_at, id) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX teams_tenant_division_id_uidx ON public.teams USING btree (tenant_id, division_id, id);

CREATE INDEX teams_tenant_name_id_idx ON public.teams USING btree (tenant_id, name, id) WHERE (deleted_at IS NULL);

CREATE UNIQUE INDEX time_entries_one_active_uidx ON public.time_entries USING btree (tenant_id, user_id) WHERE (ended_at IS NULL);

CREATE INDEX time_entries_task_idx ON public.time_entries USING btree (tenant_id, task_id);

CREATE INDEX time_entries_user_started_idx ON public.time_entries USING btree (tenant_id, user_id, started_at DESC, id DESC);

CREATE INDEX time_entries_user_task_started_idx ON public.time_entries USING btree (tenant_id, user_id, task_id, started_at DESC, id DESC);

CREATE INDEX users_ecopa_sub_idx ON public.users USING btree (ecopa_sub) WHERE (ecopa_sub IS NOT NULL);

CREATE UNIQUE INDEX users_local_email_uq ON public.users USING btree (tenant_id, email) WHERE (ecopa_sub IS NULL);

CREATE INDEX users_tenant_ecopa_idx ON public.users USING btree (tenant_id, id) WHERE (ecopa_sub IS NOT NULL);

CREATE INDEX users_tenant_email_idx ON public.users USING btree (tenant_id, email);

CREATE INDEX users_tenant_name_idx ON public.users USING btree (tenant_id, display_name, id);

CREATE INDEX users_tenant_tenant_role_idx ON public.users USING btree (tenant_id, tenant_role) WHERE ((deactivated_at IS NULL) AND (tenant_role IS NOT NULL));

CREATE INDEX work_pins_user_division_idx ON public.work_pins USING btree (tenant_id, user_id, division_id, "position");

CREATE TRIGGER audit_events_append_only BEFORE DELETE OR UPDATE ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON public.audit_events FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER division_members_signal_lost_access AFTER DELETE ON public.division_members FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_lost_access();

CREATE TRIGGER division_missions_set_updated_at BEFORE UPDATE ON public.division_missions FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER divisions_set_updated_at BEFORE UPDATE ON public.divisions FOR EACH ROW WHEN (((to_jsonb(old.*) - '{task_counter,updated_at}'::text[]) IS DISTINCT FROM (to_jsonb(new.*) - '{task_counter,updated_at}'::text[]))) EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER knowledge_document_comments_signal_delete AFTER DELETE ON public.knowledge_document_comments REFERENCING OLD TABLE AS changed_comments FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_knowledge_comments();

CREATE TRIGGER knowledge_document_comments_signal_insert AFTER INSERT ON public.knowledge_document_comments REFERENCING NEW TABLE AS changed_comments FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_knowledge_comments();

CREATE TRIGGER knowledge_document_comments_signal_update AFTER UPDATE ON public.knowledge_document_comments REFERENCING NEW TABLE AS changed_comments FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_knowledge_comments();

CREATE TRIGGER knowledge_documents_set_updated_at BEFORE UPDATE ON public.knowledge_documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER knowledge_items_set_updated_at BEFORE UPDATE ON public.knowledge_items FOR EACH ROW WHEN (((old.version <> new.version) OR (old.open_comment_count = new.open_comment_count))) EXECUTE FUNCTION public.set_updated_at();

CREATE CONSTRAINT TRIGGER knowledge_items_signal_insert AFTER INSERT ON public.knowledge_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_knowledge_change();

CREATE CONSTRAINT TRIGGER knowledge_items_signal_update AFTER UPDATE ON public.knowledge_items DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.version IS DISTINCT FROM new.version) OR (old.status IS DISTINCT FROM new.status) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))) EXECUTE FUNCTION public.palemo_signal_knowledge_change();

CREATE CONSTRAINT TRIGGER knowledge_shares_signal_unshared AFTER DELETE ON public.knowledge_shares DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_knowledge_unshared();

CREATE TRIGGER kpi_checkin_evidence_release_file AFTER DELETE ON public.kpi_checkin_evidence FOR EACH ROW WHEN ((old.file_id IS NOT NULL)) EXECUTE FUNCTION public.kpi_checkin_evidence_release_file();

CREATE TRIGGER kpi_checkins_set_updated_at BEFORE UPDATE ON public.kpi_checkins FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER kpi_pics_end_former AFTER INSERT ON public.kpi_pics FOR EACH ROW EXECUTE FUNCTION public.kpi_pics_end_former();

CREATE TRIGGER kpis_set_updated_at BEFORE UPDATE ON public.kpis FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER kpis_sync_primary_pic AFTER INSERT OR UPDATE OF pic_id ON public.kpis FOR EACH ROW EXECUTE FUNCTION public.kpi_pics_sync_primary();

CREATE TRIGGER notifications_signal_delete AFTER DELETE ON public.notifications REFERENCING OLD TABLE AS changed_notifications FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_inbox();

CREATE TRIGGER notifications_signal_insert AFTER INSERT ON public.notifications REFERENCING NEW TABLE AS changed_notifications FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_inbox_arrival();

CREATE TRIGGER notifications_signal_update AFTER UPDATE ON public.notifications REFERENCING NEW TABLE AS changed_notifications FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_inbox();

CREATE TRIGGER objectives_set_updated_at BEFORE UPDATE ON public.objectives FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER personal_scores_guard_self_set BEFORE INSERT ON public.personal_scores FOR EACH ROW WHEN ((new.set_by = new.user_id)) EXECUTE FUNCTION public.personal_scores_guard_self_set();

CREATE TRIGGER platform_audit_events_append_only BEFORE DELETE OR UPDATE ON public.platform_audit_events FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER platform_audit_events_no_truncate BEFORE TRUNCATE ON public.platform_audit_events FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER project_board_columns_set_updated_at BEFORE UPDATE ON public.project_board_columns FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER project_board_columns_signal_change AFTER INSERT OR DELETE OR UPDATE ON public.project_board_columns FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_board_row();

CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON public.projects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER projects_track_finish_date BEFORE INSERT OR UPDATE OF finish_date, finish_date_set_on, passed_finish_date ON public.projects FOR EACH ROW EXECUTE FUNCTION public.projects_track_finish_date();

CREATE TRIGGER recurring_series_set_updated_at BEFORE UPDATE ON public.recurring_series FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER review_reviewers_append_only BEFORE DELETE OR UPDATE ON public.review_reviewers FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER review_reviewers_no_truncate BEFORE TRUNCATE ON public.review_reviewers FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER reviews_guard_update BEFORE UPDATE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.reviews_guard_update();

CREATE TRIGGER reviews_no_delete BEFORE DELETE ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER reviews_no_truncate BEFORE TRUNCATE ON public.reviews FOR EACH STATEMENT EXECUTE FUNCTION public.forbid_mutation();

CREATE TRIGGER sessions_signal_revoked AFTER UPDATE OF revoked_at ON public.sessions FOR EACH ROW WHEN (((old.revoked_at IS NULL) AND (new.revoked_at IS NOT NULL))) EXECUTE FUNCTION public.palemo_signal_session_revoked();

CREATE TRIGGER stored_files_release_usage AFTER UPDATE OF deleted_at ON public.stored_files FOR EACH ROW WHEN (((old.deleted_at IS NULL) AND (new.deleted_at IS NOT NULL))) EXECUTE FUNCTION public.stored_files_release_usage();

CREATE TRIGGER task_assignees_end_former AFTER INSERT ON public.task_assignees FOR EACH ROW EXECUTE FUNCTION public.task_assignees_end_former();

CREATE CONSTRAINT TRIGGER task_assignees_end_my_place AFTER DELETE ON public.task_assignees DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.task_assignees_end_my_place();

CREATE TRIGGER task_assignees_follow_pic AFTER INSERT ON public.task_assignees FOR EACH ROW EXECUTE FUNCTION public.task_followers_follow_row('pic');

CREATE TRIGGER task_assignees_signal_change AFTER INSERT OR DELETE OR UPDATE ON public.task_assignees FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('task');

CREATE TRIGGER task_attachments_signal_change AFTER INSERT OR UPDATE ON public.task_attachments FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('attachment');

CREATE TRIGGER task_comments_set_updated_at BEFORE UPDATE ON public.task_comments FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER task_comments_signal_change AFTER INSERT OR UPDATE ON public.task_comments FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('comment');

CREATE TRIGGER task_label_links_signal_change AFTER INSERT OR DELETE OR UPDATE ON public.task_label_links FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('task');

CREATE TRIGGER task_labels_set_updated_at BEFORE UPDATE ON public.task_labels FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER task_reviewers_follow_reviewer AFTER INSERT ON public.task_reviewers FOR EACH ROW EXECUTE FUNCTION public.task_followers_follow_row('reviewer');

CREATE TRIGGER task_reviewers_signal_change AFTER INSERT OR DELETE OR UPDATE ON public.task_reviewers FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('task');

CREATE TRIGGER task_snoozes_signal_delete AFTER DELETE ON public.task_snoozes REFERENCING OLD TABLE AS changed_snoozes FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_snooze();

CREATE TRIGGER task_snoozes_signal_insert AFTER INSERT ON public.task_snoozes REFERENCING NEW TABLE AS changed_snoozes FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_snooze();

CREATE TRIGGER task_snoozes_signal_update AFTER UPDATE ON public.task_snoozes REFERENCING NEW TABLE AS changed_snoozes FOR EACH STATEMENT EXECUTE FUNCTION public.palemo_signal_snooze();

CREATE TRIGGER tasks_board_placement_follow_status BEFORE UPDATE OF status, project_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_board_placement_follow_status();

CREATE TRIGGER tasks_follow_creator AFTER INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_followers_follow_row('creator');

CREATE TRIGGER tasks_parent_one_level BEFORE INSERT OR UPDATE OF parent_task_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_parent_one_level();

CREATE TRIGGER tasks_set_board_rank BEFORE INSERT ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.tasks_default_board_rank();

CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER tasks_signal_change AFTER INSERT OR DELETE OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_task_row('task');

CREATE TRIGGER tasks_signal_former_parent AFTER UPDATE OF parent_task_id ON public.tasks FOR EACH ROW WHEN (((old.parent_task_id IS NOT NULL) AND (old.parent_task_id IS DISTINCT FROM new.parent_task_id))) EXECUTE FUNCTION public.palemo_signal_former_parent();

CREATE TRIGGER tasks_signal_inbox AFTER UPDATE OF deleted_at ON public.tasks FOR EACH ROW WHEN ((old.deleted_at IS DISTINCT FROM new.deleted_at)) EXECUTE FUNCTION public.palemo_signal_inbox_of_task();

CREATE TRIGGER tasks_sync_primary_assignee AFTER INSERT OR UPDATE OF assignee_id ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.task_assignees_sync_primary();

CREATE CONSTRAINT TRIGGER team_members_signal_left_team AFTER DELETE ON public.team_members DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.palemo_signal_left_team();

CREATE TRIGGER teams_set_updated_at BEFORE UPDATE ON public.teams FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER tenants_set_updated_at BEFORE UPDATE ON public.tenants FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER time_entries_guard_update BEFORE UPDATE ON public.time_entries FOR EACH ROW EXECUTE FUNCTION public.time_entries_guard_update();

CREATE TRIGGER users_lock_score_setters_insert BEFORE INSERT ON public.users FOR EACH ROW WHEN ((new.tenant_role IS NOT NULL)) EXECUTE FUNCTION public.users_lock_score_setters();

CREATE TRIGGER users_lock_score_setters_update BEFORE UPDATE OF tenant_role, deactivated_at, identity_status, app_access_status ON public.users FOR EACH ROW WHEN ((((old.tenant_role IS NOT NULL) OR (new.tenant_role IS NOT NULL)) AND ((old.tenant_role, old.deactivated_at, old.identity_status, old.app_access_status) IS DISTINCT FROM (new.tenant_role, new.deactivated_at, new.identity_status, new.app_access_status)))) EXECUTE FUNCTION public.users_lock_score_setters();

CREATE TRIGGER users_set_updated_at BEFORE UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_tenant_id_actor_id_fkey FOREIGN KEY (tenant_id, actor_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.division_members
    ADD CONSTRAINT division_members_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.division_members
    ADD CONSTRAINT division_members_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.division_members
    ADD CONSTRAINT division_members_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.division_members
    ADD CONSTRAINT division_members_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.division_missions
    ADD CONSTRAINT division_missions_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.division_missions
    ADD CONSTRAINT division_missions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.divisions
    ADD CONSTRAINT divisions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.ecopa_webhook_receipts
    ADD CONSTRAINT ecopa_webhook_receipts_tenant_id_fkey FOREIGN KEY (target_tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_tenant_id_actor_id_fkey FOREIGN KEY (tenant_id, actor_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.idempotency_keys
    ADD CONSTRAINT idempotency_keys_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_author_id_fkey FOREIGN KEY (tenant_id, author_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_item_id_parent_id_fkey FOREIGN KEY (tenant_id, item_id, parent_id) REFERENCES public.knowledge_document_comments(tenant_id, item_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_document_comments
    ADD CONSTRAINT knowledge_document_comments_tenant_id_resolved_by_fkey FOREIGN KEY (tenant_id, resolved_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_document_media
    ADD CONSTRAINT knowledge_document_media_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_original_version_fkey FOREIGN KEY (tenant_id, item_id, original_version_id) REFERENCES public.knowledge_document_versions(tenant_id, item_id, id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_document_versions
    ADD CONSTRAINT knowledge_document_versions_tenant_id_item_id_restored_fro_fkey FOREIGN KEY (tenant_id, item_id, restored_from_version_id) REFERENCES public.knowledge_document_versions(tenant_id, item_id, id);

ALTER TABLE ONLY public.knowledge_document_working
    ADD CONSTRAINT knowledge_document_working_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_document_working
    ADD CONSTRAINT knowledge_document_working_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_document_working
    ADD CONSTRAINT knowledge_document_working_tenant_id_updated_by_fkey FOREIGN KEY (tenant_id, updated_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_current_version_fkey FOREIGN KEY (tenant_id, item_id, current_version_id) REFERENCES public.knowledge_document_versions(tenant_id, item_id, id);

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_documents
    ADD CONSTRAINT knowledge_documents_tenant_id_updated_by_fkey FOREIGN KEY (tenant_id, updated_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_items
    ADD CONSTRAINT knowledge_items_tenant_id_author_id_fkey FOREIGN KEY (tenant_id, author_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.knowledge_items
    ADD CONSTRAINT knowledge_items_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.knowledge_items
    ADD CONSTRAINT knowledge_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_recent_opens
    ADD CONSTRAINT knowledge_recent_opens_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_recent_opens
    ADD CONSTRAINT knowledge_recent_opens_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_recent_opens
    ADD CONSTRAINT knowledge_recent_opens_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_tenant_id_item_id_fkey FOREIGN KEY (tenant_id, item_id) REFERENCES public.knowledge_items(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.knowledge_shares
    ADD CONSTRAINT knowledge_shares_tenant_id_team_id_fkey FOREIGN KEY (tenant_id, team_id) REFERENCES public.teams(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_checkin_id_fkey FOREIGN KEY (tenant_id, checkin_id) REFERENCES public.kpi_checkins(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_file_id_fkey FOREIGN KEY (tenant_id, file_id) REFERENCES public.stored_files(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_knowledge_id_fkey FOREIGN KEY (tenant_id, knowledge_id) REFERENCES public.knowledge_items(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_evidence
    ADD CONSTRAINT kpi_checkin_evidence_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_tenant_id_checkin_id_fkey FOREIGN KEY (tenant_id, checkin_id) REFERENCES public.kpi_checkins(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpi_checkin_feedback
    ADD CONSTRAINT kpi_checkin_feedback_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.kpi_checkins
    ADD CONSTRAINT kpi_checkins_tenant_id_updated_by_fkey FOREIGN KEY (tenant_id, updated_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_former_pics
    ADD CONSTRAINT kpi_former_pics_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpi_former_pics
    ADD CONSTRAINT kpi_former_pics_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.kpi_former_pics
    ADD CONSTRAINT kpi_former_pics_tenant_id_removed_by_fkey FOREIGN KEY (tenant_id, removed_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_former_pics
    ADD CONSTRAINT kpi_former_pics_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpi_pics
    ADD CONSTRAINT kpi_pics_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpi_pics
    ADD CONSTRAINT kpi_pics_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.kpi_pics
    ADD CONSTRAINT kpi_pics_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_division_id_objective_id_fkey FOREIGN KEY (tenant_id, division_id, objective_id) REFERENCES public.objectives(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.kpis
    ADD CONSTRAINT kpis_tenant_id_pic_id_fkey FOREIGN KEY (tenant_id, pic_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.my_task_places
    ADD CONSTRAINT my_task_places_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.my_task_places
    ADD CONSTRAINT my_task_places_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.my_task_places
    ADD CONSTRAINT my_task_places_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notification_undo_tokens
    ADD CONSTRAINT notification_undo_tokens_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notification_undo_tokens
    ADD CONSTRAINT notification_undo_tokens_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.notification_undo_tokens
    ADD CONSTRAINT notification_undo_tokens_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_division_fk FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_kpi_division_fk FOREIGN KEY (tenant_id, division_id, kpi_id) REFERENCES public.kpis(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_kpi_fk FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_task_division_fk FOREIGN KEY (tenant_id, division_id, task_id) REFERENCES public.tasks(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_actor_id_fkey FOREIGN KEY (tenant_id, actor_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_recipient_id_fkey FOREIGN KEY (tenant_id, recipient_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.objective_people
    ADD CONSTRAINT objective_people_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.objective_people
    ADD CONSTRAINT objective_people_tenant_id_objective_id_fkey FOREIGN KEY (tenant_id, objective_id) REFERENCES public.objectives(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.objective_people
    ADD CONSTRAINT objective_people_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_mission_fk FOREIGN KEY (tenant_id, division_id, mission_id) REFERENCES public.division_missions(tenant_id, division_id, id);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.objectives
    ADD CONSTRAINT objectives_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.oidc_pending_onboardings
    ADD CONSTRAINT oidc_pending_onboardings_tenant_id_fkey FOREIGN KEY (result_tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.oidc_pending_onboardings
    ADD CONSTRAINT oidc_pending_onboardings_tenant_id_user_id_fkey FOREIGN KEY (result_tenant_id, result_user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_checked_by_fkey FOREIGN KEY (tenant_id, checked_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.personal_score_checks
    ADD CONSTRAINT personal_score_checks_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.personal_score_kpis
    ADD CONSTRAINT personal_score_kpis_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.personal_score_kpis
    ADD CONSTRAINT personal_score_kpis_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.personal_score_kpis
    ADD CONSTRAINT personal_score_kpis_tenant_id_kpi_id_fkey FOREIGN KEY (tenant_id, kpi_id) REFERENCES public.kpis(tenant_id, id);

ALTER TABLE ONLY public.personal_score_kpis
    ADD CONSTRAINT personal_score_kpis_tenant_id_score_id_fkey FOREIGN KEY (tenant_id, score_id) REFERENCES public.personal_scores(tenant_id, id);

ALTER TABLE ONLY public.personal_score_projects
    ADD CONSTRAINT personal_score_projects_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.personal_score_projects
    ADD CONSTRAINT personal_score_projects_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.personal_score_projects
    ADD CONSTRAINT personal_score_projects_tenant_id_project_id_fkey FOREIGN KEY (tenant_id, project_id) REFERENCES public.projects(tenant_id, id);

ALTER TABLE ONLY public.personal_score_projects
    ADD CONSTRAINT personal_score_projects_tenant_id_score_id_fkey FOREIGN KEY (tenant_id, score_id) REFERENCES public.personal_scores(tenant_id, id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_tenant_id_set_by_fkey FOREIGN KEY (tenant_id, set_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_tenant_id_unlocked_by_fkey FOREIGN KEY (tenant_id, unlocked_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.personal_scores
    ADD CONSTRAINT personal_scores_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.platform_audit_events
    ADD CONSTRAINT platform_audit_events_actor_tenant_id_actor_id_fkey FOREIGN KEY (actor_tenant_id, actor_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.project_board_columns
    ADD CONSTRAINT project_board_columns_tenant_id_project_id_fkey FOREIGN KEY (tenant_id, project_id) REFERENCES public.projects(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_people
    ADD CONSTRAINT project_people_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.project_people
    ADD CONSTRAINT project_people_tenant_id_project_id_fkey FOREIGN KEY (tenant_id, project_id) REFERENCES public.projects(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.project_people
    ADD CONSTRAINT project_people_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_status_changed_by_fk FOREIGN KEY (tenant_id, status_changed_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.projects
    ADD CONSTRAINT projects_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_division_id_kpi_id_fkey FOREIGN KEY (tenant_id, division_id, kpi_id) REFERENCES public.kpis(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_division_id_project_id_fkey FOREIGN KEY (tenant_id, division_id, project_id) REFERENCES public.projects(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_ended_by_fkey FOREIGN KEY (tenant_id, ended_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.recurring_series
    ADD CONSTRAINT recurring_series_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.review_reviewers
    ADD CONSTRAINT review_reviewers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.review_reviewers
    ADD CONSTRAINT review_reviewers_tenant_id_review_id_fkey FOREIGN KEY (tenant_id, review_id) REFERENCES public.reviews(tenant_id, id);

ALTER TABLE ONLY public.review_reviewers
    ADD CONSTRAINT review_reviewers_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_task_division_fkey FOREIGN KEY (tenant_id, division_id, task_id) REFERENCES public.tasks(tenant_id, division_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_assignee_id_fkey FOREIGN KEY (tenant_id, assignee_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_decided_by_fkey FOREIGN KEY (tenant_id, decided_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_submitted_by_fkey FOREIGN KEY (tenant_id, submitted_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_tenant_id_deleted_by_fkey FOREIGN KEY (tenant_id, deleted_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.stored_files
    ADD CONSTRAINT stored_files_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_assignees
    ADD CONSTRAINT task_assignees_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_deleted_by_fkey FOREIGN KEY (tenant_id, deleted_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_id_fkey FOREIGN KEY (tenant_id, id) REFERENCES public.stored_files(tenant_id, id);

ALTER TABLE ONLY public.task_attachments
    ADD CONSTRAINT task_attachments_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_comment_mentions
    ADD CONSTRAINT task_comment_mentions_tenant_id_comment_id_fkey FOREIGN KEY (tenant_id, comment_id) REFERENCES public.task_comments(tenant_id, id);

ALTER TABLE ONLY public.task_comment_mentions
    ADD CONSTRAINT task_comment_mentions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_comment_mentions
    ADD CONSTRAINT task_comment_mentions_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_comment_revisions
    ADD CONSTRAINT task_comment_revisions_tenant_id_comment_id_fkey FOREIGN KEY (tenant_id, comment_id) REFERENCES public.task_comments(tenant_id, id);

ALTER TABLE ONLY public.task_comment_revisions
    ADD CONSTRAINT task_comment_revisions_tenant_id_edited_by_fkey FOREIGN KEY (tenant_id, edited_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_comment_revisions
    ADD CONSTRAINT task_comment_revisions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_tenant_id_author_id_fkey FOREIGN KEY (tenant_id, author_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_tenant_id_deleted_by_fkey FOREIGN KEY (tenant_id, deleted_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_comments
    ADD CONSTRAINT task_comments_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_followers
    ADD CONSTRAINT task_followers_added_by_fk FOREIGN KEY (tenant_id, added_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_followers
    ADD CONSTRAINT task_followers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_followers
    ADD CONSTRAINT task_followers_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_followers
    ADD CONSTRAINT task_followers_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_former_assignees
    ADD CONSTRAINT task_former_assignees_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_former_assignees
    ADD CONSTRAINT task_former_assignees_tenant_id_removed_by_fkey FOREIGN KEY (tenant_id, removed_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_former_assignees
    ADD CONSTRAINT task_former_assignees_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_former_assignees
    ADD CONSTRAINT task_former_assignees_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_label_links
    ADD CONSTRAINT task_label_links_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_label_links
    ADD CONSTRAINT task_label_links_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_label_links
    ADD CONSTRAINT task_label_links_tenant_id_label_id_fkey FOREIGN KEY (tenant_id, label_id) REFERENCES public.task_labels(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_label_links
    ADD CONSTRAINT task_label_links_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.task_labels
    ADD CONSTRAINT task_labels_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_reviewers
    ADD CONSTRAINT task_reviewers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_reviewers
    ADD CONSTRAINT task_reviewers_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.task_reviewers
    ADD CONSTRAINT task_reviewers_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_division_id_task_id_fkey FOREIGN KEY (tenant_id, division_id, task_id) REFERENCES public.tasks(tenant_id, division_id, id) ON UPDATE CASCADE ON DELETE CASCADE;

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.task_snoozes
    ADD CONSTRAINT task_snoozes_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_archived_by_fk FOREIGN KEY (tenant_id, archived_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_board_column_fk FOREIGN KEY (tenant_id, project_id, board_column_id) REFERENCES public.project_board_columns(tenant_id, project_id, id) ON DELETE SET NULL (board_column_id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_parent_fk FOREIGN KEY (tenant_id, division_id, parent_task_id) REFERENCES public.tasks(tenant_id, division_id, id) ON DELETE SET NULL (parent_task_id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_recurring_series_fk FOREIGN KEY (tenant_id, recurring_series_id) REFERENCES public.recurring_series(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_review_required_by_fkey FOREIGN KEY (tenant_id, review_required_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_assignee_id_fkey FOREIGN KEY (tenant_id, assignee_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_created_by_fkey FOREIGN KEY (tenant_id, created_by) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_division_id_kpi_id_fkey FOREIGN KEY (tenant_id, division_id, kpi_id) REFERENCES public.kpis(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_division_id_project_id_fkey FOREIGN KEY (tenant_id, division_id, project_id) REFERENCES public.projects(tenant_id, division_id, id) ON UPDATE CASCADE;

ALTER TABLE ONLY public.tasks
    ADD CONSTRAINT tasks_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_division_member_fk FOREIGN KEY (tenant_id, division_id, user_id) REFERENCES public.division_members(tenant_id, division_id, user_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_team_division_fk FOREIGN KEY (tenant_id, division_id, team_id) REFERENCES public.teams(tenant_id, division_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_tenant_id_team_id_fkey FOREIGN KEY (tenant_id, team_id) REFERENCES public.teams(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.team_members
    ADD CONSTRAINT team_members_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id);

ALTER TABLE ONLY public.teams
    ADD CONSTRAINT teams_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.tenant_file_usage
    ADD CONSTRAINT tenant_file_usage_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_tenant_id_task_id_fkey FOREIGN KEY (tenant_id, task_id) REFERENCES public.tasks(tenant_id, id);

ALTER TABLE ONLY public.time_entries
    ADD CONSTRAINT time_entries_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_active_division_fk FOREIGN KEY (tenant_id, active_division_id) REFERENCES public.divisions(tenant_id, id) ON DELETE SET NULL (active_division_id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_tenant_id_division_id_fkey FOREIGN KEY (tenant_id, division_id) REFERENCES public.divisions(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES public.tenants(id);

ALTER TABLE ONLY public.work_pins
    ADD CONSTRAINT work_pins_tenant_id_user_id_fkey FOREIGN KEY (tenant_id, user_id) REFERENCES public.users(tenant_id, id) ON DELETE CASCADE;

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.division_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.division_missions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.divisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_document_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_document_media ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_document_versions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_document_working ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_recent_opens ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.knowledge_shares ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpi_checkin_evidence ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpi_checkin_feedback ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpi_checkins ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpi_former_pics ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpi_pics ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.kpis ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.my_task_places ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notification_undo_tokens ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.objective_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.objectives ENABLE ROW LEVEL SECURITY;

CREATE POLICY owner_definer_lookup ON public.tenants FOR SELECT TO palemo_owner USING (true);

CREATE POLICY owner_definer_lookup ON public.users FOR SELECT TO palemo_owner USING (true);

CREATE POLICY owner_definer_search ON public.knowledge_items FOR SELECT TO palemo_owner USING (true);

CREATE POLICY owner_definer_search ON public.tasks FOR SELECT TO palemo_owner USING (true);

CREATE POLICY owner_purge_expired_delete ON public.idempotency_keys FOR DELETE TO palemo_owner USING ((expires_at < now()));

CREATE POLICY owner_purge_expired_select ON public.idempotency_keys FOR SELECT TO palemo_owner USING ((expires_at < now()));

ALTER TABLE public.personal_score_checks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.personal_score_kpis ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.personal_score_projects ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.personal_scores ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.project_board_columns ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.project_people ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.recurring_series ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.review_reviewers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stored_files ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_assignees ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_comment_mentions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_comment_revisions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_followers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_former_assignees ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_label_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_labels ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_reviewers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.task_snoozes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.tenant_file_usage ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON public.audit_events USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.division_members USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.division_missions USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.divisions USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.idempotency_keys USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_document_comments USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_document_media USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_document_versions USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_document_working USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_documents USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_items USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_recent_opens USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.knowledge_shares USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpi_checkin_evidence USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpi_checkin_feedback USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpi_checkins USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpi_former_pics USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpi_pics USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.kpis USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.my_task_places USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.notification_undo_tokens USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.notifications USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.objective_people USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.objectives USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.personal_score_checks USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.personal_score_kpis USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.personal_score_projects USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.personal_scores USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.project_board_columns USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.project_people USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.projects USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.recurring_series USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.review_reviewers USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.reviews USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.stored_files USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_assignees USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_attachments USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_comment_mentions USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_comment_revisions USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_comments USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_followers USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_former_assignees USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_label_links USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_labels USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_reviewers USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.task_snoozes USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.tasks USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.team_members USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.teams USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.tenant_file_usage USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.tenants USING ((id = public.app_current_tenant_id())) WITH CHECK ((id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.time_entries USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.users USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

CREATE POLICY tenant_isolation ON public.work_pins USING ((tenant_id = public.app_current_tenant_id())) WITH CHECK ((tenant_id = public.app_current_tenant_id()));

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.time_entries ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.work_pins ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO palemo_app;

REVOKE ALL ON FUNCTION public.app_current_tenant_id() FROM PUBLIC;
GRANT ALL ON FUNCTION public.app_current_tenant_id() TO palemo_app;

REVOKE ALL ON FUNCTION public.app_prefix_tsquery(p_query text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.app_prefix_tsquery(p_query text) TO palemo_app;

REVOKE ALL ON FUNCTION public.audit_purge_expired(p_tenant uuid, p_batch integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.audit_purge_expired(p_tenant uuid, p_batch integer) TO palemo_app;

REVOKE ALL ON FUNCTION public.auth_ecopa_user_refs_by_sub(p_sub text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.auth_ecopa_user_refs_by_sub(p_sub text) TO palemo_app;

REVOKE ALL ON FUNCTION public.auth_provision_tenant_for_ecopa_org(p_org_id text, p_tenant_name text, p_sub text, p_email text, p_display_name text, p_platform_admin boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.auth_provision_tenant_for_ecopa_org(p_org_id text, p_tenant_name text, p_sub text, p_email text, p_display_name text, p_platform_admin boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.auth_tenant_id_by_ecopa_org(p_ecopa_organization_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.auth_tenant_id_by_ecopa_org(p_ecopa_organization_id text) TO palemo_app;

REVOKE ALL ON FUNCTION public.forbid_mutation() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.is_only_score_setter(p_tenant_id uuid, p_user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.is_only_score_setter(p_tenant_id uuid, p_user_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.knowledge_search_ids(p_query text, p_cap integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.knowledge_search_ids(p_query text, p_cap integer) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_due(source text, frequency text, year integer, today date, has_due boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_due(source text, frequency text, year integer, today date, has_due boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_due_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_due_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_due_period(frequency text, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_due_period(frequency text, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_due_period_from(frequency text, year integer, today date, tracked_from date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_due_period_from(frequency text, year integer, today date, tracked_from date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_evidence_release_file() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.kpi_checkin_needs(source text, frequency text, year integer, today date, has_due boolean, overdue_have bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_needs(source text, frequency text, year integer, today date, has_due boolean, overdue_have bigint) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_needs_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean, overdue_have bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_needs_from(source text, frequency text, year integer, today date, tracked_from date, has_due boolean, overdue_have bigint) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_overdue(source text, frequency text, year integer, today date, overdue_have bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_overdue(source text, frequency text, year integer, today date, overdue_have bigint) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_overdue_from(source text, frequency text, year integer, today date, tracked_from date, overdue_have bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_overdue_from(source text, frequency text, year integer, today date, tracked_from date, overdue_have bigint) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_checkin_tracked_from(frequency text, year integer, created_on date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_checkin_tracked_from(frequency text, year integer, created_on date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_overdue_before(frequency text, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_overdue_before(frequency text, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_period_end(frequency text, period_start date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_period_end(frequency text, period_start date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_period_months(frequency text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_period_months(frequency text) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_period_start(frequency text, d date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_period_start(frequency text, d date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_periods_before_tracked_from(frequency text, year integer, tracked_from date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_periods_before_tracked_from(frequency text, year integer, tracked_from date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_periods_completed(frequency text, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_periods_completed(frequency text, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_periods_overdue(frequency text, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_periods_overdue(frequency text, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_periods_overdue_from(frequency text, year integer, today date, tracked_from date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.kpi_periods_overdue_from(frequency text, year integer, today date, tracked_from date) TO palemo_app;

REVOKE ALL ON FUNCTION public.kpi_pics_end_former() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.kpi_pics_sync_primary() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.lock_score_setters(p_tenant_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lock_score_setters(p_tenant_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.maint_list_tenants(p_after uuid, p_limit integer, p_linked_only boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.maint_list_tenants(p_after uuid, p_limit integer, p_linked_only boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.maint_purge_expired_idempotency_keys(p_batch integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.maint_purge_expired_idempotency_keys(p_batch integer) TO palemo_app;

REVOKE ALL ON FUNCTION public.palemo_notify_knowledge(p_kind text, p_tenant uuid, p_item uuid, p_divisions uuid[], p_users uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.palemo_notify_knowledge(p_kind text, p_tenant uuid, p_item uuid, p_divisions uuid[], p_users uuid[]) TO palemo_app;

REVOKE ALL ON FUNCTION public.palemo_signal_board_row() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_former_parent() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_inbox() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_inbox_arrival() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_inbox_of_task() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_knowledge(p_kind text, p_tenant uuid, p_item uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.palemo_signal_knowledge(p_kind text, p_tenant uuid, p_item uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.palemo_signal_knowledge_change() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_knowledge_comments() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_knowledge_unshared() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_left_team() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_lost_access() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_session_revoked() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_snooze() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.palemo_signal_task_row() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.personal_scores_guard_self_set() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.progress_kpi_achievement(baseline double precision, target double precision, actual double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_kpi_achievement(baseline double precision, target double precision, actual double precision) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_kpi_checkin_actual(aggregation text, total double precision, mean double precision, latest double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_kpi_checkin_actual(aggregation text, total double precision, mean double precision, latest double precision) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_kpi_monitoring(tracking_only boolean, target double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_kpi_monitoring(tracking_only boolean, target double precision) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_kpi_risk(achievement double precision, year integer, today date, monitoring boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_kpi_risk(achievement double precision, year integer, today date, monitoring boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_kpi_value(source text, done bigint, total bigint, checkin_actual double precision) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_kpi_value(source text, done bigint, total bigint, checkin_actual double precision) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_project_finish_passed(finish_date date, finish_date_set_on date, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_project_finish_passed(finish_date date, finish_date_set_on date, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_project_outcome(status text, finish_date date, passed_finish_date date, completed_on date, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_project_outcome(status text, finish_date date, passed_finish_date date, completed_on date, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_risk(progress double precision, past_end boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_risk(progress double precision, past_end boolean) TO palemo_app;

REVOKE ALL ON FUNCTION public.progress_year_risk(achievement double precision, year integer, today date) FROM PUBLIC;
GRANT ALL ON FUNCTION public.progress_year_risk(achievement double precision, year integer, today date) TO palemo_app;

REVOKE ALL ON FUNCTION public.projects_track_finish_date() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.reviews_guard_update() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.river_job_state_in_bitmask(bitmask bit, state public.river_job_state) FROM PUBLIC;
GRANT ALL ON FUNCTION public.river_job_state_in_bitmask(bitmask bit, state public.river_job_state) TO palemo_app;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.stored_files_release_usage() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.task_assignees_end_former() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.task_assignees_end_my_place() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.task_assignees_sync_primary() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_counts_done(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_counts_open(p_status text, p_parent_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_counts_open(p_status text, p_parent_task_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_counts_total(p_status text, p_parent_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_counts_total(p_status text, p_parent_task_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_earns_project_points(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid, p_parent_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_earns_project_points(p_status text, p_review_required boolean, p_tenant_id uuid, p_task_id uuid, p_parent_task_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_followers_follow_row() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.task_in_due_scope(p_parent_task_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_in_due_scope(p_parent_task_id uuid) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_is_open(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_is_open(p_status text) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_prefix_base(p_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_prefix_base(p_name text) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_search_ids(p_query text, p_cap integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_search_ids(p_query text, p_cap integer) TO palemo_app;

REVOKE ALL ON FUNCTION public.task_status_rank(p_status text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.task_status_rank(p_status text) TO palemo_app;

REVOKE ALL ON FUNCTION public.tasks_board_placement_follow_status() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.tasks_default_board_rank() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.tasks_parent_one_level() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.time_entries_guard_update() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.users_lock_score_setters() FROM PUBLIC;

GRANT SELECT,INSERT ON TABLE public.audit_events TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.division_members TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.division_missions TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.divisions TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.ecopa_config_integration TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.ecopa_integration_state TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.ecopa_webhook_receipts TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.idempotency_keys TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(body) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(edited_at) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(resolved_at) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(resolved_by) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(version) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT UPDATE(passage) ON TABLE public.knowledge_document_comments TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.knowledge_document_media TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.knowledge_document_versions TO palemo_app;

GRANT UPDATE(number) ON TABLE public.knowledge_document_versions TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.knowledge_document_working TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.knowledge_documents TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.knowledge_items TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.knowledge_recent_opens TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.knowledge_shares TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.kpi_checkin_evidence TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.kpi_checkin_feedback TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kpi_checkins TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.kpi_former_pics TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.kpi_pics TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.kpis TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.my_task_places TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notification_undo_tokens TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.notifications TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.objective_people TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.objectives TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.oidc_login_states TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.oidc_logout_tokens TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.oidc_pending_onboardings TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.personal_score_checks TO palemo_app;

GRANT UPDATE(note) ON TABLE public.personal_score_checks TO palemo_app;

GRANT UPDATE(checked_by) ON TABLE public.personal_score_checks TO palemo_app;

GRANT UPDATE(checked_at) ON TABLE public.personal_score_checks TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.personal_score_kpis TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.personal_score_projects TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.personal_scores TO palemo_app;

GRANT UPDATE(unlocked_by) ON TABLE public.personal_scores TO palemo_app;

GRANT UPDATE(unlocked_at) ON TABLE public.personal_scores TO palemo_app;

GRANT UPDATE(unlock_reason) ON TABLE public.personal_scores TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.platform_audit_events TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_board_columns TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.project_people TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.projects TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.recurring_series TO palemo_app;

GRANT SELECT,INSERT ON TABLE public.review_reviewers TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.reviews TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.river_job TO palemo_app;

GRANT SELECT,USAGE ON SEQUENCE public.river_job_id_seq TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.river_leader TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.river_notification TO palemo_app;

GRANT SELECT,USAGE ON SEQUENCE public.river_notification_id_seq TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.river_queue TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.sessions TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.stored_files TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_assignees TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.task_attachments TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.task_comment_mentions TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.task_comment_revisions TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.task_comments TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_followers TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.task_former_assignees TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_label_links TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_labels TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_reviewers TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.task_snoozes TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.tasks TO palemo_app;

GRANT SELECT,INSERT,DELETE ON TABLE public.team_members TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.teams TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.tenant_file_usage TO palemo_app;

GRANT SELECT ON TABLE public.tenants TO palemo_app;

GRANT UPDATE(name) ON TABLE public.tenants TO palemo_app;

GRANT UPDATE(version) ON TABLE public.tenants TO palemo_app;

GRANT UPDATE(timezone) ON TABLE public.tenants TO palemo_app;

GRANT UPDATE(audit_retention_days) ON TABLE public.tenants TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.time_entries TO palemo_app;

GRANT SELECT,INSERT,UPDATE ON TABLE public.users TO palemo_app;

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.work_pins TO palemo_app;

ALTER DEFAULT PRIVILEGES FOR ROLE palemo_owner REVOKE ALL ON FUNCTIONS FROM PUBLIC;

