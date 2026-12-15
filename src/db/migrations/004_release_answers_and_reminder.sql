-- The answers the counsellor gives when releasing (pages "filled in at the release", e.g. "the
-- client ended the counselling early"), and when the client was reminded of an open release.
ALTER TABLE assignments ADD COLUMN release_answers LONGTEXT NULL;

ALTER TABLE assignments ADD COLUMN reminded_at DATETIME(3) NULL;
