SET LOCAL lock_timeout = '5s';

CREATE TABLE personal_scores (
    id                uuid             NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id         uuid             NOT NULL REFERENCES tenants (id),
    user_id           uuid             NOT NULL,
    year              smallint         NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    kpi_average       double precision NOT NULL CHECK (kpi_average BETWEEN 0 AND 100),
    project_points    double precision NOT NULL CHECK (project_points BETWEEN 0 AND 20),
    calculated_score  double precision NOT NULL CHECK (calculated_score BETWEEN 0 AND 120),
    final_score       double precision NOT NULL CHECK (final_score BETWEEN 0 AND 120),
    adjustment_reason text             CHECK (char_length(btrim(adjustment_reason)) BETWEEN 1 AND 1000),
    missing_periods   integer          NOT NULL CHECK (missing_periods >= 0),
    set_by            uuid             NOT NULL,
    set_at            timestamptz      NOT NULL,
    unlocked_by       uuid,
    unlocked_at       timestamptz,
    unlock_reason     text             CHECK (char_length(btrim(unlock_reason)) BETWEEN 1 AND 1000),
    UNIQUE (tenant_id, id),
    CHECK (final_score = calculated_score OR adjustment_reason IS NOT NULL),
    CHECK (set_by <> user_id),
    CHECK (unlocked_by <> user_id),
    CHECK ((unlocked_at IS NULL) = (unlocked_by IS NULL)),
    CHECK ((unlocked_at IS NULL) = (unlock_reason IS NULL)),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, set_by) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, unlocked_by) REFERENCES users (tenant_id, id)
);

CREATE UNIQUE INDEX personal_scores_locked_uidx ON personal_scores (tenant_id, user_id, year) WHERE unlocked_at IS NULL;

CREATE TABLE personal_score_kpis (
    tenant_id       uuid             NOT NULL REFERENCES tenants (id),
    score_id        uuid             NOT NULL,
    kpi_id          uuid             NOT NULL,
    division_id     uuid             NOT NULL,
    division_name   text             NOT NULL,
    objective_name  text             NOT NULL,
    name            text             NOT NULL,
    unit            text,
    baseline        numeric(18, 4),
    target          numeric(18, 4),
    actual          double precision,
    achievement     double precision,
    counted         double precision NOT NULL CHECK (counted BETWEEN 0 AND 100),
    missing_periods integer          NOT NULL CHECK (missing_periods >= 0),
    PRIMARY KEY (tenant_id, score_id, kpi_id),
    FOREIGN KEY (tenant_id, score_id) REFERENCES personal_scores (tenant_id, id),
    FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id)
);

CREATE INDEX personal_score_kpis_division_idx ON personal_score_kpis (tenant_id, division_id, score_id);

CREATE TABLE personal_score_projects (
    tenant_id     uuid    NOT NULL REFERENCES tenants (id),
    score_id      uuid    NOT NULL,
    project_id    uuid    NOT NULL,
    division_id   uuid    NOT NULL,
    division_name text    NOT NULL,
    name          text    NOT NULL,
    due_date      date    NOT NULL,
    completed_on  date,
    on_time       boolean NOT NULL,
    PRIMARY KEY (tenant_id, score_id, project_id),
    FOREIGN KEY (tenant_id, score_id) REFERENCES personal_scores (tenant_id, id),
    FOREIGN KEY (tenant_id, project_id) REFERENCES projects (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id)
);

CREATE TABLE personal_score_checks (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    user_id     uuid        NOT NULL,
    year        smallint    NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    division_id uuid        NOT NULL,
    note        text        CHECK (char_length(btrim(note)) BETWEEN 1 AND 1000),
    checked_by  uuid        NOT NULL,
    checked_at  timestamptz NOT NULL,
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, user_id, year, division_id),
    CHECK (checked_by <> user_id),
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id),
    FOREIGN KEY (tenant_id, checked_by) REFERENCES users (tenant_id, id)
);

ALTER TABLE personal_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_scores FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON personal_scores
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE personal_score_kpis ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_score_kpis FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON personal_score_kpis
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE personal_score_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_score_projects FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON personal_score_projects
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE personal_score_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE personal_score_checks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON personal_score_checks
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE (unlocked_by, unlocked_at, unlock_reason) ON personal_scores TO palemo_app;
GRANT SELECT, INSERT ON personal_score_kpis TO palemo_app;
GRANT SELECT, INSERT ON personal_score_projects TO palemo_app;
GRANT SELECT, INSERT, UPDATE (note, checked_by, checked_at) ON personal_score_checks TO palemo_app;
