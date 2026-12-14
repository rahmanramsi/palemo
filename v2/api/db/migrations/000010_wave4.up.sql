-- 000010 wave 4: tenant time zone, review gate support, time tracking (phase 4), knowledge
-- (phase 6) and audit view indexes (phase 7).
--
-- Index note: plain CREATE INDEX (same reason as 000006/000008: v2 is not deployed and the test
-- harness applies each file in one transaction). Before the first deploy the migration harness
-- must support concurrent index builds (EXECUTION.md, wave 2).

-- ---------------------------------------------------------------------------
-- tenants.timezone (EXECUTION.md "Setelah API gelombang 3"): IANA name used for "today", due,
-- week and risk. Validated by the app with time.LoadLocation (rejects '' and 'Local'); the CHECK
-- is only a shape/length guard.
-- ---------------------------------------------------------------------------
ALTER TABLE tenants ADD COLUMN timezone text NOT NULL DEFAULT 'Asia/Jakarta'
    CONSTRAINT tenants_timezone_check
    CHECK (char_length(timezone) BETWEEN 1 AND 64 AND timezone <> 'Local' AND timezone ~ '^[A-Za-z][A-Za-z0-9_+./-]*$');

-- ---------------------------------------------------------------------------
-- reviews: submitter note and the task's division snapshot (tasks.division_id is immutable), so
-- the shared supervisor queue (J-V1) is index-backed without joining tasks per row.
-- ---------------------------------------------------------------------------
ALTER TABLE tasks ADD CONSTRAINT tasks_tenant_division_id_key UNIQUE (tenant_id, division_id, id);

ALTER TABLE reviews ADD COLUMN submit_notes text CONSTRAINT reviews_submit_notes_check
    CHECK (char_length(submit_notes) <= 4000);
ALTER TABLE reviews ADD COLUMN division_id uuid;
-- Backfill (decided rows are immutable: disable the guard for this one statement, as in 000005).
ALTER TABLE reviews DISABLE TRIGGER USER;
UPDATE reviews r SET division_id = t.division_id
FROM tasks t WHERE t.tenant_id = r.tenant_id AND t.id = r.task_id;
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE reviews ALTER COLUMN division_id SET NOT NULL;
ALTER TABLE reviews ADD CONSTRAINT reviews_task_division_fkey
    FOREIGN KEY (tenant_id, division_id, task_id) REFERENCES tasks (tenant_id, division_id, id);

-- Immutability guard now also covers submit_notes and division_id.
CREATE OR REPLACE FUNCTION reviews_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'review % is already decided and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.task_id, NEW.submission_no, NEW.assignee_id, NEW.submitted_by,
        NEW.submitted_at, NEW.reviewer_pool, NEW.created_at, NEW.submit_notes, NEW.division_id)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.task_id, OLD.submission_no, OLD.assignee_id, OLD.submitted_by,
        OLD.submitted_at, OLD.reviewer_pool, OLD.created_at, OLD.submit_notes, OLD.division_id) THEN
        RAISE EXCEPTION 'review % submission columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

-- Review queues (J-V1, J-M3): keyset (submitted_at, id) oldest first; decided newest first.
DROP INDEX reviews_pending_pool_idx;
CREATE INDEX reviews_pending_pool_idx ON reviews (tenant_id, reviewer_pool, submitted_at, id)
    WHERE status = 'pending';
CREATE INDEX reviews_pending_division_idx ON reviews (tenant_id, division_id, submitted_at, id)
    WHERE status = 'pending' AND reviewer_pool = 'division_supervisors';
DROP INDEX reviews_decided_by_idx;
CREATE INDEX reviews_decided_by_idx ON reviews (tenant_id, decided_by, decided_at DESC, id DESC)
    WHERE decided_by IS NOT NULL;
-- Designated reviewers: user → review ids (index-only join to the pending review).
DROP INDEX review_reviewers_user_idx;
CREATE INDEX review_reviewers_user_idx ON review_reviewers (tenant_id, user_id, review_id);

-- ---------------------------------------------------------------------------
-- time_entries (phase 4, J-S3). Times come from the DB clock only. One running entry per user
-- (unique partial index). Entries are closed lazily after 12 h (auto_closed) by the app.
-- No DELETE grant: entries are never removed.
-- ---------------------------------------------------------------------------
CREATE TABLE time_entries (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    user_id     uuid        NOT NULL,
    task_id     uuid        NOT NULL,
    started_at  timestamptz NOT NULL DEFAULT now(),
    ended_at    timestamptz,
    auto_closed boolean     NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CONSTRAINT time_entries_range_check
        CHECK (ended_at IS NULL OR (ended_at > started_at AND ended_at <= started_at + interval '12 hours')),
    CONSTRAINT time_entries_auto_closed_check
        CHECK (NOT auto_closed OR ended_at = started_at + interval '12 hours'),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id)
);

CREATE UNIQUE INDEX time_entries_one_active_uidx ON time_entries (tenant_id, user_id) WHERE ended_at IS NULL;
CREATE INDEX time_entries_user_started_idx ON time_entries (tenant_id, user_id, started_at DESC, id DESC);
CREATE INDEX time_entries_user_task_started_idx ON time_entries (tenant_id, user_id, task_id, started_at DESC, id DESC);
CREATE INDEX time_entries_task_idx ON time_entries (tenant_id, task_id);

