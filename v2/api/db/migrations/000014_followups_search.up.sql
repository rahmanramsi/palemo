CREATE FUNCTION app_prefix_tsquery(p_query text) RETURNS tsquery
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT pg_catalog.string_agg(pg_catalog.quote_literal(l.lexeme) || ':*', ' & ' ORDER BY l.lexeme)::pg_catalog.tsquery
    FROM pg_catalog.unnest(pg_catalog.to_tsvector('pg_catalog.simple'::pg_catalog.regconfig, pg_catalog.left(p_query, 200))) AS l;
$$;

REVOKE ALL ON FUNCTION app_prefix_tsquery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_prefix_tsquery(text) TO palemo_app;

CREATE INDEX tasks_title_search_idx ON tasks USING gin (to_tsvector('simple'::regconfig, title))
    WHERE deleted_at IS NULL;

CREATE POLICY owner_definer_search ON tasks
    FOR SELECT TO palemo_owner
    USING (true);

CREATE FUNCTION task_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT t.id
          FROM public.tasks t
          WHERE t.tenant_id = public.app_current_tenant_id()
            AND t.deleted_at IS NULL
            AND to_tsvector('simple'::regconfig, t.title) @@ public.app_prefix_tsquery(p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;

REVOKE ALL ON FUNCTION task_search_ids(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION task_search_ids(text, integer) TO palemo_app;

CREATE INDEX knowledge_shares_item_idx ON knowledge_shares (tenant_id, item_id);
