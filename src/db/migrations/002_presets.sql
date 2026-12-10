-- Questionnaires the add-on brings along (see src/presets). A row stays when its questionnaire is
-- deleted, so a preset an admin removed does not come back on the next start.
CREATE TABLE presets (
	preset_key VARCHAR(40) NOT NULL PRIMARY KEY,
	questionnaire_id VARCHAR(32) NOT NULL,
	seeded_at DATETIME(3) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