-- Closed entries are immutable; a running entry may only be closed.
CREATE FUNCTION time_entries_guard_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF OLD.ended_at IS NOT NULL THEN
        RAISE EXCEPTION 'time entry % is closed and cannot be changed', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (NEW.id, NEW.tenant_id, NEW.user_id, NEW.task_id, NEW.started_at, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.tenant_id, OLD.user_id, OLD.task_id, OLD.started_at, OLD.created_at) THEN
        RAISE EXCEPTION 'time entry % identity columns are immutable', OLD.id
            USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION time_entries_guard_update() FROM PUBLIC;

CREATE TRIGGER time_entries_guard_update BEFORE UPDATE ON time_entries
    FOR EACH ROW EXECUTE FUNCTION time_entries_guard_update();

ALTER TABLE time_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON time_entries
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON time_entries TO palemo_app;

-- ---------------------------------------------------------------------------
-- knowledge_items / knowledge_shares (phase 6). Body stored raw (Markdown text, never HTML),
-- at most 64 KiB. search_vector is generated ('simple' config: language-neutral, en/id).
-- Soft delete (deleted_at); no DELETE grant on items. Shares are replaced as a set (DELETE +
-- INSERT); the per-item bound (≤ 50) is enforced by the app.
-- ---------------------------------------------------------------------------
CREATE TABLE knowledge_items (
    id            uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id     uuid        NOT NULL REFERENCES tenants (id),
    division_id   uuid        NOT NULL,
    author_id     uuid        NOT NULL,
    kind          text        NOT NULL CHECK (kind IN ('sop', 'guide', 'reference', 'note')),
    title         text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200 AND title = btrim(title)),
    body_markdown text        NOT NULL DEFAULT '' CHECK (octet_length(body_markdown) <= 65536),
    search_vector tsvector    NOT NULL GENERATED ALWAYS AS (
        setweight(to_tsvector('simple'::regconfig, title), 'A') ||
        setweight(to_tsvector('simple'::regconfig, body_markdown), 'B')) STORED,
    version       integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, author_id) REFERENCES users (tenant_id, id)
);

CREATE TRIGGER knowledge_items_set_updated_at BEFORE UPDATE ON knowledge_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Lists: updated_at DESC, id DESC (all readable / one division / one kind / own items).
CREATE INDEX knowledge_items_list_idx ON knowledge_items (tenant_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX knowledge_items_division_list_idx ON knowledge_items (tenant_id, division_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX knowledge_items_kind_list_idx ON knowledge_items (tenant_id, kind, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX knowledge_items_author_list_idx ON knowledge_items (tenant_id, author_id, updated_at DESC, id DESC)
    WHERE deleted_at IS NULL;
-- Full-text search. Note: under RLS the non-leakproof @@ operator cannot be an index qual for
-- palemo_app (planner security levels); searches are bounded by the tenant/division keyset
-- indexes above and filter with @@. The GIN index serves owner-side/maintenance queries and a
-- future leakproof wrapper.
CREATE INDEX knowledge_items_search_idx ON knowledge_items USING gin (search_vector)
    WHERE deleted_at IS NULL;

ALTER TABLE knowledge_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_items
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE knowledge_shares (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    item_id     uuid        NOT NULL,
    division_id uuid,
    team_id     uuid,
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    CHECK (num_nonnulls(division_id, team_id) = 1),
    FOREIGN KEY (tenant_id, item_id) REFERENCES knowledge_items (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id)
);

CREATE UNIQUE INDEX knowledge_shares_division_uidx ON knowledge_shares (tenant_id, item_id, division_id)
    WHERE division_id IS NOT NULL;
CREATE UNIQUE INDEX knowledge_shares_team_uidx ON knowledge_shares (tenant_id, item_id, team_id)
    WHERE team_id IS NOT NULL;
-- Readable-by-share lookups: division/team → items.
CREATE INDEX knowledge_shares_division_idx ON knowledge_shares (tenant_id, division_id, item_id)
    WHERE division_id IS NOT NULL;
CREATE INDEX knowledge_shares_team_idx ON knowledge_shares (tenant_id, team_id, item_id)
    WHERE team_id IS NOT NULL;

ALTER TABLE knowledge_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE knowledge_shares FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON knowledge_shares
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON knowledge_items TO palemo_app;
GRANT SELECT, INSERT, DELETE ON knowledge_shares TO palemo_app;

-- ---------------------------------------------------------------------------
-- audit view (phase 7, J-A3): keyset (created_at DESC, id DESC) per filter shape.
-- tenant-wide: audit_events_tenant_created_idx (000001) already matches.
-- ---------------------------------------------------------------------------
DROP INDEX audit_events_entity_idx;
CREATE INDEX audit_events_entity_idx ON audit_events (tenant_id, entity_type, entity_id, created_at DESC, id DESC);
CREATE INDEX audit_events_entity_type_idx ON audit_events (tenant_id, entity_type, created_at DESC, id DESC);
DROP INDEX audit_events_actor_idx;
CREATE INDEX audit_events_actor_idx ON audit_events (tenant_id, actor_id, created_at DESC, id DESC)
    WHERE actor_id IS NOT NULL;
