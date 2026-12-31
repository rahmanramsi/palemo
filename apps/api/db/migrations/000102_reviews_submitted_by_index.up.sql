CREATE INDEX CONCURRENTLY reviews_submitted_by_idx ON reviews (tenant_id, submitted_by, task_id);
