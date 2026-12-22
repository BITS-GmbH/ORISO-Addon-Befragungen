import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { BUILD, CASE_APP, EDITOR_APP, PARTICIPATE_APP, TENANT_EDITOR_APP, manifest } from './manifest.mjs';
import { profileOf } from './profile.mjs';
import { hasRole } from './auth.mjs';
import { KINDS } from './store.mjs';
import {
	cleanAnswers,
	cleanDefinition,
	cleanReleaseAnswers,
	counsellorPart,
	hasCounsellorPart,
	missingRequired,
	prefillAnswers,
	sharedWithCounsellor,
	summarize,
	withReleaseAnswers
} from './survey.mjs';
import { cleanAudience, createParticipants, criteriaOf, inSample, isRunning, matchesAudience, matchesCriteria, needsContext, roleOf, sourcesOf } from './audience.mjs';
import { Unavailable } from './platform.mjs';
import { ENCODINGS, encodeCsv, exportFileName, toCodedCsv, toCsv } from './export.mjs';
import {
	closedAudit,
	exportedAudit,
	isInformal,
	publishedAudit,
	releasedAudit,
	releaseNotification,
	remindedAudit,
	reminderNotification,
	revokedAudit,
	submittedAudit,
	submittedNotification
} from './messages.mjs';

const SERVICE_ROLE = 'addon-service';

/** A client who has not filled in a release is reminded once, at the earliest after these days. */
export const REMINDER_AFTER_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The preview of an audience asks the platform once per Träger and criterion. */
const MAX_COUNTED_TENANTS = 20;

/** When the add-on itself reminds the client of a release; null if it does not or no longer. */
const autoReminderAt = (questionnaire, assignment) => {
	const days = questionnaire.definition?.remindAfterDays;
	const open = questionnaire.status === 'active' && assignment.response?.status !== 'submitted' && !assignment.revokedAt && !assignment.remindedAt;
	return days && open ? new Date(Date.parse(assignment.releasedAt) + days * DAY_MS).toISOString() : null;
};

/** Pages for the counsellor need a release; an evaluation has none. */
const kindProblems = (kind, definition) =>
	kind === 'evaluation' && hasCounsellorPart(definition) ? ['Eine Evaluation kann keine Seiten für die Beratung haben.'] : [];

const send = (res, status, type, body, extra = {}) => {
	res.writeHead(status, { 'Content-Type': type, ...extra });
	res.end(body);
};

const json = (res, status, body) =>
	send(res, status, 'application/json; charset=utf-8', JSON.stringify(body), { 'Cache-Control': 'no-store' });

const readJson = async (req) => {
	let size = 0;
	const chunks = [];
	for await (const chunk of req) {
		size += chunk.length;
		if (size > 1024 * 1024) {
			throw Object.assign(new Error('too large'), { status: 413 });
		}
		chunks.push(chunk);
	}
	try {
		return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
	} catch {
		throw Object.assign(new Error('invalid json'), { status: 400 });
	}
};

/** The UI modules; `survey.mjs` is shared with the server. */
export const UI_FILES = {
	'/ui/entry.js': new URL('../ui/entry.js', import.meta.url),
	'/ui/common.js': new URL('../ui/common.js', import.meta.url),
	'/ui/runner.js': new URL('../ui/runner.js', import.meta.url),
	'/ui/participant.js': new URL('../ui/participant.js', import.meta.url),
	'/ui/case.js': new URL('../ui/case.js', import.meta.url),
	'/ui/admin.js': new URL('../ui/admin.js', import.meta.url),
	'/ui/styles.js': new URL('../ui/styles.js', import.meta.url),
	'/ui/survey.mjs': new URL('./survey.mjs', import.meta.url),
	'/ui/criteria.mjs': new URL('./criteria.mjs', import.meta.url),
	'/ui/icons/editor.svg': new URL('../ui/icons/editor.svg', import.meta.url)
};

/**
 * The UI file of a request path: `/ui/<file>` or, as the manifest points to it, `/ui/<build>/<file>`.
 * Any build segment is accepted, so a page that still runs an older build gets the files it asks for.
 */
const uiFileOf = (path, uiFiles) => {
	if (Object.hasOwn(uiFiles, path)) {
		return { path, versioned: false };
	}
	const match = /^\/ui\/[A-Za-z0-9._-]+(\/.+)$/.exec(path);
	const plain = match ? `/ui${match[1]}` : null;
	return plain && Object.hasOwn(uiFiles, plain) ? { path: plain, versioned: true } : null;
};

const shortId = () => randomUUID().replace(/-/g, '').slice(0, 10);

const isoOrNull = (value) => {
	if (value === null || value === undefined || value === '') {
		return null;
	}
	const time = Date.parse(value);
	return Number.isNaN(time) ? undefined : new Date(time).toISOString();
};

const titleOf = (questionnaire) => questionnaire?.definition?.title || 'Fragebogen';

/** What a list shows of a questionnaire. */
const brief = (questionnaire) => ({
	id: questionnaire.id,
	kind: questionnaire.kind,
	title: titleOf(questionnaire),
	description: questionnaire.definition?.description ?? '',
	releaseForm: questionnaire.kind === 'instrument' && hasCounsellorPart(questionnaire.definition)
});

