DROP INDEX knowledge_shares_item_idx;
DROP FUNCTION task_search_ids(text, integer);
DROP POLICY owner_definer_search ON tasks;
DROP INDEX tasks_title_search_idx;
DROP FUNCTION app_prefix_tsquery(text);
