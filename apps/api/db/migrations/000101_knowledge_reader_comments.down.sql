SET LOCAL lock_timeout = '5s';

DROP TRIGGER knowledge_items_set_updated_at ON knowledge_items;
CREATE TRIGGER knowledge_items_set_updated_at BEFORE UPDATE ON knowledge_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

REVOKE UPDATE (number) ON knowledge_document_versions FROM palemo_app;
REVOKE DELETE ON knowledge_document_versions FROM palemo_app;
ALTER TABLE knowledge_document_versions DROP COLUMN handover_since;

REVOKE UPDATE (passage) ON knowledge_document_comments FROM palemo_app;
ALTER TABLE knowledge_document_comments DROP COLUMN passage;
