-- 000003 work structure (PLAN §2b, Q8–Q12): project_templates, objectives, kpis, projects,
-- objective_people, project_people, tasks, checklist_items.
--
-- Division consistency is enforced by the DB: kpis and tasks carry division_id, and their
-- parent FKs include it — (tenant_id, division_id, objective_id/kpi_id/project_id) — so a task
-- can never point at a KPI or project of another division (or tenant).

-- ---------------------------------------------------------------------------
-- project_templates
-- ---------------------------------------------------------------------------
CREATE TABLE project_templates (
    id             uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id      uuid        NOT NULL REFERENCES tenants (id),
    name           text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    description    text        CHECK (char_length(description) <= 10000),
    project_type   text        CHECK (char_length(btrim(project_type)) BETWEEN 1 AND 100),
    -- Task structure with day offsets relative to the project start_date; validated by the API.
    structure_json jsonb       NOT NULL CHECK (jsonb_typeof(structure_json) = 'object' AND pg_column_size(structure_json) <= 262144),
    created_by     uuid        NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    deleted_at     timestamptz,
    version        integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX project_templates_tenant_name_uidx ON project_templates (tenant_id, lower(name)) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- objectives
-- ---------------------------------------------------------------------------
CREATE TABLE objectives (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    year        smallint    NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    name        text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    description text        CHECK (char_length(description) <= 10000),
    created_by  uuid        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    deleted_at  timestamptz,
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, division_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX objectives_division_year_idx ON objectives (tenant_id, division_id, year) WHERE deleted_at IS NULL;
CREATE INDEX objectives_year_idx ON objectives (tenant_id, year) WHERE deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- kpis
-- ---------------------------------------------------------------------------
CREATE TABLE kpis (
    id            uuid          NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id     uuid          NOT NULL REFERENCES tenants (id),
    -- Denormalized from the objective (kept in sync by the composite FK + ON UPDATE CASCADE).
    division_id   uuid          NOT NULL,
    objective_id  uuid          NOT NULL,
    name          text          NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    unit          text          CHECK (char_length(btrim(unit)) BETWEEN 1 AND 50),
    baseline      numeric(18,4) NOT NULL DEFAULT 0,
    target        numeric(18,4) NOT NULL,
    actual_source text          NOT NULL DEFAULT 'manual' CHECK (actual_source IN ('manual', 'tasks_done', 'tasks_done_percent')),
    -- Stored only for manual KPIs; automatic sources are computed on read (Q12).
    actual        numeric(18,4),
    direction     text          NOT NULL DEFAULT 'higher_is_better' CHECK (direction IN ('higher_is_better', 'lower_is_better')),
    -- Weight in percent within the objective (Q8). Sum = 100 per objective is enforced by the API.
    weight        numeric(5,2)  NOT NULL CHECK (weight > 0 AND weight <= 100),
    pic_id        uuid,
    created_by    uuid          NOT NULL,
    created_at    timestamptz   NOT NULL DEFAULT now(),
    updated_at    timestamptz   NOT NULL DEFAULT now(),
    deleted_at    timestamptz,
    version       integer       NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, division_id, id),
    -- Achievement = (actual - baseline) / (target - baseline): target must differ from baseline.
    CHECK (target <> baseline),
    CHECK (actual_source = 'manual' OR actual IS NULL),
    CHECK (actual_source <> 'tasks_done_percent' OR (target BETWEEN 0 AND 100 AND baseline BETWEEN 0 AND 100)),
    FOREIGN KEY (tenant_id, division_id, objective_id) REFERENCES objectives (tenant_id, division_id, id) ON UPDATE CASCADE,
    FOREIGN KEY (tenant_id, pic_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX kpis_objective_idx ON kpis (tenant_id, objective_id) WHERE deleted_at IS NULL;
CREATE INDEX kpis_pic_idx ON kpis (tenant_id, pic_id) WHERE pic_id IS NOT NULL AND deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- projects
-- ---------------------------------------------------------------------------
CREATE TABLE projects (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    name        text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    description text        CHECK (char_length(description) <= 10000),
    -- Free label used for duration statistics per type (J-M4).
    type        text        CHECK (char_length(btrim(type)) BETWEEN 1 AND 100),
    status      text        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on_hold', 'completed', 'cancelled')),
    start_date  date        NOT NULL,
    finish_date date        NOT NULL,
    template_id uuid,
    source      text        NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'template', 'external')),
    source_ref  text        CHECK (char_length(source_ref) BETWEEN 1 AND 200),
    created_by  uuid        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    deleted_at  timestamptz,
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, division_id, id),
    CHECK (finish_date >= start_date),
    CHECK (source <> 'template' OR template_id IS NOT NULL),
    CHECK (source <> 'external' OR source_ref IS NOT NULL),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, template_id) REFERENCES project_templates (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX projects_division_status_idx ON projects (tenant_id, division_id, status) WHERE deleted_at IS NULL;
CREATE INDEX projects_status_finish_idx ON projects (tenant_id, status, finish_date) WHERE deleted_at IS NULL;
CREATE INDEX projects_template_idx ON projects (tenant_id, template_id) WHERE template_id IS NOT NULL;
-- External imports are idempotent per (source, source_ref).
CREATE UNIQUE INDEX projects_source_ref_uidx ON projects (tenant_id, source, source_ref) WHERE source_ref IS NOT NULL;

-- ---------------------------------------------------------------------------
-- objective_people / project_people (J-V5; Q4 designated reviewers)
-- A person may hold both roles, so role is part of the key.
-- ---------------------------------------------------------------------------
CREATE TABLE objective_people (
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    objective_id uuid        NOT NULL,
    user_id      uuid        NOT NULL,
    role         text        NOT NULL CHECK (role IN ('member', 'reviewer')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, objective_id, user_id, role),
    FOREIGN KEY (tenant_id, objective_id) REFERENCES objectives (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX objective_people_user_idx ON objective_people (tenant_id, user_id);

CREATE TABLE project_people (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    project_id uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    role       text        NOT NULL CHECK (role IN ('member', 'reviewer')),
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, project_id, user_id, role),
    FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX project_people_user_idx ON project_people (tenant_id, user_id);

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
CREATE TABLE tasks (
    id           uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    division_id  uuid        NOT NULL,
    -- At most one parent; both NULL = standalone task owned by the division.
    kpi_id       uuid,
    project_id   uuid,
    title        text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200 AND title = btrim(title)),
    description  text        CHECK (char_length(description) <= 10000),
    assignee_id  uuid,
    status       text        NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done', 'cancelled')),
    priority     text        NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    due_date     date,
    position     integer     NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 1000000),
    completed_at timestamptz,
    created_by   uuid        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    updated_at   timestamptz NOT NULL DEFAULT now(),
    deleted_at   timestamptz,
    version      integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CHECK (num_nonnulls(kpi_id, project_id) <= 1),
    CHECK ((status = 'done') = (completed_at IS NOT NULL)),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id, kpi_id) REFERENCES kpis (tenant_id, division_id, id) ON UPDATE CASCADE,
    FOREIGN KEY (tenant_id, division_id, project_id) REFERENCES projects (tenant_id, division_id, id) ON UPDATE CASCADE,
    FOREIGN KEY (tenant_id, assignee_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

-- J-S1 "my open work" ordered by due date.
CREATE INDEX tasks_assignee_open_idx ON tasks (tenant_id, assignee_id, due_date)
    WHERE deleted_at IS NULL AND status IN ('todo', 'in_progress', 'review');
-- Division views, workload, risk.
CREATE INDEX tasks_division_status_idx ON tasks (tenant_id, division_id, status, due_date) WHERE deleted_at IS NULL;
-- KPI automatic actuals (tasks_done / tasks_done_percent) and project progress.
CREATE INDEX tasks_kpi_idx ON tasks (tenant_id, kpi_id, status) WHERE kpi_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX tasks_project_idx ON tasks (tenant_id, project_id, position) WHERE project_id IS NOT NULL AND deleted_at IS NULL;
-- Weekly completed-work statistics (J-V3).
CREATE INDEX tasks_completed_idx ON tasks (tenant_id, assignee_id, completed_at) WHERE completed_at IS NOT NULL AND deleted_at IS NULL;

-- ---------------------------------------------------------------------------
-- checklist_items (count per task bounded by the API, spec 05 §3.4)
-- ---------------------------------------------------------------------------
CREATE TABLE checklist_items (
    id         uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    task_id    uuid        NOT NULL,
    title      text        NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 500 AND title = btrim(title)),
    is_done    boolean     NOT NULL DEFAULT false,
    done_at    timestamptz,
    done_by    uuid,
    position   integer     NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 1000000),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    version    integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    CHECK (is_done = (done_at IS NOT NULL)),
    CHECK (is_done OR done_by IS NULL),
    FOREIGN KEY (tenant_id, task_id) REFERENCES tasks (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, done_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX checklist_items_task_idx ON checklist_items (tenant_id, task_id, position);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
CREATE TRIGGER project_templates_set_updated_at BEFORE UPDATE ON project_templates FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER objectives_set_updated_at BEFORE UPDATE ON objectives FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER kpis_set_updated_at BEFORE UPDATE ON kpis FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER projects_set_updated_at BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER tasks_set_updated_at BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER checklist_items_set_updated_at BEFORE UPDATE ON checklist_items FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
ALTER TABLE project_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_templates FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON project_templates
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE objectives ENABLE ROW LEVEL SECURITY;
ALTER TABLE objectives FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON objectives
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpis FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpis
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON projects
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE objective_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE objective_people FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON objective_people
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE project_people ENABLE ROW LEVEL SECURITY;
ALTER TABLE project_people FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON project_people
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tasks
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE checklist_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON checklist_items
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

-- ---------------------------------------------------------------------------
-- Grants: soft-deleted entities get no DELETE; people lists and checklist items are hard-deleted.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON project_templates, objectives, kpis, projects, tasks TO palemo_app;
GRANT SELECT, INSERT, DELETE ON objective_people, project_people TO palemo_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON checklist_items TO palemo_app;
