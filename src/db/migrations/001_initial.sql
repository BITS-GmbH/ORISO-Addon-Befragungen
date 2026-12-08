-- Questionnaires (instruments for counselling, evaluations), their revisions, releases to
-- clients and responses. JSON is stored as text and parsed by the add-on.
CREATE TABLE questionnaires (
	id VARCHAR(32) NOT NULL PRIMARY KEY,
	kind VARCHAR(20) NOT NULL,
	status VARCHAR(20) NOT NULL DEFAULT 'draft',
	revision INT NOT NULL DEFAULT 1,
	audience LONGTEXT NOT NULL,
	starts_at DATETIME(3) NULL,
	ends_at DATETIME(3) NULL,
	created_by VARCHAR(64) NOT NULL,
	created_at DATETIME(3) NOT NULL,
	updated_at DATETIME(3) NOT NULL,
	KEY questionnaires_kind_status (kind, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE revisions (
	questionnaire_id VARCHAR(32) NOT NULL,
	revision INT NOT NULL,
	definition LONGTEXT NOT NULL,
	created_at DATETIME(3) NOT NULL,
	PRIMARY KEY (questionnaire_id, revision),
	CONSTRAINT revisions_questionnaire FOREIGN KEY (questionnaire_id) REFERENCES questionnaires (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE assignments (
	id VARCHAR(32) NOT NULL PRIMARY KEY,
	questionnaire_id VARCHAR(32) NOT NULL,
	tenant_id BIGINT NOT NULL,
	asker_id VARCHAR(64) NOT NULL,
	session_id BIGINT NULL,
	agency_id BIGINT NULL,
	released_by VARCHAR(64) NOT NULL,
	released_at DATETIME(3) NOT NULL,
	opened_at DATETIME(3) NULL,
	revoked_at DATETIME(3) NULL,
	KEY assignments_asker (tenant_id, asker_id),
	KEY assignments_questionnaire (questionnaire_id),
	CONSTRAINT assignments_questionnaire FOREIGN KEY (questionnaire_id) REFERENCES questionnaires (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE responses (
	id VARCHAR(32) NOT NULL PRIMARY KEY,
	questionnaire_id VARCHAR(32) NOT NULL,
	revision INT NOT NULL,
	assignment_id VARCHAR(32) NULL,
	tenant_id BIGINT NOT NULL,
	user_id VARCHAR(64) NOT NULL,
	role VARCHAR(20) NOT NULL,
	status VARCHAR(20) NOT NULL DEFAULT 'draft',
	answers LONGTEXT NOT NULL,
	page INT NOT NULL DEFAULT 0,
	metadata LONGTEXT NOT NULL,
	started_at DATETIME(3) NOT NULL,
	updated_at DATETIME(3) NOT NULL,
	submitted_at DATETIME(3) NULL,
	-- One response per evaluation and person; released questionnaires are unique per release.
	evaluation_key VARCHAR(100) AS (IF(assignment_id IS NULL, CONCAT(questionnaire_id, ':', user_id), NULL)) PERSISTENT,
	UNIQUE KEY responses_assignment (assignment_id),
	UNIQUE KEY responses_evaluation (evaluation_key),
	KEY responses_questionnaire (questionnaire_id, status),
	KEY responses_user (user_id),
	CONSTRAINT responses_questionnaire FOREIGN KEY (questionnaire_id) REFERENCES questionnaires (id),
	CONSTRAINT responses_assignment FOREIGN KEY (assignment_id) REFERENCES assignments (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
