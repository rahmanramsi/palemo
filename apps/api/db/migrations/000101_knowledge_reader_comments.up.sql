SET LOCAL lock_timeout = '5s';

ALTER TABLE knowledge_document_comments
    ADD COLUMN passage jsonb,
    ADD CONSTRAINT knowledge_document_comments_passage_check
        CHECK (passage IS NULL OR (parent_id IS NULL AND jsonb_typeof(passage) = 'object' AND octet_length(passage::text) <= 16384));
GRANT UPDATE (passage) ON knowledge_document_comments TO palemo_app;

ALTER TABLE knowledge_document_versions ADD COLUMN handover_since timestamptz;
GRANT DELETE ON knowledge_document_versions TO palemo_app;
GRANT UPDATE (number) ON knowledge_document_versions TO palemo_app;

DROP TRIGGER knowledge_items_set_updated_at ON knowledge_items;
CREATE TRIGGER knowledge_items_set_updated_at BEFORE UPDATE ON knowledge_items
    FOR EACH ROW WHEN (OLD.version <> NEW.version OR OLD.open_comment_count = NEW.open_comment_count)
    EXECUTE FUNCTION set_updated_at();
