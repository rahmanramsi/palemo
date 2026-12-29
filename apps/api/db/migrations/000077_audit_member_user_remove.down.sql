ALTER TABLE audit_events ALTER COLUMN member_user_id SET EXPRESSION AS (
    CASE WHEN entity_type = 'division' AND action IN ('division.member_add', 'division.member_role')
         THEN (after ->> 'user_id')::uuid END);
