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

/** ISO string from a DATETIME column; null stays null. */
const iso = (value) => (value == null ? null : new Date(value).toISOString());

/** DATETIME parameter from an ISO string or Date; null stays null. */
const at = (value) => (value == null ? null : new Date(value));

const toQuestionnaire = (row) =>
	row && {
		id: row.id,
		kind: row.kind,
		status: row.status,
		revision: row.revision,
		definition: parse(row.definition, null),
		audience: parse(row.audience, {}),
		ownerTenantId: row.owner_tenant_id ?? null,
		startsAt: iso(row.starts_at),
		endsAt: iso(row.ends_at),
		createdBy: row.created_by,
		createdAt: iso(row.created_at),
		updatedAt: iso(row.updated_at),
		...(row.submitted !== undefined
			? {
					counts: {
						submitted: Number(row.submitted),
						inProgress: Number(row.in_progress),
						declined: Number(row.declined),
						released: Number(row.released),
						invited: Number(row.invited ?? 0)
					}
				}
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
		releasedAt: iso(row.released_at),
		openedAt: iso(row.opened_at),
		revokedAt: iso(row.revoked_at),
		clientProfile: parse(row.client_profile, null),
		releaseAnswers: parse(row.release_answers, {}),
		remindedAt: iso(row.reminded_at),
		informal: row.informal === null || row.informal === undefined ? null : Boolean(row.informal),
		...(row.response_status !== undefined
			? {
					response: row.response_id
						? {
								id: row.response_id,
								status: row.response_status,
								updatedAt: iso(row.response_updated_at),
								submittedAt: iso(row.response_submitted_at),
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
		startedAt: iso(row.started_at),
		updatedAt: iso(row.updated_at),
		submittedAt: iso(row.submitted_at)
	};

const QUESTIONNAIRE = `
	SELECT q.*, r.definition FROM questionnaires q
	JOIN revisions r ON r.questionnaire_id = q.id AND r.revision = q.revision`;

/** The add-on's data in its MariaDB schema (see `db/migrations`); every method is async. */
export const createStore = (pool) => {
	const one = async (sql, params) => (await pool.query(sql, params))[0];
	const all = (sql, params) => pool.query(sql, params);

	const transaction = async (work) => {
		const connection = await pool.getConnection();
		try {
			await connection.beginTransaction();
			const result = await work(connection);
			await connection.commit();
			return result;
		} catch (error) {
			await connection.rollback().catch(() => undefined);
			throw error;
		} finally {
			await connection.release();
		}
	};

	const usage = async (id, db = pool) => {
		const [row] = await db.query(
			`SELECT (SELECT COUNT(*) FROM assignments WHERE questionnaire_id = ?)
				+ (SELECT COUNT(*) FROM responses WHERE questionnaire_id = ?) AS n`,
			[id, id]
		);
		return Number(row.n);
	};

	const questionnaire = async (id) => toQuestionnaire(await one(`${QUESTIONNAIRE} WHERE q.id = ?`, [id]));

	return {
		async createQuestionnaire({
			kind,
			definition,
			audience = {},
			startsAt = null,
			endsAt = null,
			ownerTenantId = null,
			by,
			at: when = new Date().toISOString()
		}) {
			const id = newId();
			await transaction(async (db) => {
				await db.query(
					'INSERT INTO questionnaires (id, kind, status, revision, audience, starts_at, ends_at, owner_tenant_id, created_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)',
					[id, kind, 'draft', JSON.stringify(audience), at(startsAt), at(endsAt), ownerTenantId, by, at(when), at(when)]
				);
				await db.query('INSERT INTO revisions (questionnaire_id, revision, definition, created_at) VALUES (?, 1, ?, ?)', [
					id,
					JSON.stringify(definition),
					at(when)
				]);
			});
			return questionnaire(id);
		},
		/**
		 * Saves a new definition and settings. A draft nobody received is changed in place; otherwise
		 * a changed definition becomes a new revision, so responses keep the questions they were given.
		 */
		async updateQuestionnaire(id, { definition, audience, startsAt, endsAt, at: when = new Date().toISOString() }) {
			const current = await questionnaire(id);
			if (!current) {
				return null;
			}
			await transaction(async (db) => {
				let revision = current.revision;
				if (JSON.stringify(definition) !== JSON.stringify(current.definition)) {
					if (current.status === 'draft' && (await usage(id, db)) === 0) {
						await db.query('UPDATE revisions SET definition = ?, created_at = ? WHERE questionnaire_id = ? AND revision = ?', [
							JSON.stringify(definition),
							at(when),
							id,
							revision
						]);
					} else {
						revision += 1;
						await db.query('INSERT INTO revisions (questionnaire_id, revision, definition, created_at) VALUES (?, ?, ?, ?)', [
							id,
							revision,
							JSON.stringify(definition),
							at(when)
						]);
					}
				}
				await db.query('UPDATE questionnaires SET revision = ?, audience = ?, starts_at = ?, ends_at = ?, updated_at = ? WHERE id = ?', [
					revision,
					JSON.stringify(audience ?? current.audience),
					at(startsAt),
					at(endsAt),
					at(when),
					id
				]);
			});
			return questionnaire(id);
		},
		/**
		 * Creates a questionnaire the add-on brings along, published, unless this preset was created
		 * before (also when an admin deleted it since). Returns the questionnaire or null.
		 */
		async seedPreset({ key, kind, definition, at: when = new Date().toISOString() }) {
			const id = newId();
			const created = await transaction(async (db) => {
				const marked = await db.query('INSERT IGNORE INTO presets (preset_key, questionnaire_id, seeded_at, definition) VALUES (?, ?, ?, ?)', [
					key,
					id,
					at(when),
					JSON.stringify(definition)
				]);
				if (Number(marked.affectedRows) === 0) {
					return false;
				}
				await db.query(
					'INSERT INTO questionnaires (id, kind, status, revision, audience, starts_at, ends_at, created_by, created_at, updated_at) VALUES (?, ?, ?, 1, ?, NULL, NULL, ?, ?, ?)',
					[id, kind, 'active', '{}', 'preset', at(when), at(when)]
				);
				await db.query('INSERT INTO revisions (questionnaire_id, revision, definition, created_at) VALUES (?, 1, ?, ?)', [id, JSON.stringify(definition), at(when)]);
				return true;
			});
			return created ? questionnaire(id) : null;
		},
		/**
		 * Brings a preset created before up to a newer definition of the add-on: a new revision, so
		 * responses keep theirs. Only when no admin changed it since; a deleted one stays deleted.
		 * Returns 'updated', 'changed by admin' or null (nothing to do).
		 */
		async refreshPreset({ key, definition, at: when = new Date().toISOString() }) {
			const row = await one('SELECT questionnaire_id, definition FROM presets WHERE preset_key = ?', [key]);
			const current = row && (await questionnaire(row.questionnaire_id));
			if (!current) {
				return null;
			}
			const seeded =
				row.definition ?? (await one('SELECT definition FROM revisions WHERE questionnaire_id = ? AND revision = 1', [current.id]))?.definition;
			const canonical = (text) => JSON.stringify(parse(text, null));
			const next = JSON.stringify(definition);
			if (canonical(seeded) === next) {
				return null;
			}
			if (JSON.stringify(current.definition) !== canonical(seeded)) {
				return 'changed by admin';
			}
			await this.updateQuestionnaire(current.id, {
				definition,
				audience: current.audience,
				startsAt: current.startsAt,
				endsAt: current.endsAt,
				at: when
			});
			await pool.query('UPDATE presets SET definition = ? WHERE preset_key = ?', [next, key]);
			return 'updated';
		},
		async setStatus(id, status, when = new Date().toISOString()) {
			await pool.query('UPDATE questionnaires SET status = ?, updated_at = ? WHERE id = ?', [status, at(when), id]);
			return questionnaire(id);
		},
		/** Removes a questionnaire nobody has received yet; false otherwise. */
		async deleteQuestionnaire(id) {
			return transaction(async (db) => {
				if ((await usage(id, db)) > 0) {
					return false;
				}
				const result = await db.query('DELETE FROM questionnaires WHERE id = ?', [id]);
				return Number(result.affectedRows) > 0;
			});
		},
		async isUsed(id) {
			return (await usage(id)) > 0;
		},
		questionnaire,
		async questionnaires() {
			const rows = await all(`
				SELECT q.*, r.definition,
					(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'submitted') AS submitted,
					(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'draft') AS in_progress,
					(SELECT COUNT(*) FROM responses s WHERE s.questionnaire_id = q.id AND s.status = 'declined') AS declined,
					(SELECT COUNT(*) FROM assignments a WHERE a.questionnaire_id = q.id) AS released,
					(SELECT COUNT(*) FROM invitations i WHERE i.questionnaire_id = q.id) AS invited
				FROM questionnaires q
				JOIN revisions r ON r.questionnaire_id = q.id AND r.revision = q.revision
				ORDER BY q.created_at DESC, q.id`);
			return rows.map(toQuestionnaire);
		},
		async active(kind) {
			return (await all(`${QUESTIONNAIRE} WHERE q.kind = ? AND q.status = 'active' ORDER BY q.created_at, q.id`, [kind])).map(
				toQuestionnaire
			);
		},
		async definitionAt(id, revision) {
			return parse((await one('SELECT definition FROM revisions WHERE questionnaire_id = ? AND revision = ?', [id, revision]))?.definition, null);
		},
		async revisions(id) {
			const rows = await all('SELECT revision, definition FROM revisions WHERE questionnaire_id = ? ORDER BY revision', [id]);
			return rows.map((row) => ({ revision: row.revision, definition: parse(row.definition, null) }));
		},

		/**
		 * Releases a questionnaire to a client unless an unfinished release exists; returns it and
		 * whether it is new. `clientProfile` is the registration data the counsellor saw,
		 * `releaseAnswers` their answers to the pages filled in at the release.
		 */
		async release({
			questionnaireId,
			tenantId,
			askerId,
			sessionId = null,
			agencyId = null,
			clientProfile = null,
			releaseAnswers = {},
			informal = null,
			by,
			at: when = new Date().toISOString()
		}) {
			return transaction(async (db) => {
				const [open] = await db.query(
					`SELECT a.* FROM assignments a LEFT JOIN responses s ON s.assignment_id = a.id
					WHERE a.questionnaire_id = ? AND a.tenant_id = ? AND a.asker_id = ? AND a.revoked_at IS NULL
						AND (s.status IS NULL OR s.status <> 'submitted')
					FOR UPDATE`,
					[questionnaireId, tenantId, askerId]
				);
				if (open) {
					return { assignment: toAssignment(open), created: false };
				}
				const id = newId();
				await db.query(
					'INSERT INTO assignments (id, questionnaire_id, tenant_id, asker_id, session_id, agency_id, client_profile, release_answers, informal, released_by, released_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
					[
						id,
						questionnaireId,
						tenantId,
						askerId,
						sessionId,
						agencyId,
						clientProfile ? JSON.stringify(clientProfile) : null,
						JSON.stringify(releaseAnswers ?? {}),
						informal,
						by,
						at(when)
					]
				);
				const [row] = await db.query('SELECT * FROM assignments WHERE id = ?', [id]);
				return { assignment: toAssignment(row), created: true };
			});
		},
		/** The questionnaire a preset was seeded as, or null. */
		async presetQuestionnaireId(key) {
			return (await one('SELECT questionnaire_id FROM presets WHERE preset_key = ?', [key]))?.questionnaire_id ?? null;
		},
		async assignment(id) {
			return toAssignment(await one('SELECT * FROM assignments WHERE id = ?', [id]));
		},
		async assignmentsOfAsker(tenantId, askerId) {
			const rows = await all(
				`SELECT a.*, s.id AS response_id, s.status AS response_status, s.updated_at AS response_updated_at,
					s.submitted_at AS response_submitted_at, s.page AS response_page
				FROM assignments a LEFT JOIN responses s ON s.assignment_id = a.id
				WHERE a.tenant_id = ? AND a.asker_id = ? ORDER BY a.released_at DESC, a.id`,
				[tenantId, askerId]
			);
			return rows.map((row) => toAssignment({ ...row, response_status: row.response_status ?? null }));
		},
		async markOpened(id, when = new Date().toISOString()) {
			await pool.query('UPDATE assignments SET opened_at = ? WHERE id = ? AND opened_at IS NULL', [at(when), id]);
		},
		/** Releases of a questionnaire from this time span that are open, not sent and not reminded. */
		async unansweredReleases(questionnaireId, { from, until }) {
			const rows = await all(
				`SELECT a.* FROM assignments a LEFT JOIN responses s ON s.assignment_id = a.id
				WHERE a.questionnaire_id = ? AND a.released_at > ? AND a.released_at <= ?
					AND a.revoked_at IS NULL AND a.reminded_at IS NULL AND (s.status IS NULL OR s.status <> 'submitted')
				ORDER BY a.released_at, a.id`,
				[questionnaireId, at(from), at(until)]
			);
			return rows.map(toAssignment);
		},
		/** Marks the one reminder of a release as sent; false when it was sent already. */
		async markReminded(id, when = new Date().toISOString()) {
			const result = await pool.query('UPDATE assignments SET reminded_at = ? WHERE id = ? AND reminded_at IS NULL', [at(when), id]);
			return Number(result.affectedRows) > 0;
		},
		/** Takes a reminder back when it could not be delivered, so the counsellor can try again. */
		async unmarkReminded(id) {
			await pool.query('UPDATE assignments SET reminded_at = NULL WHERE id = ?', [id]);
		},
		async revoke(id, when = new Date().toISOString()) {
			const result = await pool.query('UPDATE assignments SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL', [at(when), id]);
			return Number(result.affectedRows) > 0;
		},

		async responseOfAssignment(assignmentId) {
			return toResponse(await one('SELECT * FROM responses WHERE assignment_id = ?', [assignmentId]));
		},
		async responseOfEvaluation(questionnaireId, userId) {
			return toResponse(
				await one('SELECT * FROM responses WHERE questionnaire_id = ? AND user_id = ? AND assignment_id IS NULL', [questionnaireId, userId])
			);
		},
		/** Creates or updates the response of one person to a release or an evaluation. */
		async saveResponse(
			existing,
			{ questionnaireId, revision, assignmentId = null, tenantId, userId, role },
			{ status, answers, page = 0, metadata = {} },
			when = new Date().toISOString()
		) {
			const submittedAt = status === 'submitted' ? at(when) : null;
			if (existing) {
				await pool.query('UPDATE responses SET status = ?, answers = ?, page = ?, metadata = ?, updated_at = ?, submitted_at = ? WHERE id = ?', [
					status,
					JSON.stringify(answers),
					page,
					JSON.stringify(metadata),
					at(when),
					submittedAt,
					existing.id
				]);
				return toResponse(await one('SELECT * FROM responses WHERE id = ?', [existing.id]));
			}
			const id = newId();
			await pool.query(
				`INSERT INTO responses (id, questionnaire_id, revision, assignment_id, tenant_id, user_id, role, status, answers, page, metadata, started_at, updated_at, submitted_at)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				[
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
					at(when),
					at(when),
					submittedAt
				]
			);
			return toResponse(await one('SELECT * FROM responses WHERE id = ?', [id]));
		},
		/**
		 * The responses of the export: submitted ones and those begun but not sent (drafts), with
		 * the date of the release for released questionnaires (`releasedAt`).
		 */
		async exportResponses(questionnaireId) {
			const rows = await all(
				`SELECT s.*, COALESCE(a.released_at, i.invited_at) AS released_at FROM responses s
				LEFT JOIN assignments a ON a.id = s.assignment_id
				LEFT JOIN invitations i ON s.assignment_id IS NULL AND i.questionnaire_id = s.questionnaire_id AND i.user_id = s.user_id
				WHERE s.questionnaire_id = ? AND s.status IN ('submitted', 'draft') ORDER BY s.started_at, s.id`,
				[questionnaireId]
			);
			return rows.map((row) => ({ ...toResponse(row), releasedAt: iso(row.released_at) }));
		},
		/** The evaluations a person was invited to, as a map of questionnaire id to the date. */
		async invitationsOf(userId) {
			const rows = await all('SELECT questionnaire_id, invited_at FROM invitations WHERE user_id = ?', [userId]);
			return new Map(rows.map((row) => [row.questionnaire_id, iso(row.invited_at)]));
		},
		/**
		 * Invites a person unless the evaluation has reached its `limit`; returns the date of the
		 * invitation, or null when it is full. Inviting twice keeps the first date.
		 */
		async invite({ questionnaireId, userId, tenantId, limit, at: when = new Date().toISOString() }) {
			return transaction(async (db) => {
				const [existing] = await db.query('SELECT invited_at FROM invitations WHERE questionnaire_id = ? AND user_id = ?', [questionnaireId, userId]);
				if (existing) {
					return iso(existing.invited_at);
				}
				if (limit) {
					// Serialises the invitations of one evaluation so the limit holds.
					await db.query('SELECT id FROM questionnaires WHERE id = ? FOR UPDATE', [questionnaireId]);
					const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM invitations WHERE questionnaire_id = ?', [questionnaireId]);
					if (Number(n) >= limit) {
						return null;
					}
				}
				await db.query('INSERT IGNORE INTO invitations (questionnaire_id, user_id, tenant_id, invited_at) VALUES (?, ?, ?, ?)', [questionnaireId, userId, tenantId, at(when)]);
				return when;
			});
		},
		/** What the add-on knows of a person's evaluations, for the criteria of an audience. */
		async evaluationHistory(userId) {
			const row = await one(
				`SELECT
					(SELECT COUNT(*) FROM invitations WHERE user_id = ?) AS invited,
					(SELECT COUNT(*) FROM responses WHERE user_id = ? AND assignment_id IS NULL AND status = 'submitted') AS submitted,
					(SELECT COUNT(*) FROM responses WHERE user_id = ? AND assignment_id IS NULL AND status = 'declined') AS declined,
					(SELECT MAX(submitted_at) FROM responses WHERE user_id = ? AND assignment_id IS NULL AND status = 'submitted') AS last_submitted`,
				[userId, userId, userId, userId]
			);
			return { invited: Number(row.invited), submitted: Number(row.submitted), declined: Number(row.declined), lastSubmittedAt: iso(row.last_submitted) };
		},
		/** The same for everybody who has any, by user id. */
		async evaluationHistories() {
			const [invited, answered] = await Promise.all([
				all('SELECT user_id, COUNT(*) AS n FROM invitations GROUP BY user_id'),
				all(
					`SELECT user_id, SUM(status = 'submitted') AS submitted, SUM(status = 'declined') AS declined,
						MAX(IF(status = 'submitted', submitted_at, NULL)) AS last_submitted
					 FROM responses WHERE assignment_id IS NULL GROUP BY user_id`
				)
			]);
			const histories = new Map();
			const of = (userId) => {
				if (!histories.has(userId)) {
					histories.set(userId, { invited: 0, submitted: 0, declined: 0, lastSubmittedAt: null });
				}
				return histories.get(userId);
			};
			invited.forEach((row) => (of(row.user_id).invited = Number(row.n)));
			answered.forEach((row) =>
				Object.assign(of(row.user_id), { submitted: Number(row.submitted), declined: Number(row.declined), lastSubmittedAt: iso(row.last_submitted) })
			);
			return histories;
		},
		async invitedUsers(questionnaireId) {
			return new Set((await all('SELECT user_id FROM invitations WHERE questionnaire_id = ?', [questionnaireId])).map((row) => row.user_id));
		},
		async optedOutUsers() {
			return new Set((await all('SELECT user_id FROM opt_outs')).map((row) => row.user_id));
		},
		/** Counsellors of a Träger who released a questionnaire. */
		async releasingCounsellors(tenantId) {
			return (await all('SELECT DISTINCT released_by FROM assignments WHERE tenant_id = ?', [tenantId])).map((row) => row.released_by);
		},
		async isOptedOut(userId) {
			return Boolean(await one('SELECT user_id FROM opt_outs WHERE user_id = ?', [userId]));
		},
		async setOptedOut(userId, optedOut, when = new Date().toISOString()) {
			await (optedOut
				? pool.query('INSERT IGNORE INTO opt_outs (user_id, opted_out_at) VALUES (?, ?)', [userId, at(when)])
				: pool.query('DELETE FROM opt_outs WHERE user_id = ?', [userId]));
		},
		async submittedResponses(questionnaireId) {
			const rows = await all("SELECT * FROM responses WHERE questionnaire_id = ? AND status = 'submitted' ORDER BY submitted_at, id", [questionnaireId]);
			return rows.map(toResponse);
		},

		/** Removes everything a deleted person answered or was given; unknown ids are fine. */
		async deleteUser(userId) {
			return transaction(async (db) => {
				let removed = 0;
				for (const [sql, params] of [
					['DELETE FROM responses WHERE user_id = ?', [userId]],
					['DELETE FROM responses WHERE assignment_id IN (SELECT id FROM assignments WHERE asker_id = ?)', [userId]],
					['DELETE FROM assignments WHERE asker_id = ?', [userId]],
					['DELETE FROM invitations WHERE user_id = ?', [userId]],
					['DELETE FROM opt_outs WHERE user_id = ?', [userId]],
					["UPDATE assignments SET released_by = 'deleted' WHERE released_by = ?", [userId]],
					["UPDATE questionnaires SET created_by = 'deleted' WHERE created_by = ?", [userId]]
				]) {
					removed += Number((await db.query(sql, params)).affectedRows);
				}
				return removed;
			});
		},
		async statistics(tenantId) {
			const row = await one(
				`SELECT
					(SELECT COUNT(*) FROM assignments WHERE tenant_id = ?) AS released,
					(SELECT COUNT(*) FROM responses WHERE tenant_id = ? AND assignment_id IS NOT NULL AND status = 'submitted') AS submitted,
					(SELECT COUNT(*) FROM responses WHERE tenant_id = ? AND assignment_id IS NULL AND status = 'submitted') AS evaluations`,
				[tenantId, tenantId, tenantId]
			);
			return { released: Number(row.released), submitted: Number(row.submitted), evaluations: Number(row.evaluations) };
		},
		close() {
			return pool.end();
		}
	};
};
