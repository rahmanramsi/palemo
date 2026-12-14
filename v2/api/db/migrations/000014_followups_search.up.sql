-- 000014 wave-4 follow-ups (web team): task title search, share-target name search, knowledge
-- share counts.
--
-- (1) app_prefix_tsquery: the shared "case-insensitive word-prefix" rule of listTasks q and
-- listShareTargets q. The query text is tokenized exactly like the indexed text
-- (to_tsvector 'simple': lower-cased words, punctuation separates words) and every lexeme
-- becomes a prefix term, ANDed: 'rep q3' -> 'q3':* & 'rep':*. NULL when the text has no
-- lexeme (NULL @@ -> no match). Pure (no table access); EXECUTE is granted to palemo_app
-- explicitly, like every function the runtime role calls (no reliance on PUBLIC).
CREATE FUNCTION app_prefix_tsquery(p_query text) RETURNS tsquery
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
    SELECT pg_catalog.string_agg(pg_catalog.quote_literal(l.lexeme) || ':*', ' & ' ORDER BY l.lexeme)::pg_catalog.tsquery
    FROM pg_catalog.unnest(pg_catalog.to_tsvector('pg_catalog.simple'::pg_catalog.regconfig, pg_catalog.left(p_query, 200))) AS l;
$$;

REVOKE ALL ON FUNCTION app_prefix_tsquery(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app_prefix_tsquery(text) TO palemo_app;

-- (2) Task title search under RLS. @@ is not leakproof, so palemo_app can never use a GIN
-- index on tasks (same reason as knowledge, 000012). task_search_ids runs the match as the
-- owner (SECURITY DEFINER) where tasks_title_search_idx is usable, filters the tenant
-- EXPLICITLY with app_current_tenant_id() (unset -> NULL -> no rows), skips deleted tasks and
-- returns at most p_cap (<= 5000) ids. Ids only: the caller's list query re-applies the tenant
-- filter, RLS and the full visibility predicate (id = ANY on the keyset query). When the cap
-- is reached the app falls back to the row filter on the normal keyset index walk (a dense
-- term fills pages quickly).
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

-- (3) Knowledge list shares_count: one grouped count per page over the page's item ids. The
-- existing share indexes are partial per target type and lead with the target; this one
-- serves item_id = ANY (and the per-item detail list / cascade delete).
CREATE INDEX knowledge_shares_item_idx ON knowledge_shares (tenant_id, item_id);
