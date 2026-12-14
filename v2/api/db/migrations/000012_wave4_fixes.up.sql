-- 000012 wave-4 review fixes. (1) Knowledge search under RLS. The @@ operator is not leakproof, so under the
-- tenant_isolation policy palemo_app can never use knowledge_items_search_idx: a search for a rare
-- term walked every readable item. knowledge_search_ids runs the match as the owner (SECURITY
-- DEFINER) where the GIN index is usable, filters the tenant EXPLICITLY with
-- app_current_tenant_id() (unset -> NULL -> no rows) and returns at most p_cap (<= 5000) matching
-- ids. It returns ids only; the caller's list query still applies the tenant filter, RLS and the
-- full knowledge read predicate. When the cap is reached the app falls back to the row filter
-- (a dense term fills a page quickly).
-- Like owner_definer_lookup on tenants (000001), the owner needs its own SELECT-only policy
-- because knowledge_items has FORCE RLS; palemo_app is unaffected (policies are per role).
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

-- Audit view filter actor + entity_type (wave-4 fix): own index so a rare type of a busy actor
-- does not scan the actor's whole history.
CREATE INDEX audit_events_actor_type_idx ON audit_events (tenant_id, actor_id, entity_type, created_at DESC, id DESC)
    WHERE actor_id IS NOT NULL;
