SET LOCAL lock_timeout = '5s';

CREATE TABLE recurring_series (
    id                   uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id            uuid        NOT NULL REFERENCES tenants (id),
    division_id          uuid        NOT NULL,
    kpi_id               uuid,
    project_id           uuid,
    title                text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200 AND title = btrim(title)),
    description          text        CHECK (char_length(description) <= 10000),
    priority             text        NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    assignee_ids         uuid[]      NOT NULL DEFAULT '{}' CHECK (cardinality(assignee_ids) <= 10),
    reviewer_ids         uuid[]      NOT NULL DEFAULT '{}' CHECK (cardinality(reviewer_ids) <= 5),
    review_required      boolean     NOT NULL DEFAULT false,
    frequency            text        NOT NULL CHECK (frequency IN ('daily', 'weekly', 'monthly')),
    weekdays             smallint[]  NOT NULL DEFAULT '{}' CHECK (weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]),
    month_day            smallint    CHECK (month_day BETWEEN 1 AND 31),
    non_working_day_rule text        NOT NULL DEFAULT 'none' CHECK (non_working_day_rule IN ('none', 'next_working_day')),
    start_date           date        NOT NULL,
    end_date             date,
    due_offset_days      smallint    NOT NULL DEFAULT 0 CHECK (due_offset_days BETWEEN 0 AND 31),
    last_occurrence_date date,
    created_by           uuid        NOT NULL,
    created_at           timestamptz NOT NULL DEFAULT now(),
    updated_at           timestamptz NOT NULL DEFAULT now(),
    ended_at             timestamptz,
    ended_by             uuid,
    end_reason           text        CHECK (end_reason IN ('stopped', 'project_closed', 'parent_removed', 'division_archived', 'end_date')),
    version              integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CHECK (num_nonnulls(kpi_id, project_id) <= 1),
    CHECK (end_date IS NULL OR end_date >= start_date),
    CHECK ((frequency = 'weekly') = (cardinality(weekdays) >= 1)),
    CHECK ((frequency = 'monthly') = (month_day IS NOT NULL)),
    CHECK ((ended_at IS NULL) = (end_reason IS NULL)),
    CHECK (ended_by IS NULL OR ended_at IS NOT NULL),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id, kpi_id) REFERENCES kpis (tenant_id, division_id, id) ON UPDATE CASCADE,
    FOREIGN KEY (tenant_id, division_id, project_id) REFERENCES projects (tenant_id, division_id, id) ON UPDATE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, ended_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX recurring_series_active_idx ON recurring_series (tenant_id, division_id, lower(title), id) WHERE ended_at IS NULL;
CREATE INDEX recurring_series_project_idx ON recurring_series (tenant_id, project_id) WHERE ended_at IS NULL AND project_id IS NOT NULL;
CREATE INDEX recurring_series_kpi_idx ON recurring_series (tenant_id, kpi_id) WHERE ended_at IS NULL AND kpi_id IS NOT NULL;

CREATE TRIGGER recurring_series_set_updated_at BEFORE UPDATE ON recurring_series FOR EACH ROW EXECUTE FUNCTION set_updated_at();

ALTER TABLE recurring_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurring_series FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON recurring_series
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE ON recurring_series TO palemo_app;

ALTER TABLE tasks
    ADD COLUMN recurring_series_id uuid,
    ADD COLUMN occurrence_date date,
    ADD CONSTRAINT tasks_occurrence_check CHECK ((recurring_series_id IS NULL) = (occurrence_date IS NULL)),
    ADD CONSTRAINT tasks_recurring_series_fk FOREIGN KEY (tenant_id, recurring_series_id) REFERENCES recurring_series (tenant_id, id);

CREATE UNIQUE INDEX tasks_series_occurrence_uidx ON tasks (tenant_id, recurring_series_id, occurrence_date)
    WHERE recurring_series_id IS NOT NULL;

CREATE INDEX tasks_due_open_idx ON tasks (tenant_id, due_date, id)
    WHERE deleted_at IS NULL AND due_date IS NOT NULL AND status IN ('todo', 'in_progress', 'review', 'revision');

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
    CHECK (kind IN ('task_assigned', 'reviewer_assigned', 'mentioned', 'comment_added', 'review_requested',
                    'review_approved', 'review_revision_requested', 'review_rejected', 'attachment_added', 'due_tomorrow', 'due_today'));
