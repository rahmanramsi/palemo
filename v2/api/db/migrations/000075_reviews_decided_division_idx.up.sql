DROP INDEX reviews_decided_by_idx;
CREATE INDEX reviews_decided_by_idx ON reviews (tenant_id, decided_by, division_id, decided_at DESC, id DESC)
    WHERE decided_by IS NOT NULL;
