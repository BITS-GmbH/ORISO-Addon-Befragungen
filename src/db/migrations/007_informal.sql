-- How the client is addressed ("du" or "Sie"), kept at the release for the reminder the add-on
-- sends on its own schedule, without a request that says so.
ALTER TABLE assignments ADD COLUMN informal BOOLEAN NULL;