export const createApp = ({
	store,
	verify,
	host = null,
	tools = null,
	platform = null,
	uiFiles = UI_FILES,
	now = () => Date.now(),
	globalTenantId = 0,
	tenantAdmins = false
}) => {
	const participants = createParticipants({ host, now });
	const nowIso = () => new Date(now()).toISOString();

	/**
	 * Global admins: the AddonService says so in `adminLevel`. Older AddonServices send no level;
	 * then, like their SuperAdmin rule, a Träger admin of the platform tenant.
	 */
	const isGlobalAdmin = (claims) =>
		claims.adminLevel != null
			? claims.adminLevel === 'platform'
			: hasRole(claims, 'tenant-admin') && Number(claims.tenantId) === globalTenantId;

	/**
	 * Träger admins (`tenant-admin`, `single-tenant-admin`): evaluations of their own Träger only,
	 * and only where `tenantAdmins` lets them in; otherwise the global admins alone manage surveys.
	 */
	const isTenantAdmin = (claims) =>
		tenantAdmins && claims.adminLevel === 'tenant' && Number.isFinite(Number(claims.tenantId));

	/** Whose questionnaires an admin works on: all (global admins) or one Träger's evaluations. */
	const adminScope = (claims) =>
		isGlobalAdmin(claims)
			? { level: 'platform', tenantId: null }
			: isTenantAdmin(claims)
				? { level: 'tenant', tenantId: Number(claims.tenantId) }
				: null;

	const inScope = (scope, questionnaire) =>
		scope.level === 'platform' || (questionnaire.kind === 'evaluation' && questionnaire.ownerTenantId === scope.tenantId);

	// -------------------------------------------------------------------------------------------
	// What a participant has to fill in

	/** Whether an invitation is past its validity (`validDays` from the day it was first shown). */
	const expired = (questionnaire, invitedAt) =>
		Boolean(questionnaire.audience?.validDays && invitedAt && now() > Date.parse(invitedAt) + questionnaire.audience.validDays * 24 * 60 * 60 * 1000);

	/**
	 * Running evaluations addressed to this person, each with the date of the invitation
	 * (`invitedAt`). Being shown one is the invitation: from then on the person keeps it, also when
	 * the criteria change, until it is past its validity (unless sent). New invitations need the
	 * audience and its criteria to match, the person in the sample and not opted out, and the
	 * evaluation below its limit.
	 */
	const evaluationsFor = async (claims) => {
		const running = (await store.active('evaluation')).filter((questionnaire) => isRunning(questionnaire, now()));
		if (running.length === 0) {
			return [];
		}
		const userId = claims.sub;
		const [invitations, optedOut] = await Promise.all([store.invitationsOf(userId), store.isOptedOut(userId)]);
		const basic = participants.basic(claims);
		let full;
		let person;
		// What the criteria need, read once and only when some evaluation needs it.
		const personFor = async (sources) => {
			person ??= {};
			if (sources.has('registration') && person.registrations === undefined) {
				full ??= await participants.full(claims);
				person.registrations = full.registrations ?? [];
			}
			if (sources.has('history') && person.history === undefined) {
				person.history = await store.evaluationHistory(userId);
			}
			if (sources.has('tools') && person.tools === undefined) {
				person.tools = tools && basic.role === 'asker' ? await tools.myTools(claims) : null;
			}
			return person;
		};
		const addressed = [];
		for (const questionnaire of running) {
			const { audience } = questionnaire;
			let invitedAt = invitations.get(questionnaire.id) ?? null;
			if (!invitedAt) {
				if (optedOut || !inSample(audience, questionnaire.id, userId)) {
					continue;
				}
				if (needsContext(audience)) {
					full ??= await participants.full(claims);
				}
				if (!matchesAudience(audience, needsContext(audience) ? full : basic)) {
					continue;
				}
				const sources = sourcesOf(audience);
				if (sources.size > 0) {
					const answer =
						platform && sources.has('platform')
							? await platform.personAnswers(basic.tenantId, basic.role, userId, criteriaOf(audience))
							: undefined;
					if (!matchesCriteria(audience.criteria, { ...(await personFor(sources)), answer }, now())) {
						continue;
					}
				}
				invitedAt = await store.invite({ questionnaireId: questionnaire.id, userId, tenantId: basic.tenantId, limit: audience.limit, at: nowIso() });
				if (!invitedAt) {
					continue;
				}
			} else if (expired(questionnaire, invitedAt) && (await store.responseOfEvaluation(questionnaire.id, userId))?.status !== 'submitted') {
				continue;
			}
			addressed.push({ ...questionnaire, invitedAt });
		}
		return addressed;
	};

	const itemStatus = (response, openedAt) => {
		if (response?.status === 'submitted' || response?.status === 'declined') {
			return response.status;
		}
		if (response) {
			return 'in_progress';
		}
		return openedAt ? 'open' : 'new';
	};

	/** Released questionnaires (clients only) and running evaluations, newest first. */
	const itemsFor = async (claims, tenantId) => {
		const items = [];
		if (roleOf(claims) === 'asker') {
			for (const assignment of await store.assignmentsOfAsker(tenantId, claims.sub)) {
				const submitted = assignment.response?.status === 'submitted';
				if (assignment.revokedAt && !submitted) {
					continue;
				}
				const questionnaire = await store.questionnaire(assignment.questionnaireId);
				if (!questionnaire) {
					continue;
				}
				items.push({
					key: `a-${assignment.id}`,
					...brief(questionnaire),
					status: itemStatus(assignment.response, assignment.openedAt),
					receivedAt: assignment.releasedAt,
					updatedAt: assignment.response?.updatedAt ?? null,
					submittedAt: assignment.response?.submittedAt ?? null,
					endsAt: null
				});
			}
		}
		for (const questionnaire of await evaluationsFor(claims)) {
			const response = await store.responseOfEvaluation(questionnaire.id, claims.sub);
			items.push({
				key: `e-${questionnaire.id}`,
				...brief(questionnaire),
				status: itemStatus(response, null),
				receivedAt: questionnaire.invitedAt,
				updatedAt: response?.updatedAt ?? null,
				submittedAt: response?.submittedAt ?? null,
				// The end of the evaluation, or of this invitation when it ends first.
				endsAt: [questionnaire.endsAt, questionnaire.audience?.validDays ? new Date(Date.parse(questionnaire.invitedAt) + questionnaire.audience.validDays * 24 * 60 * 60 * 1000).toISOString() : null]
					.filter(Boolean)
					.sort()[0] ?? null
			});
		}
		return items.sort((a, b) => String(b.receivedAt).localeCompare(String(a.receivedAt)));
	};

	/**
	 * Resolves an item key for this participant: the questionnaire, the definition to fill in, the
	 * stored response and whether it may still be changed. Null when it is not theirs.
	 */
	const resolveItem = async (claims, tenantId, key) => {
		const match = /^([ae])-([A-Za-z0-9]+)$/.exec(key ?? '');
		if (!match) {
			return null;
		}
		if (match[1] === 'a') {
			const assignment = await store.assignment(match[2]);
			if (!assignment || assignment.tenantId !== tenantId || assignment.askerId !== claims.sub || roleOf(claims) !== 'asker') {
				return null;
			}
			const response = await store.responseOfAssignment(assignment.id);
			if (assignment.revokedAt && response?.status !== 'submitted') {
				return null;
			}
			const questionnaire = await store.questionnaire(assignment.questionnaireId);
			if (!questionnaire) {
				return null;
			}
			const revision = response?.revision ?? questionnaire.revision;
			return {
				kind: 'instrument',
				questionnaire,
				assignment,
				response,
				revision,
				definition: await store.definitionAt(questionnaire.id, revision),
				editable: response?.status !== 'submitted'
			};
		}
		const questionnaire = await store.questionnaire(match[2]);
		if (!questionnaire || questionnaire.kind !== 'evaluation') {
			return null;
		}
		const response = await store.responseOfEvaluation(questionnaire.id, claims.sub);
		const running = isRunning(questionnaire, now());
		if (running) {
			const addressed = (await evaluationsFor(claims)).some((candidate) => candidate.id === questionnaire.id);
			if (!addressed) {
				return null;
			}
		} else if (!response || response.tenantId !== tenantId) {
			return null;
		}
		const revision = response?.revision ?? questionnaire.revision;
		return {
			kind: 'evaluation',
			questionnaire,
			assignment: null,
			response,
			revision,
			definition: await store.definitionAt(questionnaire.id, revision),
			editable: running && response?.status !== 'submitted' && response?.status !== 'declined'
		};
	};

	/**
	 * What the counsellor may know of a client's answers to an earlier questionnaire (id or preset
	 * key), for prefilling a release: of the newest release, the client's answers once sent and
	 * shared with the counsellor, otherwise only the counsellor's own answers of that release.
	 */
	const earlierAnswers = async (tenantId, askerId, source) => {
		const questionnaireId = (await store.presetQuestionnaireId(source)) ?? source;
		const questionnaire = await store.questionnaire(questionnaireId);
		if (!questionnaire) {
			return null;
		}
		const releases = (await store.assignmentsOfAsker(tenantId, askerId)).filter((entry) => entry.questionnaireId === questionnaire.id && !entry.revokedAt);
		const release = releases.find((entry) => entry.response?.status === 'submitted') ?? releases[0];
		if (!release) {
			return null;
		}
		let answers = release.releaseAnswers ?? {};
		if (release.response?.status === 'submitted') {
			const response = await store.responseOfAssignment(release.id);
			if (sharedWithCounsellor(await store.definitionAt(questionnaire.id, response.revision), response.answers)) {
				answers = { ...response.answers, ...answers };
			}
		}
		return { title: titleOf(questionnaire), answers };
	};

	/**
	 * What is stored with the answers: role, Träger, agencies and the registration data: for a
	 * release that of the client profile the counsellor saw when releasing, for an evaluation that
	 * of the client's newest session.
	 */
	const metadataFor = async (claims, item) => {
		const participant = await participants.full(claims);
		if (item.assignment) {
			return {
				role: participant.role,
				tenantId: participant.tenantId,
				agencyIds: item.assignment.agencyId != null ? [item.assignment.agencyId] : participant.agencyIds,
				sessionId: item.assignment.sessionId,
				profile: item.assignment.clientProfile ?? null
			};
		}
		return {
			role: participant.role,
			tenantId: participant.tenantId,
			agencyIds: participant.agencyIds,
			profile: participant.profile ?? null
		};
	};

	const responseKey = (claims, tenantId, item) => ({
		questionnaireId: item.questionnaire.id,
		revision: item.revision,
		assignmentId: item.assignment?.id ?? null,
		tenantId,
		userId: claims.sub,
		role: roleOf(claims)
	});

	const participant = async (req, res, claims, tenantId, path) => {
		if (path === '/api/me' && req.method === 'GET') {
			return json(res, 200, { items: await itemsFor(claims, tenantId), optedOut: await store.isOptedOut(claims.sub) });
		}
		// No invitations to further evaluations (or again); what was received stays.
		if (path === '/api/me/opt-out' && req.method === 'PUT') {
			const body = await readJson(req);
			await store.setOptedOut(claims.sub, body.optedOut === true, nowIso());
			return json(res, 200, { optedOut: body.optedOut === true });
		}
		const match = /^\/api\/me\/([^/]+)(\/submit|\/decline)?$/.exec(path);
		if (!match) {
			return json(res, 404, { error: 'not found' });
		}
		const item = await resolveItem(claims, tenantId, match[1]);
		if (!item || !item.definition) {
			return json(res, 404, { error: 'not found' });
		}
		const action = match[2];
		// A release carries the counsellor's answers (their pages); the client's answers join them.
		const answersOf = (input) =>
			item.assignment ? withReleaseAnswers(item.definition, input, item.assignment.releaseAnswers) : cleanAnswers(item.definition, input);
		if (!action && req.method === 'GET') {
			if (item.assignment && !item.assignment.openedAt) {
				await store.markOpened(item.assignment.id, nowIso());
			}
			return json(res, 200, {
				key: match[1],
				kind: item.kind,
				definition: item.definition,
				status: itemStatus(item.response, item.assignment?.openedAt ?? null),
				answers: item.assignment ? answersOf(item.response?.answers ?? {}) : (item.response?.answers ?? {}),
				page: item.response?.page ?? 0,
				editable: item.editable,
				submittedAt: item.response?.submittedAt ?? null,
				endsAt: item.questionnaire.endsAt
			});
		}
		if (!item.editable) {
			return json(res, 409, { error: 'closed', message: 'Dieser Fragebogen kann nicht mehr geändert werden.' });
		}
		if (!action && req.method === 'PUT') {
			const body = await readJson(req);
			const answers = answersOf(body.answers);
			const page = Number.isInteger(body.page) && body.page >= 0 ? body.page : 0;
			const saved = await store.saveResponse(
				item.response,
				responseKey(claims, tenantId, item),
				// Registration data and agencies with the first save, so a begun questionnaire is complete in the export.
				{ status: 'draft', answers, page, metadata: item.response ? item.response.metadata : await metadataFor(claims, item) },
				nowIso()
			);
			return json(res, 200, { status: 'in_progress', answers: saved.answers, updatedAt: saved.updatedAt });
		}
		if (action === '/submit' && req.method === 'POST') {
			const body = await readJson(req);
			const answers = answersOf(body.answers);
			const missing = missingRequired(item.definition, answers);
			if (missing.length > 0) {
				return json(res, 422, { error: 'missing', missing, answers });
			}
			const saved = await store.saveResponse(
				item.response,
				responseKey(claims, tenantId, item),
				{ status: 'submitted', answers, page: 0, metadata: await metadataFor(claims, item) },
				nowIso()
			);
			const title = titleOf(item.questionnaire);
			if (host) {
				await Promise.all([
					host.audit(claims, submittedAudit(title)),
					item.assignment
						? host.notify(claims, submittedNotification(title, item.assignment.id, sharedWithCounsellor(item.definition, answers)))
						: Promise.resolve(true)
				]);
			}
			return json(res, 200, { status: 'submitted', answers: saved.answers, submittedAt: saved.submittedAt });
		}
		if (action === '/decline' && req.method === 'POST') {
			if (item.kind !== 'evaluation') {
				return json(res, 400, { error: 'only evaluations can be declined' });
			}
			await store.saveResponse(
				item.response,
				responseKey(claims, tenantId, item),
				{ status: 'declined', answers: {}, page: 0, metadata: {} },
				nowIso()
			);
			return json(res, 200, { status: 'declined' });
		}
		return json(res, 405, { error: 'method not allowed' });
	};

	// -------------------------------------------------------------------------------------------
	// Counsellors in a case

	const caseState = async (tenantId, askerId) => {
		const assignments = [];
		for (const assignment of await store.assignmentsOfAsker(tenantId, askerId)) {
			const questionnaire = await store.questionnaire(assignment.questionnaireId);
			if (questionnaire) {
				// Whether the counsellor may read the answers of a submitted questionnaire (`shareIf`).
				let shared = null;
				if (assignment.response?.status === 'submitted') {
					const response = await store.responseOfAssignment(assignment.id);
					shared = sharedWithCounsellor(await store.definitionAt(questionnaire.id, response.revision), response.answers);
				}
				assignments.push({
					id: assignment.id,
					shared,
					questionnaireId: questionnaire.id,
					title: titleOf(questionnaire),
					releasedAt: assignment.releasedAt,
					openedAt: assignment.openedAt,
					revokedAt: assignment.revokedAt,
					status: itemStatus(assignment.response, assignment.openedAt),
					updatedAt: assignment.response?.updatedAt ?? null,
					submittedAt: assignment.response?.submittedAt ?? null,
					remindedAt: assignment.remindedAt,
					// The one reminder, for a release the client has not sent yet.
					remindableFrom:
						assignment.response?.status === 'submitted' || assignment.revokedAt || assignment.remindedAt
							? null
							: new Date(Date.parse(assignment.releasedAt) + REMINDER_AFTER_DAYS * DAY_MS).toISOString(),
					// When the add-on sends that reminder itself (`remindAfterDays`, see schedule.mjs).
					autoReminderAt: autoReminderAt(questionnaire, assignment)
				});
			}
		}
		return {
			instruments: (await store.active('instrument')).map(brief),
			assignments: assignments.filter((assignment) => !assignment.revokedAt || assignment.status === 'submitted')
		};
	};

	const counsellor = async (req, res, claims, tenantId, path) => {
		const preview = /^\/api\/case\/preview\/([A-Za-z0-9]+)$/.exec(path);
		if (preview && req.method === 'GET') {
			const questionnaire = await store.questionnaire(preview[1]);
			if (!questionnaire || questionnaire.kind !== 'instrument' || questionnaire.status !== 'active') {
				return json(res, 404, { error: 'not found' });
			}
			return json(res, 200, { definition: questionnaire.definition });
		}
		if (!claims.askerId) {
			return json(res, 400, { error: 'no client context' });
		}
		if (path === '/api/case' && req.method === 'GET') {
			return json(res, 200, await caseState(tenantId, claims.askerId));
		}
		// What the counsellor fills in when releasing, with the client's registration data as a hint.
		const releaseForm = /^\/api\/case\/release\/([A-Za-z0-9]+)$/.exec(path);
		if (releaseForm && req.method === 'GET') {
			const questionnaire = await store.questionnaire(releaseForm[1]);
			if (!questionnaire || questionnaire.kind !== 'instrument' || questionnaire.status !== 'active') {
				return json(res, 404, { error: 'not found' });
			}
			const definition = counsellorPart(questionnaire.definition);
			const wantsTools = definition.pages.some((page) => page.questions.some((question) => question.prefill === 'released-tools'));
			const sources = [...new Set(definition.pages.flatMap((page) => page.questions.map((question) => question.prefillFrom).filter(Boolean)))];
			const [profile, releasedTools, found] = await Promise.all([
				host && claims.sessionId ? host.clientProfile(claims).then(profileOf) : null,
				tools && wantsTools ? tools.releasedTools(claims) : null,
				Promise.all(sources.map((source) => earlierAnswers(tenantId, claims.askerId, source).then((result) => [source, result])))
			]);
			const earlier = Object.fromEntries(found.filter(([, result]) => result).map(([source, result]) => [source, result.answers]));
			return json(res, 200, {
				title: titleOf(questionnaire),
				definition,
				profile,
				releasedTools,
				earlierFrom: found.filter(([, result]) => result).map(([, result]) => result.title),
				answers: prefillAnswers(definition, { releasedTools, profile, earlier })
			});
		}
		if (path === '/api/case/assignments' && req.method === 'POST') {
			const body = await readJson(req);
			const questionnaire = await store.questionnaire(String(body.questionnaireId ?? ''));
			if (!questionnaire || questionnaire.kind !== 'instrument' || questionnaire.status !== 'active') {
				return json(res, 404, { error: 'not found' });
			}
			const releaseAnswers = cleanReleaseAnswers(questionnaire.definition, body.answers);
			const missing = missingRequired(counsellorPart(questionnaire.definition), releaseAnswers);
			if (missing.length > 0) {
				return json(res, 422, { error: 'missing', missing, message: 'Bitte beantworten Sie alle Pflichtfragen der Freigabe.' });
			}
			// A new release starts counselling work and follows the Träger's DPA gate; if the host
			// cannot tell, the release goes ahead (the Träger switch is the operator's control).
			if (host) {
				const gates = await host.gates(claims);
				if (gates?.dpa?.newCounsellingAllowed === false) {
					return json(res, 409, { error: 'dpa', message: 'Der Träger hat den aktuellen AVV nicht bestätigt.' });
				}
			}
			const { assignment, created } = await store.release({
				questionnaireId: questionnaire.id,
				tenantId,
				askerId: claims.askerId,
				sessionId: claims.sessionId ?? null,
				agencyId: claims.agencyId ?? null,
				clientProfile: host && claims.sessionId ? profileOf(await host.clientProfile(claims)) : null,
				releaseAnswers,
				informal: isInformal(claims),
				by: claims.sub,
				at: nowIso()
			});
			if (created && host) {
				const title = titleOf(questionnaire);
				await Promise.all([
					host.audit(claims, releasedAudit(title)),
					host.notify(claims, releaseNotification(isInformal(claims), title, assignment.id, questionnaire.definition?.invitation))
				]);
			}
			return json(res, created ? 201 : 200, { id: assignment.id, created, ...(await caseState(tenantId, claims.askerId)) });
		}
		const one = /^\/api\/case\/assignments\/([A-Za-z0-9]+)(\/remind)?$/.exec(path);
		if (!one) {
			return json(res, 404, { error: 'not found' });
		}
		const assignment = await store.assignment(one[1]);
		if (!assignment || assignment.tenantId !== tenantId || assignment.askerId !== claims.askerId) {
			return json(res, 404, { error: 'not found' });
		}
		const response = await store.responseOfAssignment(assignment.id);
		const questionnaire = await store.questionnaire(assignment.questionnaireId);
		if (one[2]) {
			if (req.method !== 'POST') {
				return json(res, 405, { error: 'method not allowed' });
			}
			if (response?.status === 'submitted' || assignment.revokedAt) {
				return json(res, 409, { error: 'closed', message: 'Dieser Fragebogen ist nicht mehr offen.' });
			}
			if (now() < Date.parse(assignment.releasedAt) + REMINDER_AFTER_DAYS * DAY_MS) {
				return json(res, 409, { error: 'too early', message: `Erinnern geht frühestens ${REMINDER_AFTER_DAYS} Tage nach der Freigabe.` });
			}
			if (!(await store.markReminded(assignment.id, nowIso()))) {
				return json(res, 409, { error: 'reminded', message: 'Die Erinnerung wurde schon verschickt.' });
			}
			const title = titleOf(questionnaire);
			const sent = host ? await host.notify(claims, reminderNotification(isInformal(claims), title, assignment.id, questionnaire.definition?.invitation)) : true;
			if (!sent) {
				await store.unmarkReminded(assignment.id);
				return json(res, 502, { error: 'not delivered', message: 'Die Erinnerung konnte nicht verschickt werden.' });
			}
			await host?.audit(claims, remindedAudit(title));
			return json(res, 200, await caseState(tenantId, claims.askerId));
		}
		if (req.method === 'GET') {
			const sent = response?.status === 'submitted';
			const definition = sent ? await store.definitionAt(questionnaire.id, response.revision) : null;
			// The client may keep the answers from the counsellor (`shareIf`, e.g. no consent).
			const shared = sent && sharedWithCounsellor(definition, response.answers);
			const submitted = sent && shared;
			return json(res, 200, {
				shared: sent ? shared : null,
				id: assignment.id,
				title: titleOf(questionnaire),
				status: itemStatus(response, assignment.openedAt),
				releasedAt: assignment.releasedAt,
				submittedAt: response?.submittedAt ?? null,
				// Answers are read once submitted; a draft is the client's until they send it.
				definition: submitted ? definition : null,
				answers: submitted ? response.answers : null
			});
		}
		if (req.method === 'DELETE') {
			if (response?.status === 'submitted') {
				return json(res, 409, { error: 'submitted', message: 'Ein ausgefüllter Fragebogen bleibt erhalten.' });
			}
			if (await store.revoke(assignment.id, nowIso())) {
				await host?.audit(claims, revokedAudit(titleOf(questionnaire)));
			}
			return json(res, 200, await caseState(tenantId, claims.askerId));
		}
		return json(res, 405, { error: 'method not allowed' });
	};

	// -------------------------------------------------------------------------------------------
	// Global admins

	const settingsFrom = (body, kind, problems, scope) => {
		const { definition, problems: definitionProblems } = cleanDefinition(body.definition, shortId);
		problems.push(...definitionProblems, ...kindProblems(kind, definition));
		let audience = {};
		let startsAt = null;
		let endsAt = null;
		if (kind === 'evaluation') {
			const cleaned = cleanAudience(body.audience);
			audience = cleaned.audience;
			if (scope?.level === 'tenant') {
				// A Träger's evaluation reaches that Träger only, whatever the body says.
				audience = { ...audience, tenantIds: [scope.tenantId] };
			}
			problems.push(...cleaned.problems);
			startsAt = isoOrNull(body.startsAt);
			endsAt = isoOrNull(body.endsAt);
			if (startsAt === undefined || endsAt === undefined) {
				problems.push('Der Zeitraum ist ungültig.');
			} else if (startsAt && endsAt && startsAt > endsAt) {
				problems.push('Der Zeitraum endet vor seinem Beginn.');
			}
		}
		return { definition, audience, startsAt: startsAt ?? null, endsAt: endsAt ?? null };
	};

	/** Drafts may be incomplete; problems block publishing, not saving, except title and period. */
	const blocking = (problems) =>
		problems.filter((problem) => problem === 'Der Titel fehlt.' || problem.startsWith('Der Zeitraum'));

	const detail = async (questionnaire) => ({
		...questionnaire,
		used: await store.isUsed(questionnaire.id),
		problems: [
			...cleanDefinition(questionnaire.definition, shortId).problems,
			...kindProblems(questionnaire.kind, questionnaire.definition),
			...(questionnaire.kind === 'evaluation' ? cleanAudience(questionnaire.audience).problems : [])
		]
	});

	/** How many people the audience in the editor has, saved or not; numbers only. */
	const countAudience = async (res, scope, body) => {
		const { audience, problems } = cleanAudience(body.audience);
		const saved = body.id ? await store.questionnaire(String(body.id)) : null;
		if (body.id && (!saved || !inScope(scope, saved))) {
			return json(res, 404, { error: 'not found' });
		}
		const owner = scope.level === 'tenant' ? scope.tenantId : (saved?.ownerTenantId ?? null);
		const tenantIds = owner === null ? audience.tenantIds : [owner];
		if (tenantIds.length === 0) {
			problems.push('Tragen Sie für die Vorschau mindestens einen Träger ein.');
		} else if (tenantIds.length > MAX_COUNTED_TENANTS) {
			problems.push(`Die Vorschau zählt höchstens ${MAX_COUNTED_TENANTS} Träger auf einmal.`);
		}
		if (problems.length > 0) {
			return json(res, 422, { error: 'invalid', problems });
		}
		try {
			if (!platform) {
				throw new Unavailable('Zielgruppen-Abfrage');
			}
			return json(res, 200, await platform.count({ audience, criteria: criteriaOf(audience), tenantIds, questionnaireId: saved?.id }));
		} catch (error) {
			if (!(error instanceof Unavailable)) {
				throw error;
			}
			return json(res, 503, { error: 'unavailable', problems: [`Die Anzahl ist gerade nicht verfügbar (${error.message}).`] });
		}
	};

	const admin = async (req, res, claims, scope, path, query) => {
		if (path === '/api/admin/questionnaires' && req.method === 'GET') {
			return json(res, 200, {
				scope,
				questionnaires: (await store.questionnaires()).filter((questionnaire) => inScope(scope, questionnaire)).map((questionnaire) => ({
					...brief(questionnaire),
					ownerTenantId: questionnaire.ownerTenantId,
					status: questionnaire.status,
					running: questionnaire.kind === 'evaluation' ? isRunning(questionnaire, now()) : null,
					startsAt: questionnaire.startsAt,
					endsAt: questionnaire.endsAt,
					audience: questionnaire.audience,
					revision: questionnaire.revision,
					counts: questionnaire.counts,
					updatedAt: questionnaire.updatedAt
				}))
			});
		}
		if (path === '/api/admin/questionnaires' && req.method === 'POST') {
			const body = await readJson(req);
			if (!KINDS.includes(body.kind)) {
				return json(res, 400, { error: 'kind must be instrument or evaluation' });
			}
			if (scope.level === 'tenant' && body.kind !== 'evaluation') {
				return json(res, 403, { error: 'Fragebögen für die Beratung verwalten nur globale Admins.' });
			}
			const problems = [];
			const settings = settingsFrom(body, body.kind, problems, scope);
			if (blocking(problems).length > 0) {
				return json(res, 422, { error: 'invalid', problems });
			}
			const created = await store.createQuestionnaire({
				kind: body.kind,
				...settings,
				ownerTenantId: scope.tenantId,
				by: claims.sub,
				at: nowIso()
			});
			return json(res, 201, await detail(created));
		}
		if (path === '/api/admin/audience/count' && req.method === 'POST') {
			return countAudience(res, scope, await readJson(req));
		}
		const match = /^\/api\/admin\/questionnaires\/([A-Za-z0-9]+)(\/status|\/results|\/export)?$/.exec(path);
		if (!match) {
			return json(res, 404, { error: 'not found' });
		}
		const questionnaire = await store.questionnaire(match[1]);
		if (!questionnaire || !inScope(scope, questionnaire)) {
			return json(res, 404, { error: 'not found' });
		}
		const action = match[2];
		if (!action && req.method === 'GET') {
			return json(res, 200, await detail(questionnaire));
		}
		if (!action && req.method === 'PUT') {
			const body = await readJson(req);
			const problems = [];
			// A Träger's evaluation stays within its Träger, also when a global admin edits it.
			const owner = questionnaire.ownerTenantId == null ? scope : { level: 'tenant', tenantId: questionnaire.ownerTenantId };
			const settings = settingsFrom(body, questionnaire.kind, problems, owner);
			if (blocking(problems).length > 0 || (questionnaire.status !== 'draft' && problems.length > 0)) {
				return json(res, 422, { error: 'invalid', problems });
			}
			return json(res, 200, await detail(await store.updateQuestionnaire(questionnaire.id, { ...settings, at: nowIso() })));
		}
		if (!action && req.method === 'DELETE') {
			if (!(await store.deleteQuestionnaire(questionnaire.id))) {
				return json(res, 409, { error: 'used', message: 'Es gibt schon Freigaben oder Antworten. Beenden statt löschen.' });
			}
			res.writeHead(204);
			return res.end();
		}
		if (action === '/status' && req.method === 'POST') {
			const body = await readJson(req);
			if (!['active', 'closed'].includes(body.status)) {
				return json(res, 400, { error: 'status must be active or closed' });
			}
			if (body.status === 'active') {
				const { problems } = await detail(questionnaire);
				if (problems.length > 0) {
					return json(res, 422, { error: 'invalid', problems });
				}
			}
			const updated = await store.setStatus(questionnaire.id, body.status, nowIso());
			await host?.audit(claims, (body.status === 'active' ? publishedAudit : closedAudit)(titleOf(questionnaire)));
			return json(res, 200, await detail(updated));
		}
		if (action === '/results' && req.method === 'GET') {
			const responses = await store.submittedResponses(questionnaire.id);
			return json(res, 200, {
				id: questionnaire.id,
				title: titleOf(questionnaire),
				kind: questionnaire.kind,
				revision: questionnaire.revision,
				submitted: responses.length,
				counts: (await store.questionnaires()).find((candidate) => candidate.id === questionnaire.id)?.counts ?? null,
				questions: summarize(questionnaire.definition, responses)
			});
		}
		if (action === '/export' && req.method === 'GET') {
			// ?format=codes: variable names and answer codes instead of question and answer texts.
			// ?encoding=windows-1252: "ANSI" for old Excel and SPSS set-ups; UTF-8 with BOM otherwise.
			const coded = query.get('format') === 'codes';
			const encoding = ENCODINGS[query.get('encoding')] ?? 'utf-8';
			const responses = await store.exportResponses(questionnaire.id);
			const content = { questionnaire, revisions: await store.revisions(questionnaire.id), responses };
			const csv = coded ? toCodedCsv(content) : toCsv(content);
			await host?.audit(claims, exportedAudit(titleOf(questionnaire), responses.length));
			const name = exportFileName(questionnaire, coded, nowIso().slice(0, 10));
			return send(res, 200, `text/csv; charset=${encoding}`, encodeCsv(csv, encoding), {
				'Cache-Control': 'no-store',
				'Content-Disposition': `attachment; filename="${name}"`
			});
		}
		return json(res, 405, { error: 'method not allowed' });
	};

	// -------------------------------------------------------------------------------------------

	const visibilityOf = async (claims, tenantId) => {
		const apps = {};
		const role = roleOf(claims);
		if (role) {
			const items = await itemsFor(claims, tenantId);
			const fresh = items.filter((item) => item.status === 'new').length;
			const pending = items.filter((item) => item.status !== 'submitted' && item.status !== 'declined').length;
			apps[PARTICIPATE_APP] = items.length > 0 && (pending > 0 || role === 'asker')
				? { visible: true, ...(fresh > 0 ? { badge: fresh } : {}) }
				: { visible: false };
		} else {
			apps[PARTICIPATE_APP] = { visible: false };
		}
		apps[CASE_APP] =
			role === 'consultant' &&
			((await store.active('instrument')).length > 0 || (claims.askerId && (await store.assignmentsOfAsker(tenantId, claims.askerId)).length > 0))
				? { visible: true }
				: { visible: false };
		apps[EDITOR_APP] = { visible: isGlobalAdmin(claims) };
		apps[TENANT_EDITOR_APP] = { visible: !isGlobalAdmin(claims) && isTenantAdmin(claims) };
		return apps;
	};

	return createServer(async (req, res) => {
		const url = new URL(req.url, 'http://localhost');
		const path = url.pathname;
		try {
			if (path === '/.well-known/oriso-addon.json') {
				return json(res, 200, manifest);
			}
			if (path === '/health') {
				return json(res, 200, { status: 'UP' });
			}
			const uiFile = uiFileOf(path, uiFiles);
			if (uiFile) {
				const type = uiFile.path.endsWith('.svg') ? 'image/svg+xml' : 'text/javascript; charset=utf-8';
				return send(res, 200, type, await readFile(uiFiles[uiFile.path]), {
					// Below its own build path a file never changes; the unversioned paths are for local tools.
					// Another build's path (during a rollout) gets this build's files, which no cache may keep.
					'Cache-Control': path.startsWith(`/ui/${BUILD}/`) ? 'public, max-age=31536000, immutable' : uiFile.versioned ? 'no-store' : 'no-cache'
				});
			}

			const claims = await verify(req.headers.authorization);
			if (!claims) {
				return json(res, 401, { error: 'invalid token' });
			}
			const tenantId = Number(claims.tenantId);
			if (!Number.isFinite(tenantId)) {
				return json(res, 403, { error: 'no Träger' });
			}

			if (path === '/events' && req.method === 'POST') {
				if (!hasRole(claims, SERVICE_ROLE)) {
					return json(res, 403, { error: 'forbidden' });
				}
				const event = await readJson(req);
				if (event.type === 'user.deleted' && typeof event.userId === 'string' && event.userId) {
					const removed = await store.deleteUser(event.userId);
					console.log(`lifecycle ${event.id} user.deleted: ${removed} row(s)`);
				}
				res.writeHead(204);
				return res.end();
			}
			if (path === '/stats') {
				if (!hasRole(claims, SERVICE_ROLE) || Number(url.searchParams.get('tenantId')) !== tenantId) {
					return json(res, 403, { error: 'forbidden' });
				}
				return json(res, 200, { values: await store.statistics(tenantId) });
			}
			if (path === '/visibility' && req.method === 'GET') {
				return json(res, 200, { apps: await visibilityOf(claims, tenantId) });
			}
			if (path.startsWith('/api/admin/')) {
				const scope = adminScope(claims);
				return scope
					? await admin(req, res, claims, scope, path, url.searchParams)
					: json(res, 403, { error: tenantAdmins ? 'only global and Träger admins' : 'only global admins' });
			}
			if (path.startsWith('/api/case') && hasRole(claims, 'consultant')) {
				return await counsellor(req, res, claims, tenantId, path);
			}
			if ((path === '/api/me' || path.startsWith('/api/me/')) && roleOf(claims)) {
				return await participant(req, res, claims, tenantId, path);
			}
			return json(res, path.startsWith('/api/') ? 403 : 404, { error: 'not allowed' });
		} catch (error) {
			if (error.status) {
				return json(res, error.status, { error: error.message });
			}
			console.error(error);
			return json(res, 500, { error: 'internal error' });
		}
	});
};
