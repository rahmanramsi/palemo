SET LOCAL lock_timeout = '5s';

CREATE TABLE work_pins (
    id          uuid             NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id   uuid             NOT NULL REFERENCES tenants (id),
    division_id uuid             NOT NULL,
    user_id     uuid             NOT NULL,
    item_type   text             NOT NULL CHECK (item_type IN ('task', 'project')),
    item_id     uuid             NOT NULL,
    position    double precision NOT NULL CHECK (position BETWEEN -1e15 AND 1e15),
    created_at  timestamptz      NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, user_id, item_type, item_id),
    FOREIGN KEY (tenant_id, division_id) REFERENCES divisions (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, user_id) REFERENCES users (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX work_pins_user_division_idx ON work_pins (tenant_id, user_id, division_id, position);

ALTER TABLE work_pins ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_pins FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON work_pins
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON work_pins TO palemo_app;
