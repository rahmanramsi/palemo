ALTER TABLE reviews NO FORCE ROW LEVEL SECURITY;
ALTER TABLE review_reviewers NO FORCE ROW LEVEL SECURITY;
ALTER TABLE reviews DISABLE TRIGGER USER;
ALTER TABLE review_reviewers DISABLE TRIGGER USER;
DELETE FROM review_reviewers rr
USING reviews r
WHERE r.tenant_id = rr.tenant_id AND r.id = rr.review_id AND r.status = 'withdrawn';
DELETE FROM reviews WHERE status = 'withdrawn';
ALTER TABLE review_reviewers ENABLE TRIGGER USER;
ALTER TABLE reviews ENABLE TRIGGER USER;
ALTER TABLE review_reviewers FORCE ROW LEVEL SECURITY;
ALTER TABLE reviews FORCE ROW LEVEL SECURITY;

ALTER TABLE reviews DROP CONSTRAINT reviews_decided_by_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_check
    CHECK ((status = 'pending') = (decided_by IS NULL));

ALTER TABLE reviews DROP CONSTRAINT reviews_status_check;
ALTER TABLE reviews ADD CONSTRAINT reviews_status_check
    CHECK (status IN ('pending', 'approved', 'revision_requested', 'rejected'));
