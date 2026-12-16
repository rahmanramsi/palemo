SET LOCAL lock_timeout = '5s';

CREATE TABLE task_comments (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    author_id  uuid        NOT NULL,
    body       text        NOT NULL CHECK (char_length(body) <= 4000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    edited_at  timestamptz,
    deleted_at timestamptz,
    deleted_by uuid,
    version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CHECK ((deleted_at IS NULL) = (deleted_by IS NULL)),
    CHECK (deleted_at IS NULL OR body = ''),
    CHECK (deleted_at IS NOT NULL OR char_length(btrim(body)) >= 1),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, deleted_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_comments_task_idx ON task_comments (tenant_id, task_id, created_at, id);

CREATE TRIGGER task_comments_set_updated_at BEFORE UPDATE ON task_comments FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE task_comment_revisions (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    comment_id uuid        NOT NULL,
    body       text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
    edited_by  uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, comment_id) REFERENCES task_comments (tenant_id, id),
    FOREIGN KEY (tenant_id, edited_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_comment_revisions_comment_idx ON task_comment_revisions (tenant_id, comment_id, created_at DESC, id DESC);

CREATE TABLE task_comment_mentions (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    comment_id uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, comment_id, user_id),
    FOREIGN KEY (tenant_id, comment_id) REFERENCES task_comments (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_comment_mentions_user_idx ON task_comment_mentions (tenant_id, user_id);

CREATE TABLE task_followers (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    reason     text        NOT NULL CHECK (reason IN ('creator', 'pic', 'reviewer', 'commenter', 'mention', 'manual')),
    created_at timestamptz NOT NULL DEFAULT now(),
    muted_at   timestamptz,
    PRIMARY KEY (tenant_id, task_id, user_id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX task_followers_user_idx ON task_followers (tenant_id, user_id);

CREATE TABLE notifications (
    id           uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    recipient_id uuid        NOT NULL,
    kind         text        NOT NULL CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added',
                                                      'review_requested', 'review_approved', 'review_revision_requested',
                                                      'review_rejected')),
    task_id      uuid        NOT NULL,
    source_id    uuid        NOT NULL,
    actor_id     uuid,
    created_at   timestamptz NOT NULL DEFAULT now(),
    read_at      timestamptz,
    UNIQUE (tenant_id, recipient_id, kind, source_id),
    CHECK (actor_id IS DISTINCT FROM recipient_id),
    FOREIGN KEY (tenant_id, recipient_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id),
    FOREIGN KEY (tenant_id, actor_id) REFERENCES users (tenant_id, id)
);

CREATE INDEX notifications_inbox_idx ON notifications (tenant_id, recipient_id, created_at DESC, id DESC);
CREATE INDEX notifications_unread_idx ON notifications (tenant_id, recipient_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX notifications_group_idx ON notifications (tenant_id, recipient_id, task_id);
CREATE INDEX notifications_retention_idx ON notifications (tenant_id, created_at);

ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_comments
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE task_comment_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comment_revisions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_comment_revisions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE task_comment_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comment_mentions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_comment_mentions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE task_followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_followers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON task_followers
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON notifications
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON task_comments TO palemo_app;
GRANT SELECT, INSERT, DELETE ON task_comment_revisions, task_comment_mentions TO palemo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON task_followers, notifications TO palemo_app;

CREATE FUNCTION palemo_signal_task(p_kind text, p_tenant uuid, p_task uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_division uuid;
    v_people   uuid[];
BEGIN
    SELECT t.division_id INTO v_division FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task;
    IF v_division IS NULL THEN
        RETURN;
    END IF;
    v_people := ARRAY(
        SELECT a.user_id FROM task_assignees a WHERE a.tenant_id = p_tenant AND a.task_id = p_task
        UNION
        SELECT r.user_id FROM task_reviewers r WHERE r.tenant_id = p_tenant AND r.task_id = p_task
        UNION
        SELECT t.created_by FROM tasks t WHERE t.tenant_id = p_tenant AND t.id = p_task
        LIMIT 32);
    PERFORM pg_notify('palemo_events',
        json_build_object('k', p_kind, 't', p_tenant, 'd', v_division, 'id', p_task, 'u', v_people)::text);
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_task(text, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION palemo_signal_task(text, uuid, uuid) TO palemo_app;

CREATE FUNCTION palemo_signal_task_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_row record;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := OLD;
    ELSE
        v_row := NEW;
    END IF;
    IF TG_TABLE_NAME = 'tasks' THEN
        PERFORM palemo_signal_task(TG_ARGV[0], v_row.tenant_id, v_row.id);
    ELSE
        PERFORM palemo_signal_task(TG_ARGV[0], v_row.tenant_id, v_row.task_id);
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_task_row() FROM PUBLIC;

CREATE TRIGGER tasks_signal_change AFTER INSERT OR UPDATE OR DELETE ON tasks
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');
CREATE TRIGGER task_assignees_signal_change AFTER INSERT OR UPDATE OR DELETE ON task_assignees
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');
CREATE TRIGGER task_reviewers_signal_change AFTER INSERT OR UPDATE OR DELETE ON task_reviewers
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');
CREATE TRIGGER checklist_items_signal_change AFTER INSERT OR UPDATE OR DELETE ON checklist_items
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');
CREATE TRIGGER task_label_links_signal_change AFTER INSERT OR UPDATE OR DELETE ON task_label_links
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('task');
CREATE TRIGGER task_comments_signal_change AFTER INSERT OR UPDATE ON task_comments
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_task_row('comment');

CREATE FUNCTION palemo_signal_board_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    v_row      record;
    v_division uuid;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := OLD;
    ELSE
        v_row := NEW;
    END IF;
    SELECT p.division_id INTO v_division FROM projects p WHERE p.tenant_id = v_row.tenant_id AND p.id = v_row.project_id;
    IF v_division IS NOT NULL THEN
        PERFORM pg_notify('palemo_events',
            json_build_object('k', 'board', 't', v_row.tenant_id, 'd', v_division, 'id', v_row.project_id)::text);
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_board_row() FROM PUBLIC;

CREATE TRIGGER project_board_columns_signal_change AFTER INSERT OR UPDATE OR DELETE ON project_board_columns
    FOR EACH ROW EXECUTE FUNCTION palemo_signal_board_row();

CREATE FUNCTION palemo_signal_inbox() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events', json_build_object('k', 'inbox', 't', r.tenant_id, 'u', r.recipient_id)::text)
    FROM (SELECT DISTINCT n.tenant_id, n.recipient_id FROM changed_notifications n) r;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_inbox() FROM PUBLIC;

CREATE TRIGGER notifications_signal_insert AFTER INSERT ON notifications
    REFERENCING NEW TABLE AS changed_notifications
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_inbox();
CREATE TRIGGER notifications_signal_update AFTER UPDATE ON notifications
    REFERENCING NEW TABLE AS changed_notifications
    FOR EACH STATEMENT EXECUTE FUNCTION palemo_signal_inbox();

CREATE FUNCTION palemo_signal_session_revoked() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    PERFORM pg_notify('palemo_events',
        json_build_object('k', 'session', 't', NEW.tenant_id, 'u', NEW.user_id, 's', NEW.id)::text);
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION palemo_signal_session_revoked() FROM PUBLIC;

CREATE TRIGGER sessions_signal_revoked AFTER UPDATE OF revoked_at ON sessions
    FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
    EXECUTE FUNCTION palemo_signal_session_revoked();

CREATE FUNCTION task_followers_follow_row() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    IF TG_TABLE_NAME = 'tasks' THEN
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        VALUES (NEW.tenant_id, NEW.id, NEW.created_by, TG_ARGV[0])
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
    ELSE
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        VALUES (NEW.tenant_id, NEW.task_id, NEW.user_id, TG_ARGV[0])
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
    END IF;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION task_followers_follow_row() FROM PUBLIC;

CREATE TRIGGER tasks_follow_creator AFTER INSERT ON tasks
    FOR EACH ROW EXECUTE FUNCTION task_followers_follow_row('creator');
CREATE TRIGGER task_assignees_follow_pic AFTER INSERT ON task_assignees
    FOR EACH ROW EXECUTE FUNCTION task_followers_follow_row('pic');
CREATE TRIGGER task_reviewers_follow_reviewer AFTER INSERT ON task_reviewers
    FOR EACH ROW EXECUTE FUNCTION task_followers_follow_row('reviewer');

DO $$
DECLARE
    v_prev   text := current_setting('app.tenant_id', true);
    v_tenant uuid;
BEGIN
    FOR v_tenant IN SELECT id FROM tenants LOOP
        PERFORM set_config('app.tenant_id', v_tenant::text, true);
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        SELECT a.tenant_id, a.task_id, a.user_id, 'pic'
        FROM task_assignees a
        JOIN tasks t ON t.tenant_id = a.tenant_id AND t.id = a.task_id
        WHERE a.tenant_id = v_tenant AND t.deleted_at IS NULL AND t.status NOT IN ('done', 'rejected')
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        SELECT r.tenant_id, r.task_id, r.user_id, 'reviewer'
        FROM task_reviewers r
        JOIN tasks t ON t.tenant_id = r.tenant_id AND t.id = r.task_id
        WHERE r.tenant_id = v_tenant AND t.deleted_at IS NULL AND t.status NOT IN ('done', 'rejected')
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
        INSERT INTO task_followers (tenant_id, task_id, user_id, reason)
        SELECT t.tenant_id, t.id, t.created_by, 'creator'
        FROM tasks t
        WHERE t.tenant_id = v_tenant AND t.deleted_at IS NULL AND t.status NOT IN ('done', 'rejected')
        ON CONFLICT (tenant_id, task_id, user_id) DO NOTHING;
    END LOOP;
    PERFORM set_config('app.tenant_id', coalesce(v_prev, ''), true);
END;
$$;
