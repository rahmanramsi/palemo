ALTER TABLE reviews DROP CONSTRAINT reviews_status_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_status_check
    CHECK (status IN ('pending', 'approved', 'revision_requested', 'rejected', 'withdrawn'));

ALTER TABLE reviews DROP CONSTRAINT reviews_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_decided_by_check
    CHECK ((status IN ('pending', 'withdrawn')) = (decided_by IS NULL));
