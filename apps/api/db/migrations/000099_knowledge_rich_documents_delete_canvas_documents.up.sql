SET LOCAL lock_timeout = '5s';

LOCK TABLE knowledge_items, knowledge_documents, knowledge_document_versions, knowledge_document_working,
    knowledge_document_comments, knowledge_document_media IN ACCESS EXCLUSIVE MODE;

ALTER TABLE knowledge_items NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_comments NO FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_media NO FORCE ROW LEVEL SECURITY;

ALTER TABLE knowledge_items DISABLE TRIGGER knowledge_items_set_updated_at;

DO $$
DECLARE
    emptied  bigint;
    versions bigint;
    working  bigint;
    comments bigint;
    media    bigint;
BEGIN
    SELECT count(*) INTO versions FROM knowledge_document_versions;
    SELECT count(*) INTO working FROM knowledge_document_working;
    SELECT count(*) INTO comments FROM knowledge_document_comments;
    SELECT count(*) INTO media FROM knowledge_document_media;
    UPDATE knowledge_items k
    SET document_text = '', open_comment_count = 0, version = k.version + 1
    WHERE k.document_text <> '' OR k.open_comment_count > 0
       OR EXISTS (SELECT 1 FROM knowledge_documents d WHERE d.tenant_id = k.tenant_id AND d.item_id = k.id)
       OR EXISTS (SELECT 1 FROM knowledge_document_versions v WHERE v.tenant_id = k.tenant_id AND v.item_id = k.id)
       OR EXISTS (SELECT 1 FROM knowledge_document_working w WHERE w.tenant_id = k.tenant_id AND w.item_id = k.id)
       OR EXISTS (SELECT 1 FROM knowledge_document_comments c WHERE c.tenant_id = k.tenant_id AND c.item_id = k.id)
       OR EXISTS (SELECT 1 FROM knowledge_document_media m WHERE m.tenant_id = k.tenant_id AND m.item_id = k.id);
    GET DIAGNOSTICS emptied = ROW_COUNT;
    IF emptied + versions + working + comments + media > 0 THEN
        RAISE WARNING 'deleting all canvas content of Knowledge: % version(s), % working copies, % comment(s), % picture(s); % item(s) stay as empty documents with their title, division, shares, pins and evidence links',
            versions, working, comments, media, emptied;
    END IF;
END;
$$;

TRUNCATE knowledge_documents, knowledge_document_versions, knowledge_document_working, knowledge_document_comments,
    knowledge_document_media;

ALTER TABLE knowledge_items ENABLE TRIGGER knowledge_items_set_updated_at;

ALTER TABLE knowledge_document_versions
    DROP COLUMN reading,
    DROP COLUMN extraction_status;
ALTER TABLE knowledge_document_working
    DROP COLUMN reading,
    DROP COLUMN extraction_status;

ALTER TABLE knowledge_document_media FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_comments FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_working FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_document_versions FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_documents FORCE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items FORCE ROW LEVEL SECURITY;
