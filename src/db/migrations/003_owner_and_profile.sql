-- Evaluations a Träger admin builds belong to that Träger (NULL: the global admins'). A release
-- keeps the registration data of the client profile the counsellor saw when releasing.
ALTER TABLE questionnaires ADD COLUMN owner_tenant_id BIGINT NULL;

ALTER TABLE questionnaires ADD KEY questionnaires_owner (owner_tenant_id);

ALTER TABLE assignments ADD COLUMN client_profile LONGTEXT NULL;
