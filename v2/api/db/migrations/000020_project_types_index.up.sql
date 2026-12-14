-- 000020 listProjectTypes (wave 5 integrate): distinct project types per tenant without a
-- heap scan. division_id is included so the dashboard visibility predicate is answered from
-- the index (index-only scan). Plain CREATE INDEX (testdb rejects the concurrent variant).
CREATE INDEX projects_type_idx ON projects (tenant_id, type, division_id)
    WHERE deleted_at IS NULL AND type IS NOT NULL;
