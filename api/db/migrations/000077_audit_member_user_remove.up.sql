ALTER TABLE audit_events ALTER COLUMN member_user_id SET EXPRESSION AS (
    CASE WHEN entity_type = 'division' AND action IN ('division.member_add', 'division.member_role', 'division.member_release')
         THEN (after ->> 'user_id')::uuid
         WHEN entity_type = 'division' AND action = 'division.member_remove'
         THEN coalesce(after ->> 'user_id', before ->> 'user_id')::uuid END);
