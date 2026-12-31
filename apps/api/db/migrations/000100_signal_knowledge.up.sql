SET LOCAL lock_timeout = '5s';

CREATE FUNCTION palemo_notify_knowledge(p_kind text, p_tenant uuid, p_item uuid, p_divisions uuid[], p_users uuid[]) RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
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

CREATE FUNCTION palemo_signal_knowledge(p_kind text, p_tenant uuid, p_item uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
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

CREATE FUNCTION palemo_signal_knowledge_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM public.palemo_signal_knowledge('knowledge', NEW.tenant_id, NEW.id);
    RETURN NULL;
END;
$$;

CREATE FUNCTION palemo_signal_knowledge_comments() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM public.palemo_signal_knowledge('knowledge_comment', c.tenant_id, c.item_id)
    FROM (SELECT DISTINCT r.tenant_id, r.item_id FROM changed_comments r) c;
    RETURN NULL;
END;
$$;

CREATE FUNCTION palemo_signal_knowledge_unshared() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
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

CREATE FUNCTION palemo_signal_left_team() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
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

REVOKE ALL ON FUNCTION palemo_notify_knowledge(text, uuid, uuid, uuid[], uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION palemo_signal_knowledge(text, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION palemo_signal_knowledge_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION palemo_signal_knowledge_comments() FROM PUBLIC;
REVOKE ALL ON FUNCTION palemo_signal_knowledge_unshared() FROM PUBLIC;
REVOKE ALL ON FUNCTION palemo_signal_left_team() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION palemo_notify_knowledge(text, uuid, uuid, uuid[], uuid[]) TO palemo_app;
GRANT EXECUTE ON FUNCTION palemo_signal_knowledge(text, uuid, uuid) TO palemo_app;

CREATE CONSTRAINT TRIGGER knowledge_items_signal_insert AFTER INSERT ON knowledge_items
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_knowledge_change();
CREATE CONSTRAINT TRIGGER knowledge_items_signal_update AFTER UPDATE ON knowledge_items
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW WHEN (OLD.version IS DISTINCT FROM NEW.version OR OLD.status IS DISTINCT FROM NEW.status
                       OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at)
    EXECUTE FUNCTION palemo_signal_knowledge_change();

CREATE TRIGGER knowledge_document_comments_signal_insert AFTER INSERT ON knowledge_document_comments
    REFERENCING NEW TABLE AS changed_comments
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_knowledge_comments();
CREATE TRIGGER knowledge_document_comments_signal_update AFTER UPDATE ON knowledge_document_comments
    REFERENCING NEW TABLE AS changed_comments
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_knowledge_comments();
CREATE TRIGGER knowledge_document_comments_signal_delete AFTER DELETE ON knowledge_document_comments
    REFERENCING OLD TABLE AS changed_comments
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_knowledge_comments();

CREATE CONSTRAINT TRIGGER knowledge_shares_signal_unshared AFTER DELETE ON knowledge_shares
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_knowledge_unshared();
CREATE CONSTRAINT TRIGGER team_members_signal_left_team AFTER DELETE ON team_members
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_left_team();
