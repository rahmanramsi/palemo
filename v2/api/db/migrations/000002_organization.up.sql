-- 000002 organization: divisions (vision, mission), division_supervisors (Q1), teams, team_members.

CREATE TABLE divisions (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    name        text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    vision      text        CHECK (char_length(vision) <= 5000),
    mission     text        CHECK (char_length(mission) <= 10000),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    deleted_at  timestamptz,
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id)
);

-- Division names are unique per tenant (case-insensitive) among non-deleted divisions.
CREATE UNIQUE INDEX divisions_tenant_name_uidx ON divisions (tenant_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TRIGGER divisions_set_updated_at BEFORE UPDATE ON divisions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Supervisor assignment (Q1). The "user has role supervisor" rule is enforced by the service
-- layer (a CHECK cannot reference another table).
CREATE TABLE division_supervisors (
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    user_id     uuid        NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid        NOT NULL,
    PRIMARY KEY (tenant_id, division_id, user_id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX division_supervisors_user_idx ON division_supervisors (tenant_id, user_id);

CREATE TABLE teams (
    id          uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid        NOT NULL REFERENCES tenants (id),
    division_id uuid        NOT NULL,
    name        text        NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200 AND name = btrim(name)),
    description text        CHECK (char_length(description) <= 10000),
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    deleted_at  timestamptz,
    version     integer     NOT NULL DEFAULT 1 CHECK (version >= 1),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id)
);

CREATE INDEX teams_division_idx ON teams (tenant_id, division_id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX teams_division_name_uidx ON teams (tenant_id, division_id, lower(name)) WHERE deleted_at IS NULL;

CREATE TRIGGER teams_set_updated_at BEFORE UPDATE ON teams
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE team_members (
    tenant_id  uuid        NOT NULL REFERENCES tenants (id),
    team_id    uuid        NOT NULL,
    user_id    uuid        NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, team_id, user_id),
    FOREIGN KEY (tenant_id, team_id) REFERENCES teams (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX team_members_user_idx ON team_members (tenant_id, user_id);

-- RLS
ALTER TABLE divisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE divisions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON divisions
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE division_supervisors ENABLE ROW LEVEL SECURITY;
ALTER TABLE division_supervisors FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON division_supervisors
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON teams
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON team_members
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

-- Grants: soft-deleted entities get no DELETE; membership/assignment rows are replaced (PUT) so DELETE is needed.
GRANT SELECT, INSERT, UPDATE ON divisions, teams TO palemo_app;
GRANT SELECT, INSERT, DELETE ON division_supervisors, team_members TO palemo_app;
