SET LOCAL lock_timeout = '5s';

CREATE TABLE task_snoozes (
    id                uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id         uuid        NOT NULL REFERENCES tenants (id),
    division_id       uuid        NOT NULL,
    user_id           uuid        NOT NULL,
    task_id           uuid        NOT NULL,
    until             timestamptz NOT NULL,
    created_at        timestamptz NOT NULL DEFAULT now(),
    read_state_before jsonb       NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(read_state_before) = 'object'),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, user_id, task_id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, division_id, task_id) REFERENCES tasks (tenant_id, division_id, id) ON UPDATE CASCADE ON DELETE CASCADE
);

CREATE INDEX task_snoozes_until_idx ON task_snoozes (tenant_id, until);
CREATE INDEX task_snoozes_user_division_idx ON task_snoozes (tenant_id, user_id, division_id, until, task_id);
CREATE INDEX task_snoozes_task_idx ON task_snoozes (tenant_id, task_id);

ALTER TABLE task_snoozes ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_snoozes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_snoozes
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON task_snoozes TO palemo_app;

ALTER TABLE notifications
    ADD COLUMN snoozed_until timestamptz,
    ADD COLUMN snooze_returned_at timestamptz,
    ADD COLUMN snoozed_updates integer CHECK (snoozed_updates >= 0),
    ADD CONSTRAINT notifications_snooze_marker_check CHECK ((snooze_returned_at IS NULL) = (snoozed_updates IS NULL));

CREATE INDEX notifications_snoozed_idx ON notifications (tenant_id, snoozed_until)
    WHERE snoozed_until IS NOT NULL;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added', 'due_tomorrow',
                    'due_today', 'task_status_changed', 'kpi_feedback', 'team_digest', 'snooze_reminder')) NOT VALID;
ALTER TABLE notifications VALIDATE CONSTRAINT notifications_kind_check;

CREATE FUNCTION palemo_signal_inbox_arrival() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id FROM changed_notifications n WHERE n.snoozed_until IS NULL) r;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_inbox_arrival() FROM PUBLIC;

DROP TRIGGER notifications_signal_insert ON notifications;
CREATE TRIGGER notifications_signal_insert AFTER INSERT ON notifications
    REFERENCING NEW TABLE AS changed_notifications
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_inbox_arrival();

CREATE FUNCTION palemo_signal_snooze() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.user_id)::text)
    FROM (SELECT DISTINCT s.tenant_id, s.user_id FROM changed_snoozes s) r;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_snooze() FROM PUBLIC;

CREATE TRIGGER task_snoozes_signal_insert AFTER INSERT ON task_snoozes
    REFERENCING NEW TABLE AS changed_snoozes
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_snooze();
CREATE TRIGGER task_snoozes_signal_update AFTER UPDATE ON task_snoozes
    REFERENCING NEW TABLE AS changed_snoozes
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_snooze();
CREATE TRIGGER task_snoozes_signal_delete AFTER DELETE ON task_snoozes
    REFERENCING OLD TABLE AS changed_snoozes
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_snooze();
