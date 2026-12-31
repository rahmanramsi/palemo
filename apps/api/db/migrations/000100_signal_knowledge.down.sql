SET LOCAL lock_timeout = '5s';

DROP TRIGGER team_members_signal_left_team ON team_members;
DROP TRIGGER knowledge_shares_signal_unshared ON knowledge_shares;
DROP TRIGGER knowledge_document_comments_signal_delete ON knowledge_document_comments;
DROP TRIGGER knowledge_document_comments_signal_update ON knowledge_document_comments;
DROP TRIGGER knowledge_document_comments_signal_insert ON knowledge_document_comments;
DROP TRIGGER knowledge_items_signal_update ON knowledge_items;
DROP TRIGGER knowledge_items_signal_insert ON knowledge_items;

DROP FUNCTION palemo_signal_left_team();
DROP FUNCTION palemo_signal_knowledge_unshared();
DROP FUNCTION palemo_signal_knowledge_comments();
DROP FUNCTION palemo_signal_knowledge_change();
DROP FUNCTION palemo_signal_knowledge(text, uuid, uuid);
DROP FUNCTION palemo_notify_knowledge(text, uuid, uuid, uuid[], uuid[]);
