import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

/** Questionnaires for counselling (released per client) and evaluations (addressed to groups). */
export const KINDS = ['instrument', 'evaluation'];
export const STATUSES = ['draft', 'active', 'closed'];

const parse = (text, fallback) => {
	try {
		return text ? JSON.parse(text) : fallback;
	} catch {
		return fallback;
	}
};

const newId = () => randomUUID().replace(/-/g, '').slice(0, 16);

export const openStore = (file) => {
	if (file !== ':memory:') {
		mkdirSync(dirname(file), { recursive: true });
	}
	const db = new DatabaseSync(file);
	db.exec(`
		PRAGMA foreign_keys = ON;
		CREATE TABLE IF NOT EXISTS questionnaires (
			id TEXT PRIMARY KEY,
			kind TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'draft',
			revision INTEGER NOT NULL DEFAULT 1,
			audience TEXT NOT NULL DEFAULT '{}',
			starts_at TEXT,
			ends_at TEXT,
			created_by TEXT NOT NULL,
			created_at TEXT NOT NULL,
			updated_at TEXT NOT NULL
		);
		CREATE TABLE IF NOT EXISTS revisions (
			questionnaire_id TEXT NOT NULL REFERENCES questionnaires (id) ON DELETE CASCADE,
			revision INTEGER NOT NULL,
			definition TEXT NOT NULL,
			created_at TEXT NOT NULL,
			PRIMARY KEY (questionnaire_id, revision)
		);
		CREATE TABLE IF NOT EXISTS assignments (
			id TEXT PRIMARY KEY,
			questionnaire_id TEXT NOT NULL REFERENCES questionnaires (id),
			tenant_id INTEGER NOT NULL,
			asker_id TEXT NOT NULL,
			session_id INTEGER,
			agency_id INTEGER,
			released_by TEXT NOT NULL,
			released_at TEXT NOT NULL,
			opened_at TEXT,
			revoked_at TEXT
		);
		CREATE INDEX IF NOT EXISTS assignments_asker ON assignments (tenant_id, asker_id);
		CREATE TABLE IF NOT EXISTS responses (
			id TEXT PRIMARY KEY,
			questionnaire_id TEXT NOT NULL REFERENCES questionnaires (id),
			revision INTEGER NOT NULL,
			assignment_id TEXT REFERENCES assignments (id),
			tenant_id INTEGER NOT NULL,
			user_id TEXT NOT NULL,
			role TEXT NOT NULL,
			status TEXT NOT NULL DEFAULT 'draft',
			answers TEXT NOT NULL DEFAULT '{}',
			page INTEGER NOT NULL DEFAULT 0,
			metadata TEXT NOT NULL DEFAULT '{}',
			started_at TEXT NOT NULL,
			updated_at TEXT NOT NULL,
			submitted_at TEXT
		);
		CREATE UNIQUE INDEX IF NOT EXISTS responses_assignment ON responses (assignment_id) WHERE assignment_id IS NOT NULL;
		CREATE UNIQUE INDEX IF NOT EXISTS responses_evaluation ON responses (questionnaire_id, user_id) WHERE assignment_id IS NULL;
		CREATE INDEX IF NOT EXISTS responses_questionnaire ON responses (questionnaire_id, status);
	`);

	const q = {
		insertQuestionnaire: db.prepare(
			'INSERT INTO questionnaires (id, kind, status, revision, audience, starts_at, ends_at, created_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)'
		),
		updateQuestionnaire: db.prepare(
			'UPDATE questionnaires SET revision = ?, audience = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?'
		),
		setStatus: db.prepare('UPDATE questionnaires SET status = ?, updated_at = ? WHERE id = ?'),
		deleteQuestionnaire: db.prepare('DELETE FROM questionnaires WHERE id = ?'),
		insertRevision: db.prepare('INSERT INTO revisions (questionnaire_id, revision, definition, created_at) VALUES (?, ?, ?, ?)'),
		replaceRevision: db.prepare('UPDATE revisions SET definition = ?, created_at = ? WHERE questionnaire_id = ? AND revision = ?'),
		revision: db.prepare('SELECT definition FROM revisions WHERE questionnaire_id = ? AND revision = ?'),
		revisionsOf: db.prepare('SELECT revision, definition FROM revisions WHERE questionnaire_id = ? ORDER BY revision'),
		questionnaire: db.prepare(`
			SELECT q.*, r.definition FROM questionnaires q
			JOIN revisions r ON r.questionnaire_id = q.id AND r.revision = q.revision
			WHERE q.id = ?`),
		questionnaires: db.prepare(`
			SELECT q.*, r.definition,
				(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'submitted') AS submitted,
				(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'draft') AS in_progress,
				(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'declined') AS declined,
				(SELECT COUNT(*) FROM assignments a WHERE a.questionnaire_id = q.id) AS released
			FROM questionnaires q
			JOIN revisions r ON r.questionnaire_id = q.id AND r.revision = q.revision
			ORDER BY q.created_at DESC`),
		activeOfKind: db.prepare(`
			SELECT q.*, r.definition FROM questionnaires q
			JOIN revisions r ON r.questionnaire_id = q.id AND r.revision = q.revision
			WHERE q.kind = ? AND q.status = 'active' ORDER BY q.created_at`),
		usage: db.prepare(`
			SELECT (SELECT COUNT(*) FROM assignments WHERE questionnaire_id = ?) + (SELECT COUNT(*) FROM responses WHERE questionnaire_id = ?) AS n`),

		insertAssignment: db.prepare(
			'INSERT INTO assignments (id, questionnaire_id, tenant_id, asker_id, session_id, agency_id, released_by, released_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
		),
		assignment: db.prepare('SELECT * FROM assignments WHERE id = ?'),
		assignmentsOfAsker: db.prepare(`
			SELECT a.*, s.id AS response_id, s.status AS response_status, s.updated_at AS response_updated_at,
				s.submitted_at AS response_submitted_at, s.page AS response_page
			FROM assignments a LEFT JOIN responses s ON s.assignment_id = a.id
			WHERE a.tenant_id = ? AND a.asker_id = ? ORDER BY a.released_at DESC`),
		openAssignment: db.prepare(`
			SELECT a.* FROM assignments a LEFT JOIN responses s ON s.assignment_id = a.id
			WHERE a.questionnaire_id = ? AND a.tenant_id = ? AND a.asker_id = ? AND a.revoked_at IS NULL
				AND (s.status IS NULL OR s.status <> 'submitted')`),
		markOpened: db.prepare('UPDATE assignments SET opened_at = ? WHERE id = ? AND opened_at IS NULL'),
		revoke: db.prepare('UPDATE assignments SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL'),

		responseOfAssignment: db.prepare('SELECT * FROM responses WHERE assignment_id = ?'),
		responseOfEvaluation: db.prepare('SELECT * FROM responses WHERE questionnaire_id = ? AND user_id = ? AND assignment_id IS NULL'),
		response: db.prepare('SELECT * FROM responses WHERE id = ?'),
		insertResponse: db.prepare(`
			INSERT INTO responses (id, questionnaire_id, revision, assignment_id, tenant_id, user_id, role, status, answers, page, metadata, started_at, updated_at, submitted_at)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
		updateResponse: db.prepare(
			'UPDATE responses SET status = ?, answers = ?, page = ?, metadata = ?, updated_at = ?, submitted_at = ? WHERE id = ?'
		),
		responsesOf: db.prepare("SELECT * FROM responses WHERE questionnaire_id = ? AND status = 'submitted' ORDER BY submitted_at"),

		deleteResponsesOfUser: db.prepare('DELETE FROM responses WHERE user_id = ?'),
		deleteResponsesOfAskerAssignments: db.prepare(
			'DELETE FROM responses WHERE assignment_id IN (SELECT id FROM assignments WHERE asker_id = ?)'
		),
		deleteAssignmentsOfAsker: db.prepare('DELETE FROM assignments WHERE asker_id = ?'),
		forgetReleaser: db.prepare("UPDATE assignments SET released_by = 'deleted' WHERE released_by = ?"),
		forgetAuthor: db.prepare("UPDATE questionnaires SET created_by = 'deleted' WHERE created_by = ?"),
		counts: db.prepare(`
			SELECT
				(SELECT COUNT(*) FROM assignments WHERE tenant_id = ?) AS released,
				(SELECT COUNT(*) FROM responses WHERE tenant_id = ? AND assignment_id IS NOT NULL AND status = 'submitted') AS submitted,
				(SELECT COUNT(*) FROM responses WHERE tenant_id = ? AND assignment_id IS NULL AND status = 'submitted') AS evaluations
		`)
	};

	const toQuestionnaire = (row) =>
		row && {
			id: row.id,
			kind: row.kind,
			status: row.status,
			revision: row.revision,
			definition: parse(row.definition, null),
			audience: parse(row.audience, {}),
			startsAt: row.starts_at,
			endsAt: row.ends_at,
			createdBy: row.created_by,
			createdAt: row.created_at,
			updatedAt: row.updated_at,
			...(row.submitted !== undefined
				? { counts: { submitted: row.submitted, inProgress: row.in_progress, declined: row.declined, released: row.released } }
				: {})
		};

	const toAssignment = (row) =>
		row && {
			id: row.id,
			questionnaireId: row.questionnaire_id,
			tenantId: row.tenant_id,
			askerId: row.asker_id,
			sessionId: row.session_id,
			agencyId: row.agency_id,
			releasedBy: row.released_by,
			releasedAt: row.released_at,
			openedAt: row.opened_at,
			revokedAt: row.revoked_at,
			...(row.response_status !== undefined
				? {
						response: row.response_id
							? {
									id: row.response_id,
									status: row.response_status,
									updatedAt: row.response_updated_at,
									submittedAt: row.response_submitted_at,
									page: row.response_page
								}
							: null
					}
				: {})
		};

	const toResponse = (row) =>
		row && {
			id: row.id,
			questionnaireId: row.questionnaire_id,
			revision: row.revision,
			assignmentId: row.assignment_id,
			tenantId: row.tenant_id,
			userId: row.user_id,
			role: row.role,
			status: row.status,
			answers: parse(row.answers, {}),
			page: row.page,
			metadata: parse(row.metadata, {}),
			startedAt: row.started_at,
			updatedAt: row.updated_at,
			submittedAt: row.submitted_at
		};

	const transaction = (work) => {
		db.exec('BEGIN');
		try {
			const result = work();
			db.exec('COMMIT');
			return result;
		} catch (error) {
			db.exec('ROLLBACK');
			throw error;
		}
	};

	const questionnaire = (id) => toQuestionnaire(q.questionnaire.get(id));

	return {
		createQuestionnaire({ kind, definition, audience = {}, startsAt = null, endsAt = null, by, at = new Date().toISOString() }) {
			const id = newId();
			transaction(() => {
				q.insertQuestionnaire.run(id, kind, 'draft', JSON.stringify(audience), startsAt, endsAt, by, at, at);
				q.insertRevision.run(id, 1, JSON.stringify(definition), at);
			});
			return questionnaire(id);
		},
		/**
		 * Saves a new definition and settings. A draft is changed in place; once published, a changed
		 * definition becomes a new revision, so responses keep the questions they were given.
		 */
		updateQuestionnaire(id, { definition, audience, startsAt, endsAt, at = new Date().toISOString() }) {
			const current = questionnaire(id);
			if (!current) {
				return null;
			}
			transaction(() => {
				let revision = current.revision;
				if (JSON.stringify(definition) !== JSON.stringify(current.definition)) {
					if (current.status === 'draft' && Number(q.usage.get(id, id).n) === 0) {
						q.replaceRevision.run(JSON.stringify(definition), at, id, revision);
					} else {
						revision += 1;
						q.insertRevision.run(id, revision, JSON.stringify(definition), at);
					}
				}
				q.updateQuestionnaire.run(revision, JSON.stringify(audience ?? current.audience), startsAt ?? null, endsAt ?? null, at, id);
			});
			return questionnaire(id);
		},
		setStatus(id, status, at = new Date().toISOString()) {
			q.setStatus.run(status, at, id);
			return questionnaire(id);
		},
		/** Removes a questionnaire nobody has received yet; false otherwise. */
		deleteQuestionnaire(id) {
			if (Number(q.usage.get(id, id).n) > 0) {
				return false;
			}
			return Number(q.deleteQuestionnaire.run(id).changes) > 0;
		},
		isUsed(id) {
			return Number(q.usage.get(id, id).n) > 0;
		},
		questionnaire,
		questionnaires() {
			return q.questionnaires.all().map(toQuestionnaire);
		},
		active(kind) {
			return q.activeOfKind.all(kind).map(toQuestionnaire);
		},
		definitionAt(id, revision) {
			return parse(q.revision.get(id, revision)?.definition, null);
		},
		revisions(id) {
			return q.revisionsOf.all(id).map((row) => ({ revision: row.revision, definition: parse(row.definition, null) }));
		},

		/** Releases a questionnaire to a client unless an unfinished release exists; returns it and whether it is new. */
		release({ questionnaireId, tenantId, askerId, sessionId = null, agencyId = null, by, at = new Date().toISOString() }) {
			const open = q.openAssignment.get(questionnaireId, tenantId, askerId);
			if (open) {
				return { assignment: toAssignment(open), created: false };
			}
			const id = newId();
			q.insertAssignment.run(id, questionnaireId, tenantId, askerId, sessionId, agencyId, by, at);
			return { assignment: toAssignment(q.assignment.get(id)), created: true };
		},
		assignment(id) {
			return toAssignment(q.assignment.get(id));
		},
		assignmentsOfAsker(tenantId, askerId) {
			return q.assignmentsOfAsker.all(tenantId, askerId).map(toAssignment);
		},
		markOpened(id, at = new Date().toISOString()) {
			q.markOpened.run(at, id);
		},
		revoke(id, at = new Date().toISOString()) {
			return Number(q.revoke.run(at, id).changes) > 0;
		},

		responseOfAssignment(assignmentId) {
			return toResponse(q.responseOfAssignment.get(assignmentId));
		},
		responseOfEvaluation(questionnaireId, userId) {
			return toResponse(q.responseOfEvaluation.get(questionnaireId, userId));
		},
		/** Creates or updates the response of one person; `key` is an assignment or an evaluation. */
		saveResponse(
			existing,
			{ questionnaireId, revision, assignmentId = null, tenantId, userId, role },
			{ status, answers, page = 0, metadata = {} },
			at = new Date().toISOString()
		) {
			const submittedAt = status === 'submitted' ? at : null;
			if (existing) {
				q.updateResponse.run(status, JSON.stringify(answers), page, JSON.stringify(metadata), at, submittedAt, existing.id);
				return toResponse(q.response.get(existing.id));
			}
			const id = newId();
			q.insertResponse.run(
				id,
				questionnaireId,
				revision,
				assignmentId,
				tenantId,
				userId,
				role,
				status,
				JSON.stringify(answers),
				page,
				JSON.stringify(metadata),
				at,
				at,
				submittedAt
			);
			return toResponse(q.response.get(id));
		},
		submittedResponses(questionnaireId) {
			return q.responsesOf.all(questionnaireId).map(toResponse);
		},

		/** Removes everything a deleted person answered or was given; unknown ids are fine. */
		deleteUser(userId) {
			return transaction(
				() =>
					Number(q.deleteResponsesOfUser.run(userId).changes) +
					Number(q.deleteResponsesOfAskerAssignments.run(userId).changes) +
					Number(q.deleteAssignmentsOfAsker.run(userId).changes) +
					Number(q.forgetReleaser.run(userId).changes) +
					Number(q.forgetAuthor.run(userId).changes)
			);
		},
		statistics(tenantId) {
			const row = q.counts.get(tenantId, tenantId, tenantId);
			return { released: row.released, submitted: row.submitted, evaluations: row.evaluations };
		},
		close() {
			db.close();
		}
	};
};
