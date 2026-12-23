ALTER TABLE audit_events ADD COLUMN member_user_id uuid GENERATED ALWAYS AS (
    CASE WHEN entity_type = 'division' AND action IN ('division.member_add', 'division.member_role')
         THEN (after ->> 'user_id')::uuid END) STORED;
CREATE INDEX audit_events_member_user_idx ON audit_events (tenant_id, member_user_id, created_at DESC, id DESC)
    WHERE member_user_id IS NOT NULL;
