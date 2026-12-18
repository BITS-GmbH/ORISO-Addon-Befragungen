-- When an evaluation was first shown to a person (the invitation: validity, limit, history and
-- the export), and who wants no further evaluations.
CREATE TABLE invitations (
	questionnaire_id VARCHAR(32) NOT NULL,
	user_id VARCHAR(64) NOT NULL,
	tenant_id BIGINT NOT NULL,
	invited_at DATETIME(3) NOT NULL,
	PRIMARY KEY (questionnaire_id, user_id),
	KEY invitations_user (user_id),
	CONSTRAINT invitations_questionnaire FOREIGN KEY (questionnaire_id) REFERENCES questionnaires (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE opt_outs (
	user_id VARCHAR(64) NOT NULL PRIMARY KEY,
	opted_out_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
