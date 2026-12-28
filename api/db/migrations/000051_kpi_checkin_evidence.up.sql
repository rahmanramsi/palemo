SET LOCAL lock_timeout = '5s';

CREATE TABLE kpi_checkin_evidence (
    id           uuid        NOT NULL DEFAULT uuidv7() PRIMARY KEY,
    tenant_id    uuid        NOT NULL REFERENCES tenants (id),
    kpi_id       uuid        NOT NULL,
    checkin_id   uuid        NOT NULL,
    kind         text        NOT NULL CHECK (kind IN ('file', 'url', 'knowledge')),
    file_id      uuid,
    url          text        CHECK (url IS NULL OR (char_length(url) BETWEEN 8 AND 2048 AND url ~ '^https?://')),
    title        text        CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 200),
    knowledge_id uuid,
    created_by   uuid        NOT NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id),
    UNIQUE (tenant_id, file_id),
    CHECK ((kind = 'file') = (file_id IS NOT NULL)),
    CHECK ((kind = 'url') = (url IS NOT NULL)),
    CHECK ((kind = 'knowledge') = (knowledge_id IS NOT NULL)),
    FOREIGN KEY (tenant_id, checkin_id) REFERENCES kpi_checkins (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, kpi_id) REFERENCES kpis (tenant_id, id),
    FOREIGN KEY (tenant_id, file_id) REFERENCES stored_files (tenant_id, id),
    FOREIGN KEY (tenant_id, knowledge_id) REFERENCES knowledge_items (tenant_id, id),
    FOREIGN KEY (tenant_id, created_by) REFERENCES users (tenant_id, id)
);

CREATE INDEX kpi_checkin_evidence_checkin_idx ON kpi_checkin_evidence (tenant_id, checkin_id, created_at, id);
CREATE INDEX kpi_checkin_evidence_kpi_idx ON kpi_checkin_evidence (tenant_id, kpi_id);

ALTER TABLE kpi_checkin_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE kpi_checkin_evidence FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON kpi_checkin_evidence
    USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id());

GRANT SELECT, INSERT, DELETE ON kpi_checkin_evidence TO palemo_app;

CREATE FUNCTION kpi_checkin_evidence_release_file() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    UPDATE stored_files SET deleted_at = now()
    WHERE tenant_id = OLD.tenant_id AND id = OLD.file_id AND deleted_at IS NULL;
    RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION kpi_checkin_evidence_release_file() FROM PUBLIC;

CREATE TRIGGER kpi_checkin_evidence_release_file AFTER DELETE ON kpi_checkin_evidence
    FOR EACH ROW WHEN (OLD.file_id IS NOT NULL)
    EXECUTE FUNCTION kpi_checkin_evidence_release_file();
