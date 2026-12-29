CREATE POLICY owner_definer_search ON knowledge_items
    FOR SELECT TO palemo_owner
    USING (true);

CREATE FUNCTION knowledge_search_ids(p_query text, p_cap integer) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path = pg_catalog, public, pg_temp
AS $$
    SELECT coalesce(array_agg(x.id), '{}'::uuid[])
    FROM (SELECT k.id
          FROM public.knowledge_items k
          WHERE k.tenant_id = public.app_current_tenant_id()
            AND k.deleted_at IS NULL
            AND k.search_vector @@ websearch_to_tsquery('simple', p_query)
          LIMIT least(greatest(p_cap, 1), 5000)) x;
$$;

REVOKE ALL ON FUNCTION knowledge_search_ids(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION knowledge_search_ids(text, integer) TO palemo_app;

CREATE INDEX audit_events_actor_type_idx ON audit_events (tenant_id, actor_id, entity_type, created_at DESC, id DESC)
    WHERE actor_id IS NOT NULL;
