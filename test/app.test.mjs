import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { createApp } from '../src/app.mjs';
import { createVerifier } from '../src/auth.mjs';
import { createHost } from '../src/host.mjs';
import { createTools } from '../src/tools.mjs';
import { inSample } from '../src/audience.mjs';
import { createPlatform } from '../src/platform.mjs';
import { createStore } from '../src/store.mjs';
import { openTestPool } from './db.mjs';
import { followUp, sample } from './fixtures.mjs';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwks = { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }] };
const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

const token = (claims) => {
	const head = b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' });
	const body = b64({
		iss: 'oriso-addonservice',
		aud: ['befragungen'],
		exp: Math.floor(Date.now() / 1000) + 60,
		tenantId: 1,
		...claims
	});
	return `${head}.${body}.${sign('sha256', Buffer.from(`${head}.${body}`), privateKey).toString('base64url')}`;
};

const globalAdmin = token({ sub: 'admin-0', roles: ['tenant-admin'], tenantId: 0 });
const tenantAdmin = token({ sub: 'admin-1', roles: ['tenant-admin'], tenantId: 1 });
const platformAdmin = token({ sub: 'admin-2', roles: ['tenant-admin'], tenantId: 0, adminLevel: 'platform' });
const levelTenantAdmin = token({ sub: 'admin-3', roles: ['tenant-admin'], tenantId: 0, adminLevel: 'tenant' });
const askerToken = (sub, tenantId = 1) => token({ sub, roles: ['user'], tenantId });
const counsellorFor = (askerId, sub = 'consultant-1') =>
	token({ sub, roles: ['consultant'], askerId, sessionId: 9, agencyId: 3 });
const counsellorToken = (sub, tenantId = 1) => token({ sub, roles: ['consultant'], tenantId });
const service = token({ sub: 'addonservice', roles: ['addon-service'] });

let clock = Date.parse('2026-12-08T10:00:00Z');
let gates = { dpa: { newCounsellingAllowed: true } };
let contexts = {};
// What the host's context offers as the client profile in a counsellor's case (subject=asker).
let clientProfile = {
	sessionId: 9,
	username: 'ratsuchend-9',
	displayName: null,
	consultingType: 0,
	topic: { id: 7, name: 'Alkohol' },
	postcode: '80331',
	age: '3',
	state: null,
	userAge: 34,
	gender: 'female',
	counsellingRelation: null
};
let hostCalls = [];
// What the Beratungstools add-on says the case's client was given (null: it answers 404).
let releasedTools = null;
let toolsCalls = [];
// What the Beratungstools add-on says about a client's own tools, by user (missing: it answers 404).
let ownTools = {};
// What the audience query of the core answers, by its criteria; anything else fails.
let coreAudience = {};
// An older host refuses notifications with action buttons.
let refuseActions = false;
// A host that finds the add-on's own e-mail unfit.
let refuseEmail = false;
let server;
let hostServer;
let base;
let pool;
let appStore;
let appVerify;

const subOf = (authorization) =>
	JSON.parse(Buffer.from(authorization.slice(7).split('.')[1], 'base64url').toString('utf8')).sub;

const startHost = () =>
	createServer(async (req, res) => {
		if (req.url === '/internal/case/released-tools?lang=de') {
			toolsCalls.push(subOf(req.headers.authorization));
			res.writeHead(releasedTools ? 200 : 404, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify(releasedTools ? { tools: releasedTools } : { error: 'not found' }));
		}
		if (req.url === '/internal/me/tools') {
			const own = ownTools[subOf(req.headers.authorization)];
			res.writeHead(own ? 200 : 404, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify(own ? { tools: own } : { error: 'not found' }));
		}
		if (req.url === '/addons/host/gates') {
			res.writeHead(200, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify(gates));
		}
		if (req.url === '/addons/host/context?subject=asker') {
			res.writeHead(200, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify(clientProfile ? { sessions: [], clientProfile } : { sessions: [] }));
		}
		if (req.url === '/addons/host/context') {
			const context = contexts[subOf(req.headers.authorization)];
			res.writeHead(context ? 200 : 404, { 'Content-Type': 'application/json' });
			return res.end(JSON.stringify(context ?? {}));
		}
		const chunks = [];
		for await (const chunk of req) {
			chunks.push(chunk);
		}
		const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
		hostCalls.push({ path: req.url, sub: subOf(req.headers.authorization), body });
		if (refuseEmail && body.email) {
			res.writeHead(400, { 'Content-Type': 'application/json' });
			return res.end('{"error":"email.text.de is longer than 2000 characters"}');
		}
		if (refuseActions && body.actions) {
			res.writeHead(400, { 'Content-Type': 'application/json' });
			return res.end('{"error":"unknown field actions"}');
		}
		res.writeHead(req.url.endsWith('/audit') ? 201 : 202, { 'Content-Type': 'application/json' });
		res.end('{}');
	});

const takeHostCalls = () => {
	const calls = hostCalls;
	hostCalls = [];
	return calls;
};

const fetchImpl = async (url, init) => {
	if (String(url).endsWith('/jwks.json')) {
		return new Response(JSON.stringify(jwks));
	}
	return fetch(url, init);
};

const call = async (path, { auth, method = 'GET', body } = {}) => {
	const response = await fetch(`${base}${path}`, {
		method,
		headers: {
			...(auth ? { Authorization: `Bearer ${auth}` } : {}),
			...(body ? { 'Content-Type': 'application/json' } : {})
		},
		body: body ? JSON.stringify(body) : undefined
	});
	const type = response.headers.get('content-type') ?? '';
	return {
		status: response.status,
		headers: response.headers,
		body: type.includes('json') ? await response.json() : await response.text()
	};
};

before(async () => {
	hostServer = startHost();
	await new Promise((resolve) => hostServer.listen(0, '127.0.0.1', resolve));
	const hostUrl = `http://127.0.0.1:${hostServer.address().port}/addons/host`;
	const verify = createVerifier({
		jwksUrl: 'http://addonservice/addons/.well-known/jwks.json',
		issuer: 'oriso-addonservice',
		audience: 'befragungen',
		fetchImpl
	});
	pool = await openTestPool();
	const store = createStore(pool);
	appStore = store;
	appVerify = verify;
	server = createApp({
		store,
		platform: createPlatform({
			store,
			serviceToken: async () => 'own',
			urls: { core: 'http://core/audience' },
			fetchImpl: async (url) => {
				const params = new URL(url).searchParams;
				params.delete('limit');
				const userIds = coreAudience[params.toString()];
				return new Response(JSON.stringify({ userIds, next: null }), { status: userIds ? 200 : 400 });
			},
			ttlMs: 0,
			log: { warn() {} }
		}),
		verify,
		host: createHost({ url: hostUrl, fetchImpl, timeoutMs: 500 }),
		tools: createTools({ url: `http://127.0.0.1:${hostServer.address().port}`, fetchImpl, timeoutMs: 500 }),
		now: () => clock,
		tenantAdmins: true
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
	server.close();
	await pool.end();
	hostServer.closeAllConnections();
	hostServer.close();
});

beforeEach(() => {
	hostCalls = [];
});

const createPublished = async (kind, extra = {}, definition = sample()) => {
	const created = await call('/api/admin/questionnaires', { auth: globalAdmin, method: 'POST', body: { kind, definition, ...extra } });
	assert.equal(created.status, 201, JSON.stringify(created.body));
	const published = await call(`/api/admin/questionnaires/${created.body.id}/status`, {
		auth: globalAdmin,
		method: 'POST',
		body: { status: 'active' }
	});
	assert.equal(published.status, 200, JSON.stringify(published.body));
	return published.body;
};

describe('public files', () => {
	it('serves manifest, health and the UI modules', async () => {
		const manifest = (await call('/.well-known/oriso-addon.json')).body;
		assert.equal(manifest.name, 'befragungen');
		assert.deepEqual(
			manifest.apps.map((app) => [app.id, app.slots]),
			[
				['participate', ['asker.navigation', 'consultant.navigation']],
				['case', ['consultant.session', 'consultant.asker-profile']],
				['editor', ['admin.navigation', 'admin.page']],
				['tenant-editor', ['admin.navigation', 'admin.page']]
			]
		);
		assert.deepEqual(manifest.context, ['client.profile']);
		assert.deepEqual(
			manifest.apps.filter((app) => app.admin).map((app) => [app.id, app.admin]),
			[
				['editor', 'platform'],
				['tenant-editor', 'tenant']
			]
		);
		assert.match((await call('/ui/entry.js')).body, /export async function mount/);
		assert.match(manifest.ui, /^\/ui\/[A-Za-z0-9._-]+\/entry\.js$/);
		const versioned = await fetch(`${base}${manifest.ui}`);
		assert.equal(versioned.status, 200);
		assert.match(versioned.headers.get('cache-control'), /immutable/);
		assert.match(await versioned.text(), /export async function mount/);
		const otherBuild = await fetch(`${base}/ui/0.1.0-other/entry.js`);
		assert.equal(otherBuild.status, 200);
		assert.equal(otherBuild.headers.get('cache-control'), 'no-store');
		const editor = manifest.apps.find((app) => app.id === 'editor');
		assert.equal((await fetch(`${base}${editor.icon}`)).headers.get('content-type'), 'image/svg+xml');
		assert.notEqual((await fetch(`${base}/ui/x/%2e%2e/store.mjs`)).status, 200);
		assert.notEqual((await fetch(`${base}/ui/x/y/entry.js`)).status, 200);
		assert.match((await call('/ui/survey.mjs')).body, /export const cleanDefinition/);
		const icon = await fetch(`${base}/ui/icons/editor.svg`);
		assert.equal(icon.status, 200);
		assert.equal(icon.headers.get('content-type'), 'image/svg+xml');
		assert.equal((await call('/health')).body.status, 'UP');
		assert.equal((await call('/api/me')).status, 401);
	});
});

describe('administration', () => {
	it('is for global and Träger admins only', async () => {
		assert.equal((await call('/api/admin/questionnaires', { auth: tenantAdmin })).status, 403);
		assert.equal((await call('/api/admin/questionnaires', { auth: askerToken('a') })).status, 403);
		assert.equal((await call('/api/admin/questionnaires', { auth: globalAdmin })).status, 200);
		const visibility = (await call('/visibility', { auth: globalAdmin })).body.apps;
		assert.deepEqual(visibility.editor, { visible: true });
		assert.deepEqual((await call('/visibility', { auth: tenantAdmin })).body.apps.editor, { visible: false });
	});

	it('follows the admin level of the AddonService when it sends one', async () => {
		assert.deepEqual((await call('/api/admin/questionnaires', { auth: platformAdmin })).body.scope, { level: 'platform', tenantId: null });
		assert.deepEqual((await call('/api/admin/questionnaires', { auth: levelTenantAdmin })).body.scope, { level: 'tenant', tenantId: 0 });
		const agencyAdmin = token({ sub: 'admin-4', roles: ['agency-admin'], tenantId: 1, adminLevel: 'agency' });
		assert.equal((await call('/api/admin/questionnaires', { auth: agencyAdmin })).status, 403);
		const apps = (await call('/visibility', { auth: levelTenantAdmin })).body.apps;
		assert.deepEqual([apps.editor, apps['tenant-editor']], [{ visible: false }, { visible: true }]);
		const platformApps = (await call('/visibility', { auth: platformAdmin })).body.apps;
		assert.deepEqual([platformApps.editor, platformApps['tenant-editor']], [{ visible: true }, { visible: false }]);
	});

	it('lets only global admins in unless Träger admins are switched on', async () => {
		const closed = createApp({ store: appStore, verify: appVerify, now: () => clock });
		await new Promise((resolve) => closed.listen(0, '127.0.0.1', resolve));
		try {
			const get = async (path, auth) => {
				const res = await fetch(`http://127.0.0.1:${closed.address().port}${path}`, { headers: { authorization: `Bearer ${auth}` } });
				return { status: res.status, body: await res.json() };
			};
			assert.equal((await get('/api/admin/questionnaires', levelTenantAdmin)).status, 403);
			assert.deepEqual((await get('/visibility', levelTenantAdmin)).body.apps['tenant-editor'], { visible: false });
			assert.equal((await get('/api/admin/questionnaires', platformAdmin)).status, 200);
			assert.deepEqual((await get('/visibility', platformAdmin)).body.apps.editor, { visible: true });
		} finally {
			await new Promise((resolve) => closed.close(resolve));
		}
	});

	it('saves incomplete drafts but publishes only complete questionnaires', async () => {
		const noTitle = await call('/api/admin/questionnaires', {
			auth: globalAdmin,
			method: 'POST',
			body: { kind: 'instrument', definition: { pages: [] } }
		});
		assert.equal(noTitle.status, 422);
		const draft = await call('/api/admin/questionnaires', {
			auth: globalAdmin,
			method: 'POST',
			body: { kind: 'instrument', definition: { title: 'Entwurf', pages: [{ questions: [] }] } }
		});
		assert.equal(draft.status, 201);
		assert.ok(draft.body.problems.length > 0);
		const publish = await call(`/api/admin/questionnaires/${draft.body.id}/status`, {
			auth: globalAdmin,
			method: 'POST',
			body: { status: 'active' }
		});
		assert.equal(publish.status, 422);
		assert.equal((await call(`/api/admin/questionnaires/${draft.body.id}`, { auth: globalAdmin, method: 'DELETE' })).status, 204);
	});

	it('needs an audience for an evaluation', async () => {
		const created = await call('/api/admin/questionnaires', {
			auth: globalAdmin,
			method: 'POST',
			body: { kind: 'evaluation', definition: sample(), audience: { roles: [] } }
		});
		assert.ok(created.body.problems.includes('Wählen Sie mindestens eine Zielgruppe.'));
		const bad = await call(`/api/admin/questionnaires/${created.body.id}`, {
			auth: globalAdmin,
			method: 'PUT',
			body: { definition: sample(), audience: { roles: ['asker'] }, startsAt: '2027-01-02', endsAt: '2027-01-01' }
		});
		assert.equal(bad.status, 422);
		assert.ok(bad.body.problems.includes('Der Zeitraum endet vor seinem Beginn.'));
		const good = await call(`/api/admin/questionnaires/${created.body.id}`, {
			auth: globalAdmin,
			method: 'PUT',
			body: { definition: sample(), audience: { roles: ['asker'] }, startsAt: '2027-01-01', endsAt: '2027-01-02' }
		});
		assert.deepEqual(good.body.problems, []);
		assert.equal(good.body.startsAt, '2027-01-01T00:00:00.000Z');
		await call(`/api/admin/questionnaires/${created.body.id}`, { auth: globalAdmin, method: 'DELETE' });
	});
});

describe('questionnaires in counselling', () => {
	let instrument;
	let assignmentId;
	const asker = askerToken('asker-1');
	const counsellor = counsellorFor('asker-1');

	it('lets a counsellor release an active questionnaire once', async () => {
		instrument = await createPublished('instrument');
		const state = await call('/api/case', { auth: counsellor });
		assert.ok(state.body.instruments.some((item) => item.id === instrument.id));
		assert.deepEqual((await call('/visibility', { auth: counsellor })).body.apps.case, { visible: true });

		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(released.status, 201);
		assignmentId = released.body.id;
		const calls = takeHostCalls();
		const notification = calls.find((c) => c.path.endsWith('/notifications') && c.body.recipient === 'asker');
		assert.deepEqual(notification.body.actions, [
			{
				label: { de: 'Jetzt ausfüllen', en: 'Fill in now' },
				target: { appId: 'participate', slot: 'asker.navigation', params: { item: `a-${assignmentId}` } }
			}
		]);
		assert.ok(calls.some((c) => c.path.endsWith('/audit') && c.body.action === 'questionnaire.released'));

		const again = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(again.status, 200);
		assert.equal(again.body.id, assignmentId);
		assert.equal(takeHostCalls().length, 0);
	});

	it('refuses a new release while the DPA gate is closed', async () => {
		const other = await createPublished('instrument');
		gates = { dpa: { newCounsellingAllowed: false } };
		const refused = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: other.id } });
		gates = { dpa: { newCounsellingAllowed: true } };
		assert.equal(refused.status, 409);
		await call(`/api/admin/questionnaires/${other.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});

	it('shows the client the questionnaire with a badge until opened', async () => {
		const visibility = (await call('/visibility', { auth: asker })).body.apps.participate;
		assert.deepEqual(visibility, { visible: true, badge: 1 });
		const items = (await call('/api/me', { auth: asker })).body.items;
		assert.equal(items.length, 1);
		assert.equal(items[0].status, 'new');
		const opened = await call(`/api/me/${items[0].key}`, { auth: asker });
		assert.equal(opened.body.definition.title, 'Erstgespräch');
		assert.equal(opened.body.editable, true);
		assert.deepEqual((await call('/visibility', { auth: asker })).body.apps.participate, { visible: true });
		assert.equal((await call(`/api/me/${items[0].key}`, { auth: askerToken('asker-2') })).status, 404);
	});

	it('keeps drafts private and checks required answers on submit', async () => {
		const key = `a-${assignmentId}`;
		const saved = await call(`/api/me/${key}`, { auth: asker, method: 'PUT', body: { answers: { substance: 'gam' }, page: 1 } });
		assert.equal(saved.status, 200);
		const peek = await call(`/api/case/assignments/${assignmentId}`, { auth: counsellor });
		assert.equal(peek.body.status, 'in_progress');
		assert.equal(peek.body.answers, null);

		const missing = await call(`/api/me/${key}/submit`, { auth: asker, method: 'POST', body: { answers: { substance: 'gam' } } });
		assert.equal(missing.status, 422);
		assert.deepEqual(missing.body.missing, ['games']);

		const submitted = await call(`/api/me/${key}/submit`, {
			auth: asker,
			method: 'POST',
			body: { answers: { substance: 'gam', games: ['sport'] } }
		});
		assert.equal(submitted.status, 200);
		const toCounsellors = takeHostCalls().find((c) => c.path.endsWith('/notifications') && c.body.recipient === 'counsellors');
		assert.deepEqual(toCounsellors.body.actions[0].target, {
			appId: 'case',
			slot: 'consultant.session',
			params: { assignment: assignmentId }
		});
		assert.equal((await call(`/api/me/${key}`, { auth: asker, method: 'PUT', body: { answers: {} } })).status, 409);
	});

	it('shows the counsellor the submitted answers and keeps them', async () => {
		const read = await call(`/api/case/assignments/${assignmentId}`, { auth: counsellor });
		assert.equal(read.body.status, 'submitted');
		assert.deepEqual(read.body.answers, { substance: 'gam', games: ['sport'] });
		assert.equal(read.body.definition.pages.length, 2);
		assert.equal((await call(`/api/case/assignments/${assignmentId}`, { auth: counsellor, method: 'DELETE' })).status, 409);
		assert.equal((await call(`/api/case/assignments/${assignmentId}`, { auth: counsellorFor('asker-2') })).status, 404);
		// The same questionnaire can be released again, e.g. to repeat it later.
		const repeat = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(repeat.status, 201);
		const withdrawn = await call(`/api/case/assignments/${repeat.body.id}`, { auth: counsellor, method: 'DELETE' });
		assert.equal(withdrawn.status, 200);
		assert.equal(withdrawn.body.assignments.length, 1);
	});

	it('keeps the questions a client was given when the admin changes them', async () => {
		const asker3 = askerToken('asker-3');
		const released = await call('/api/case/assignments', {
			auth: counsellorFor('asker-3'),
			method: 'POST',
			body: { questionnaireId: instrument.id }
		});
		const key = `a-${released.body.id}`;
		await call(`/api/me/${key}`, { auth: asker3, method: 'PUT', body: { answers: { substance: 'alc' } } });
		const changed = sample();
		changed.pages[0].questions[0].label = 'Neue Frage?';
		const updated = await call(`/api/admin/questionnaires/${instrument.id}`, {
			auth: globalAdmin,
			method: 'PUT',
			body: { definition: changed }
		});
		assert.equal(updated.body.revision, 2);
		const opened = await call(`/api/me/${key}`, { auth: asker3 });
		assert.equal(opened.body.definition.pages[0].questions[0].label, 'Worum geht es?');
	});

	it('summarises the submitted answers and exports submitted and begun ones for global admins', async () => {
		const results = await call(`/api/admin/questionnaires/${instrument.id}/results`, { auth: globalAdmin });
		assert.equal(results.body.submitted, 1);
		const games = results.body.questions.find((q) => q.id === 'games');
		assert.equal(games.options.find((o) => o.id === 'sport').count, 1);

		const csv = await call(`/api/admin/questionnaires/${instrument.id}/export`, { auth: globalAdmin });
		assert.equal(csv.status, 200);
		assert.match(csv.headers.get('content-disposition'), /attachment; filename="befragung-/);
		const all = csv.body.replace(/^﻿/, '').trim().split('\r\n');
		// The submitted response and the one asker-3 began (a draft), with user ids.
		assert.equal(all.length, 3);
		assert.match(all[0], /"Version";"Messzeitpunkt";"Status";"Freigegeben \/ eingeladen am";"Begonnen am";"Abgeschickt am"/);
		assert.ok(all.some((line) => line.includes('"begonnen"')));
		assert.match(csv.body, /"asker-3"/);
		const lines = [all[0], all.find((line) => line.includes('"abgeschickt"'))];
		assert.match(lines[0], /"Neue Frage\?";"Getränke pro Woche"/);
		assert.match(lines[0], /"Freigabe-ID";"Beratungstyp";"Thema";"Themen-ID";"PLZ";"Alter \(Code\)";"Bundesland \(Code\)"/);
		assert.match(lines[1], /"Ratsuchende";"1";"3";"asker-1";"[A-Za-z0-9]+";"0";"Alkohol"/);
		// The registration data of the client profile at the release, without the username.
		assert.match(lines[1], /;"0";"Alkohol";"7";"80331";"3";"";"34";"female";"";/);
		assert.doesNotMatch(csv.body, /ratsuchend-9/);
		assert.match(lines[1], /"Glücksspiel"/);
		assert.match(lines[1], /"Sportwetten"/);
		assert.ok(takeHostCalls().some((c) => c.body.action === 'survey.exported'));

		const coded = await call(`/api/admin/questionnaires/${instrument.id}/export?format=codes`, { auth: globalAdmin });
		assert.equal(coded.status, 200);
		assert.match(coded.headers.get('content-disposition'), /filename="befragung-[A-Za-z0-9]+-codes-/);
		const codedLines = coded.body.replace(/^\uFEFF/, '').trim().split('\r\n');
		assert.match(codedLines[0], /^"response_id";"questionnaire";"version";"timepoint";"status";"released_at";"started_at";"submitted_at"/);
		assert.match(codedLines[0], /"agency_ids";"user_id";"assignment_id"/);
		assert.match(codedLines[0], /"assignment_id";"consulting_type";"topic";"topic_id";"postcode";"age_code";"state_code"/);
		assert.ok(codedLines.some((line) => line.includes(';"80331";"3";"";')));
		assert.equal(codedLines.length, 3);
		assert.equal((await call(`/api/admin/questionnaires/${instrument.id}`, { auth: globalAdmin, method: 'DELETE' })).status, 409);
	});
});

describe('a follow-up questionnaire with answers of the counsellor', () => {
	let instrument;
	let assignmentId;
	const asker = askerToken('asker-7');
	const counsellor = counsellorFor('asker-7');
	const DAY = 24 * 60 * 60 * 1000;

	it('asks the counsellor at the release, with the registration as a hint', async () => {
		instrument = await createPublished('instrument', {}, followUp());
		const listed = (await call('/api/case', { auth: counsellor })).body.instruments.find((item) => item.id === instrument.id);
		assert.equal(listed.releaseForm, true);
		const previous = clientProfile;
		clientProfile = { ...clientProfile, counsellingRelation: 'RELATIVE_COUNSELLING' };
		const form = await call(`/api/case/release/${instrument.id}`, { auth: counsellor });
		clientProfile = previous;
		assert.equal(form.status, 200);
		assert.deepEqual(form.body.definition.pages.map((page) => page.id), ['release']);
		assert.equal(form.body.profile.counsellingRelation, 'RELATIVE_COUNSELLING');
		// Without Beratungstools nothing is prefilled.
		assert.equal(form.body.releasedTools, null);
		assert.deepEqual(form.body.answers, {});

		releasedTools = [
			{ id: 'balance', title: 'Motivationswaage', releasedAt: '2026-11-01T10:00:00.000Z', withdrawnAt: null },
			{ id: 'goals', title: 'Ausgangssituation und Ziele', releasedAt: '2026-11-01T10:00:00.000Z', withdrawnAt: '2026-11-05T10:00:00.000Z' },
			{ id: 'emergency-kit', title: 'Notfallkoffer', releasedAt: '2026-11-02T10:00:00.000Z', withdrawnAt: null }
		];
		toolsCalls = [];
		const prefilled = await call(`/api/case/release/${instrument.id}`, { auth: counsellor });
		releasedTools = null;
		assert.deepEqual(prefilled.body.answers, { tools: ['balance', 'goals'] });
		assert.equal(prefilled.body.releasedTools.length, 3);
		assert.deepEqual(toolsCalls, ['consultant-1']);

		const incomplete = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id, answers: { dropout: 'yes' } } });
		assert.equal(incomplete.status, 422);
		assert.deepEqual(incomplete.body.missing, ['relation']);
		assert.equal(takeHostCalls().filter((c) => c.path.endsWith('/notifications')).length, 0);

		const released = await call('/api/case/assignments', {
			auth: counsellor,
			method: 'POST',
			body: { questionnaireId: instrument.id, answers: { dropout: 'yes', relation: 'relative', grade: 'good' } }
		});
		assert.equal(released.status, 201);
		assignmentId = released.body.id;
	});

	it('lets the client answer only their own questions, steered by the counsellor', async () => {
		const key = `a-${assignmentId}`;
		const opened = await call(`/api/me/${key}`, { auth: asker });
		assert.deepEqual(opened.body.answers, { dropout: 'yes', relation: 'relative' });
		const saved = await call(`/api/me/${key}`, { auth: asker, method: 'PUT', body: { answers: { dropout: 'no', grade: 'bad' } } });
		assert.deepEqual(saved.body.answers, { dropout: 'yes', relation: 'relative', grade: 'bad' });
		const missing = await call(`/api/me/${key}/submit`, { auth: asker, method: 'POST', body: { answers: { grade: 'bad' } } });
		assert.deepEqual(missing.body.missing, ['reason']);
		const submitted = await call(`/api/me/${key}/submit`, {
			auth: asker,
			method: 'POST',
			body: { answers: { grade: 'bad', reason: 'keine Zeit', effects: 'mehr Ruhe' } }
		});
		assert.equal(submitted.status, 200);
		const read = await call(`/api/case/assignments/${assignmentId}`, { auth: counsellor });
		assert.deepEqual(read.body.answers, { dropout: 'yes', relation: 'relative', grade: 'bad', reason: 'keine Zeit', effects: 'mehr Ruhe' });
	});

	it('lets the counsellor remind the client once, a week after the release', async () => {
		const released = await call('/api/case/assignments', {
			auth: counsellor,
			method: 'POST',
			body: { questionnaireId: instrument.id, answers: { dropout: 'no', relation: 'self' } }
		});
		const id = released.body.id;
		const open = released.body.assignments.find((assignment) => assignment.id === id);
		assert.equal(open.remindableFrom, new Date(clock + 7 * DAY).toISOString());
		takeHostCalls();
		const early = await call(`/api/case/assignments/${id}/remind`, { auth: counsellor, method: 'POST' });
		assert.equal(early.status, 409);

		const start = clock;
		clock += 8 * DAY;
		try {
			const reminded = await call(`/api/case/assignments/${id}/remind`, { auth: counsellor, method: 'POST' });
			assert.equal(reminded.status, 200);
			const entry = reminded.body.assignments.find((assignment) => assignment.id === id);
			assert.equal(entry.remindedAt, new Date(clock).toISOString());
			assert.equal(entry.remindableFrom, null);
			const calls = takeHostCalls();
			const notification = calls.find((c) => c.path.endsWith('/notifications'));
			assert.equal(notification.body.recipient, 'asker');
			assert.equal(notification.body.title.de, 'Erinnerung: Fragebogen');
			assert.deepEqual(notification.body.actions[0].target.params, { item: `a-${id}` });
			assert.ok(calls.some((c) => c.path.endsWith('/audit') && c.body.action === 'questionnaire.reminded'));
			assert.equal((await call(`/api/case/assignments/${id}/remind`, { auth: counsellor, method: 'POST' })).status, 409);
			// A submitted one cannot be reminded.
			assert.equal((await call(`/api/case/assignments/${assignmentId}/remind`, { auth: counsellor, method: 'POST' })).status, 409);
		} finally {
			clock = start;
		}
		await call(`/api/case/assignments/${id}`, { auth: counsellor, method: 'DELETE' });
	});

	it('is not possible in an evaluation', async () => {
		const created = await call('/api/admin/questionnaires', {
			auth: globalAdmin,
			method: 'POST',
			body: { kind: 'evaluation', definition: followUp(), audience: { roles: ['asker'] } }
		});
		assert.equal(created.status, 201);
		assert.ok(created.body.problems.includes('Eine Evaluation kann keine Seiten für die Beratung haben.'));
		const publish = await call(`/api/admin/questionnaires/${created.body.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'active' } });
		assert.equal(publish.status, 422);
		await call(`/api/admin/questionnaires/${created.body.id}`, { auth: globalAdmin, method: 'DELETE' });
	});
});

describe('evaluations', () => {
	let evaluation;

	it('reach the chosen roles of the chosen Träger within the period', async () => {
		evaluation = await createPublished('evaluation', {
			audience: { roles: ['consultant'], tenantIds: [1] },
			startsAt: '2026-12-01T00:00:00Z',
			endsAt: '2026-12-31T23:59:59Z'
		});
		const consultant = counsellorToken('consultant-7');
		assert.deepEqual((await call('/visibility', { auth: consultant })).body.apps.participate, { visible: true, badge: 1 });
		assert.equal((await call('/api/me', { auth: askerToken('asker-9') })).body.items.length, 0);
		assert.equal((await call('/api/me', { auth: counsellorToken('consultant-8', 2) })).body.items.length, 0);

		const key = `e-${evaluation.id}`;
		assert.equal((await call(`/api/me/${key}`, { auth: askerToken('asker-9') })).status, 404);
		const submitted = await call(`/api/me/${key}/submit`, {
			auth: consultant,
			method: 'POST',
			body: { answers: { substance: 'alc', drinks: 3 } }
		});
		assert.equal(submitted.status, 200);
		assert.ok(!takeHostCalls().some((c) => c.path.endsWith('/notifications')));
		assert.deepEqual((await call('/visibility', { auth: consultant })).body.apps.participate, { visible: false });
	});

	it('can be declined', async () => {
		const consultant = counsellorToken('consultant-10');
		const declined = await call(`/api/me/e-${evaluation.id}/decline`, { auth: consultant, method: 'POST' });
		assert.equal(declined.status, 200);
		assert.equal((await call('/api/me', { auth: consultant })).body.items[0].status, 'declined');
	});

	it('filters clients by the postcode of their registration and keeps their registration data', async () => {
		const byPostcode = await createPublished('evaluation', { audience: { roles: ['asker'], postcodes: ['80'] } });
		const registration = (sessionId, postcode) => ({ sessionId, agencyId: 1, consultingType: 0, topic: { id: 7, name: 'Alkohol' }, postcode, age: '3', state: null, userAge: 40, gender: 'male', counsellingRelation: null });
		contexts = {
			'asker-munich': { agencyIds: [1], sessions: [], registration: [registration(5, '10115'), registration(8, '80331')] },
			'asker-berlin': { agencyIds: [1], sessions: [], registration: [registration(6, '10115')] }
		};
		const key = `e-${byPostcode.id}`;
		assert.ok((await call('/api/me', { auth: askerToken('asker-munich') })).body.items.some((item) => item.key === key));
		assert.ok(!(await call('/api/me', { auth: askerToken('asker-berlin') })).body.items.some((item) => item.key === key));
		const sent = await call(`/api/me/${key}/submit`, {
			auth: askerToken('asker-munich'),
			method: 'POST',
			body: { answers: { substance: 'alc' } }
		});
		assert.equal(sent.status, 200);
		const csv = await call(`/api/admin/questionnaires/${byPostcode.id}/export?format=codes`, { auth: globalAdmin });
		// The newest session's registration data.
		assert.match(csv.body, /;"0";"Alkohol";"7";"80331";"3";"";"40";"male";"";/);
		await call(`/api/admin/questionnaires/${byPostcode.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});

	it('filters by agency through the host context', async () => {
		const filtered = await createPublished('evaluation', { audience: { roles: ['asker'], agencyIds: [42] } });
		contexts = { 'asker-in': { agencyIds: [42], sessions: [] }, 'asker-out': { agencyIds: [7], sessions: [] } };
		const inside = (await call('/api/me', { auth: askerToken('asker-in') })).body.items;
		assert.ok(inside.some((item) => item.key === `e-${filtered.id}`));
		const outside = (await call('/api/me', { auth: askerToken('asker-out') })).body.items;
		assert.ok(!outside.some((item) => item.key === `e-${filtered.id}`));
		await call(`/api/admin/questionnaires/${filtered.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});

	it('ends with its period', async () => {
		clock = Date.parse('2027-01-02T10:00:00Z');
		const consultant = counsellorToken('consultant-11');
		assert.equal((await call('/api/me', { auth: consultant })).body.items.length, 0);
		assert.equal((await call(`/api/me/e-${evaluation.id}`, { auth: consultant })).status, 404);
		// Who answered can still read their answers.
		const own = await call(`/api/me/e-${evaluation.id}`, { auth: counsellorToken('consultant-7') });
		assert.equal(own.status, 200);
		assert.equal(own.body.editable, false);
		clock = Date.parse('2026-12-08T10:00:00Z');
	});
});

describe('the audience of an evaluation in detail', () => {
	const DAY = 24 * 60 * 60 * 1000;
	const close = (questionnaire) => call(`/api/admin/questionnaires/${questionnaire.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	const sees = async (sub, questionnaire) => (await call('/api/me', { auth: askerToken(sub, 5) })).body.items.some((item) => item.key === `e-${questionnaire.id}`);
	const person = (age, gender) => ({ agencyIds: [1], sessions: [], registration: [{ sessionId: 1, consultingType: 0, topic: { id: 7, name: 'Alkohol' }, postcode: '80331', userAge: age, gender, counsellingRelation: 'SELF_COUNSELLING' }] });

	it('combines criteria from the registration and the tools, with groups and exclusion', async () => {
		const evaluation = await createPublished('evaluation', {
			audience: {
				roles: ['asker'],
				criteria: {
					items: [
						{ field: 'age', min: 30 },
						{ field: 'gender', values: ['FEMALE'], not: true },
						{ any: true, items: [{ field: 'toolReleased', values: ['balance'], min: 14 }, { field: 'toolUsed', values: ['goals'] }] }
					]
				}
			}
		});
		assert.equal(evaluation.audience.criteria.items.length, 3);
		const tool = (id, releasedAt, entries = 0) => ({ id, releasedAt, withdrawnAt: null, entries, lastChangedAt: null });
		contexts = {
			'crit-a': person(40, 'male'),
			'crit-b': person(40, 'male'),
			'crit-c': person(25, 'male'),
			'crit-d': person(40, 'female'),
			'crit-e': person(40, 'male'),
			'crit-f': person(40, 'male')
		};
		ownTools = {
			'crit-a': [tool('balance', '2026-11-18T10:00:00.000Z')],
			'crit-b': [tool('balance', '2026-12-03T10:00:00.000Z')],
			'crit-c': [tool('balance', '2026-11-18T10:00:00.000Z')],
			'crit-d': [tool('goals', null, 3)],
			'crit-f': [tool('goals', null, 2)]
		};
		const seen = {};
		for (const sub of Object.keys(contexts)) {
			seen[sub] = await sees(sub, evaluation);
		}
		assert.deepEqual(seen, { 'crit-a': true, 'crit-b': false, 'crit-c': false, 'crit-d': false, 'crit-e': false, 'crit-f': true });
		// Once invited, a person keeps it when their data changes.
		contexts['crit-a'] = person(20, 'male');
		assert.equal(await sees('crit-a', evaluation), true);
		await close(evaluation);
	});

	it('invites a sample, up to a limit, for a number of days', async () => {
		const sampled = await createPublished('evaluation', { audience: { roles: ['asker'], sample: { percent: 50 } } });
		const subs = Array.from({ length: 10 }, (_, index) => `sample-${index}`);
		for (const sub of subs) {
			assert.equal(await sees(sub, sampled), inSample(sampled.audience, sampled.id, sub), sub);
		}
		await close(sampled);

		const limited = await createPublished('evaluation', { audience: { roles: ['asker'], limit: 1, validDays: 14 } });
		assert.equal(await sees('limit-1', limited), true);
		assert.equal(await sees('limit-2', limited), false);
		const listed = (await call('/api/me', { auth: askerToken('limit-1', 5) })).body.items.find((item) => item.key === `e-${limited.id}`);
		assert.equal(listed.receivedAt, new Date(clock).toISOString());
		assert.equal(listed.endsAt, new Date(clock + 14 * DAY).toISOString());
		const start = clock;
		clock += 15 * DAY;
		assert.equal(await sees('limit-1', limited), false);
		assert.equal((await call(`/api/me/e-${limited.id}`, { auth: askerToken('limit-1', 5) })).status, 404);
		clock = start;
		const counts = (await call('/api/admin/questionnaires', { auth: globalAdmin })).body.questionnaires.find((item) => item.id === limited.id).counts;
		assert.equal(counts.invited, 1);
		await close(limited);
	});

	it('leaves out who opted out, and filters by earlier evaluations', async () => {
		const optOut = await call('/api/me/opt-out', { auth: askerToken('history-1', 5), method: 'PUT', body: { optedOut: true } });
		assert.deepEqual(optOut.body, { optedOut: true });
		const first = await createPublished('evaluation', { audience: { roles: ['asker'] } });
		const listed = await call('/api/me', { auth: askerToken('history-1', 5) });
		assert.equal(listed.body.optedOut, true);
		assert.equal(listed.body.items.some((item) => item.key === `e-${first.id}`), false);
		await call('/api/me/opt-out', { auth: askerToken('history-1', 5), method: 'PUT', body: { optedOut: false } });
		assert.equal(await sees('history-1', first), true);
		assert.equal(await sees('history-2', first), true);
		const sent = await call(`/api/me/e-${first.id}/submit`, { auth: askerToken('history-1', 5), method: 'POST', body: { answers: { substance: 'alc' } } });
		assert.equal(sent.status, 200);
		const csv = await call(`/api/admin/questionnaires/${first.id}/export?format=codes`, { auth: globalAdmin });
		// The date of the invitation stands in the column of the release.
		assert.match(csv.body, new RegExp(`"${new Date(clock).toISOString().replace(/[.]/g, '\\.')}"`));

		const again = await createPublished('evaluation', { audience: { roles: ['asker'], criteria: { items: [{ field: 'submitted', min: 1 }, { field: 'lastSubmittedDays', max: 30 }] } } });
		assert.equal(await sees('history-1', again), true);
		assert.equal(await sees('history-2', again), false);
		await close(first);
		await close(again);
	});

	it('invites by what the audience query answers, and counts with it', async () => {
		coreAudience = { 'role=asker': ['core-1', 'core-2', 'core-3'], 'role=asker&appointmentsMin=1': ['core-1', 'core-3'] };
		const audience = { roles: ['asker'], tenantIds: [5], criteria: { items: [{ field: 'appointments', min: 1 }] } };
		const evaluation = await createPublished('evaluation', { audience });
		assert.equal(await sees('core-1', evaluation), true);
		assert.equal(await sees('core-2', evaluation), false);

		const count = (body, auth = globalAdmin) => call('/api/admin/audience/count', { auth, method: 'POST', body });
		assert.deepEqual((await count({ audience, id: evaluation.id })).body, { matching: 2, byRole: { asker: 2 }, invited: 1, reachable: 1 });
		assert.equal((await count({ audience: { roles: ['asker'] } })).status, 422);
		assert.equal((await count({ audience: { ...audience, criteria: { items: [{ field: 'groupChat' }] } } })).status, 503);
		assert.equal((await count({ audience, id: evaluation.id }, levelTenantAdmin)).status, 404);
		assert.equal((await count({ audience }, askerToken('core-1', 5))).status, 403);
		coreAudience = {};
		await close(evaluation);
	});

	it('does not publish criteria without values', async () => {
		const created = await call('/api/admin/questionnaires', {
			auth: globalAdmin,
			method: 'POST',
			body: { kind: 'evaluation', definition: sample(), audience: { roles: ['asker'], criteria: { items: [{ field: 'gender', values: [] }, { field: 'age' }] } } }
		});
		assert.equal(created.status, 201);
		const published = await call(`/api/admin/questionnaires/${created.body.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'active' } });
		assert.equal(published.status, 422);
		assert.equal(published.body.problems.length, 2);
	});
});

describe('evaluations of a Träger', () => {
	const traegerAdmin = token({ sub: 'admin-5', roles: ['tenant-admin'], tenantId: 1, adminLevel: 'tenant' });
	const otherTraegerAdmin = token({ sub: 'admin-6', roles: ['single-tenant-admin'], tenantId: 2, adminLevel: 'tenant' });
	let own;

	it('are built by Träger admins for their own Träger only', async () => {
		const instrument = await call('/api/admin/questionnaires', {
			auth: traegerAdmin,
			method: 'POST',
			body: { kind: 'instrument', definition: sample() }
		});
		assert.equal(instrument.status, 403);
		const created = await call('/api/admin/questionnaires', {
			auth: traegerAdmin,
			method: 'POST',
			body: { kind: 'evaluation', definition: sample(), audience: { roles: ['asker'], tenantIds: [2, 3] } }
		});
		assert.equal(created.status, 201);
		assert.deepEqual(created.body.audience.tenantIds, [1]);
		assert.equal(created.body.ownerTenantId, 1);
		own = created.body;
		const changed = await call(`/api/admin/questionnaires/${own.id}`, {
			auth: traegerAdmin,
			method: 'PUT',
			body: { definition: sample(), audience: { roles: ['asker'], tenantIds: [] } }
		});
		assert.deepEqual(changed.body.audience.tenantIds, [1]);
		const published = await call(`/api/admin/questionnaires/${own.id}/status`, { auth: traegerAdmin, method: 'POST', body: { status: 'active' } });
		assert.equal(published.status, 200);
	});

	it('reach the clients of that Träger', async () => {
		assert.ok((await call('/api/me', { auth: askerToken('asker-t1', 1) })).body.items.some((item) => item.key === `e-${own.id}`));
		assert.ok(!(await call('/api/me', { auth: askerToken('asker-t2', 2) })).body.items.some((item) => item.key === `e-${own.id}`));
	});

	it('stay hidden from other Träger, not from global admins', async () => {
		const others = (await call('/api/admin/questionnaires', { auth: otherTraegerAdmin })).body.questionnaires;
		assert.ok(!others.some((item) => item.id === own.id));
		assert.equal((await call(`/api/admin/questionnaires/${own.id}/results`, { auth: otherTraegerAdmin })).status, 404);
		assert.equal((await call(`/api/admin/questionnaires/${own.id}/export`, { auth: otherTraegerAdmin })).status, 404);
		const mine = (await call('/api/admin/questionnaires', { auth: traegerAdmin })).body.questionnaires;
		assert.deepEqual(mine.map((item) => item.id), [own.id]);
		const all = (await call('/api/admin/questionnaires', { auth: globalAdmin })).body.questionnaires;
		assert.equal(all.find((item) => item.id === own.id).ownerTenantId, 1);
		// A global admin's change keeps the evaluation within its Träger.
		const edited = await call(`/api/admin/questionnaires/${own.id}`, {
			auth: globalAdmin,
			method: 'PUT',
			body: { definition: sample(), audience: { roles: ['asker'], tenantIds: [] } }
		});
		assert.deepEqual(edited.body.audience.tenantIds, [1]);
		assert.equal((await call(`/api/admin/questionnaires/${own.id}/export`, { auth: traegerAdmin })).status, 200);
		await call(`/api/admin/questionnaires/${own.id}/status`, { auth: traegerAdmin, method: 'POST', body: { status: 'closed' } });
	});
});

describe('invitation e-mail', () => {
	const invitation = { subject: 'Ihre Meinung zählt', text: 'Hallo {{username}},\n\nbitte füllen Sie den Fragebogen aus.' };

	it('goes with the release and the reminder', async () => {
		const instrument = await createPublished('instrument', {}, { ...sample(), invitation });
		const counsellor = counsellorFor('asker-mail');
		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(released.status, 201);
		const email = { subject: { de: invitation.subject }, text: { de: invitation.text }, button: { de: 'Zum Fragebogen' } };
		const sent = takeHostCalls().find((c) => c.path.endsWith('/notifications'));
		assert.deepEqual(sent.body.email, email);

		const start = clock;
		clock += 8 * 24 * 60 * 60 * 1000;
		try {
			const reminded = await call(`/api/case/assignments/${released.body.id}/remind`, { auth: counsellor, method: 'POST' });
			assert.equal(reminded.status, 200, JSON.stringify(reminded.body));
			assert.deepEqual(takeHostCalls().find((c) => c.path.endsWith('/notifications')).body.email, email);
		} finally {
			clock = start;
		}
		await call(`/api/admin/questionnaires/${instrument.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});

	it('shows the counsellor when the add-on reminds by itself, and keeps how the client is addressed', async () => {
		const instrument = await createPublished('instrument', {}, { ...sample(), invitation, remindAfterDays: 5 });
		const auth = token({ sub: 'consultant-1', roles: ['consultant'], askerId: 'asker-auto', sessionId: 9, agencyId: 3, informal: true });
		const released = await call('/api/case/assignments', { auth, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(released.status, 201);
		assert.equal(released.body.assignments[0].autoReminderAt, new Date(clock + 5 * 24 * 60 * 60 * 1000).toISOString());
		const store = createStore(pool);
		assert.equal((await store.assignment(released.body.id)).informal, true);
		await store.markReminded(released.body.id);
		assert.equal((await call('/api/case', { auth })).body.assignments[0].autoReminderAt, null);
		await call(`/api/admin/questionnaires/${instrument.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
		takeHostCalls();
	});

	it('is dropped when the host refuses it, and the notification still goes out', async () => {
		const instrument = await createPublished('instrument', {}, { ...sample(), invitation });
		refuseEmail = true;
		try {
			const released = await call('/api/case/assignments', { auth: counsellorFor('asker-nomail'), method: 'POST', body: { questionnaireId: instrument.id } });
			assert.equal(released.status, 201);
			const sent = takeHostCalls().filter((c) => c.path.endsWith('/notifications'));
			assert.deepEqual(sent.map((c) => Boolean(c.body.email)), [true, false]);
			assert.ok(sent[1].body.actions);
		} finally {
			refuseEmail = false;
		}
		await call(`/api/admin/questionnaires/${instrument.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});

	it('is not sent for a questionnaire without one', async () => {
		const instrument = await createPublished('instrument');
		await call('/api/case/assignments', { auth: counsellorFor('asker-plain'), method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(takeHostCalls().find((c) => c.path.endsWith('/notifications')).body.email, undefined);
		await call(`/api/admin/questionnaires/${instrument.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});
});

describe('older hosts', () => {
	it('get notifications without buttons and no client profile', async () => {
		const instrument = await createPublished('instrument');
		refuseActions = true;
		const saved = clientProfile;
		clientProfile = null;
		try {
			const released = await call('/api/case/assignments', {
				auth: counsellorFor('asker-old'),
				method: 'POST',
				body: { questionnaireId: instrument.id }
			});
			assert.equal(released.status, 201);
			const sent = takeHostCalls().filter((c) => c.path.endsWith('/notifications'));
			assert.deepEqual(sent.map((c) => Boolean(c.body.actions)), [true, false]);
		} finally {
			refuseActions = false;
			clientProfile = saved;
		}
		await call(`/api/admin/questionnaires/${instrument.id}/status`, { auth: globalAdmin, method: 'POST', body: { status: 'closed' } });
	});
});

describe('lifecycle and statistics', () => {
	it('counts per Träger for the AddonService', async () => {
		const stats = await call('/stats?tenantId=1', { auth: service });
		// asker-1's questionnaire and asker-7's follow-up.
		assert.equal(stats.body.values.submitted, 2);
		// One counsellor's and one client's evaluation response (postcode filter).
		assert.equal(stats.body.values.evaluations, 2);
		assert.equal((await call('/stats?tenantId=1', { auth: askerToken('x') })).status, 403);
	});

	it('removes what a deleted person answered', async () => {
		const event = await call('/events', { auth: service, method: 'POST', body: { id: 'e1', type: 'user.deleted', userId: 'asker-1' } });
		assert.equal(event.status, 204);
		assert.equal((await call('/api/me', { auth: askerToken('asker-1') })).body.items.length, 0);
		// asker-7's follow-up stays.
		assert.equal((await call('/stats?tenantId=1', { auth: service })).body.values.submitted, 1);
		assert.equal((await call('/events', { auth: askerToken('x'), method: 'POST', body: {} })).status, 403);
	});
});

describe('a questionnaire the counsellor reads only with consent', () => {
	const asker = askerToken('asker-8');
	const counsellor = counsellorFor('asker-8');
	const definition = () => ({
		title: 'Mit Einwilligung',
		shareIf: { question: 'consent', anyOf: ['ja'] },
		pages: [
			{
				id: 'p1',
				title: '',
				questions: [
					{ id: 'how', type: 'textarea', label: 'Wie war die Beratung?' },
					{
						id: 'consent',
						type: 'single',
						label: 'Darf Ihre Beraterin / Ihr Berater die Antworten sehen?',
						required: true,
						options: [
							{ id: 'ja', label: 'ja' },
							{ id: 'nein', label: 'nein' }
						]
					}
				]
			}
		]
	});
	let instrument;

	const answer = async (consent) => {
		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		assert.equal(released.status, 201);
		takeHostCalls();
		const sent = await call(`/api/me/a-${released.body.id}/submit`, { auth: asker, method: 'POST', body: { answers: { how: 'gut', consent } } });
		assert.equal(sent.status, 200);
		return released.body.id;
	};

	it('keeps the answers from the counsellor without consent', async () => {
		instrument = await createPublished('instrument', {}, definition());
		assert.deepEqual(instrument.definition.shareIf, { question: 'consent', anyOf: ['ja'] });
		const id = await answer('nein');
		const notification = takeHostCalls().find((c) => c.path.endsWith('/notifications'));
		assert.match(notification.body.text.de, /nicht für die Beratung freigegeben/);
		assert.equal(notification.body.actions, undefined);
		const read = await call(`/api/case/assignments/${id}`, { auth: counsellor });
		assert.equal(read.body.shared, false);
		assert.equal(read.body.answers, null);
		assert.equal(read.body.definition, null);
		const listed = (await call('/api/case', { auth: counsellor })).body.assignments.find((assignment) => assignment.id === id);
		assert.equal(listed.shared, false);
	});

	it('shows them with consent', async () => {
		const id = await answer('ja');
		const notification = takeHostCalls().find((c) => c.path.endsWith('/notifications'));
		assert.equal(notification.body.actions.length, 1);
		const read = await call(`/api/case/assignments/${id}`, { auth: counsellor });
		assert.equal(read.body.shared, true);
		assert.deepEqual(read.body.answers, { how: 'gut', consent: 'ja' });
		assert.equal((await call('/api/case', { auth: counsellor })).body.assignments.find((assignment) => assignment.id === id).shared, true);
	});

	it('exports a begun questionnaire with the registration data', async () => {
		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: instrument.id } });
		await call(`/api/me/a-${released.body.id}`, { auth: asker, method: 'PUT', body: { answers: { how: 'erst mal so' } } });
		const coded = await call(`/api/admin/questionnaires/${instrument.id}/export?format=codes`, { auth: globalAdmin });
		const lines = coded.body.replace(/^\uFEFF/, '').trim().split('\r\n');
		assert.equal(lines.length, 4);
		const draft = lines.find((line) => line.includes('"draft"'));
		assert.match(draft, /"80331"/);
		assert.match(draft, /"erst mal so"/);
	});
});

describe('a release prefilled from an earlier questionnaire', () => {
	const asker = askerToken('asker-9');
	const counsellor = counsellorFor('asker-9');
	const choice = (id, label, extra = {}) => ({ id, type: 'multi', label, required: true, ...extra });
	let before;
	let after;

	it('takes only what the counsellor released before the client sent it', async () => {
		before = await createPublished('instrument', {}, {
			title: 'Vorher',
			shareIf: { question: 'consent', anyOf: ['ja'] },
			pages: [
				{ id: 'c', title: '', byCounsellor: true, questions: [{ id: 'topic', type: 'single', label: 'Thema', required: true, options: [{ id: 't1', label: 'Alkohol' }, { id: 't2', label: 'Cannabis' }] }] },
				{
					id: 'p',
					title: '',
					questions: [
						choice('areas', 'Bereiche', { options: [{ id: 'a1', label: 'Alkohol' }, { id: 'a2', label: 'Cannabis' }] }),
						{ id: 'consent', type: 'single', label: 'Einsicht?', required: true, options: [{ id: 'ja', label: 'ja' }, { id: 'nein', label: 'nein' }] }
					]
				}
			]
		});
		after = await createPublished('instrument', {}, {
			title: 'Nachher',
			pages: [
				{
					id: 'c',
					title: '',
					byCounsellor: true,
					questions: [
						choice('problems', 'Probleme', {
							prefillFrom: before.id,
							options: [{ id: 'p1', label: 'Alkohol', sources: ['topic=t1', 'areas=a1'] }, { id: 'p2', label: 'Cannabis', sources: ['topic=t2', 'areas=a2'] }]
						})
					]
				},
				{ id: 'p', title: '', questions: [{ id: 'how', type: 'textarea', label: 'Wie?' }] }
			]
		});
		assert.equal(after.definition.pages[0].questions[0].prefillFrom, before.id);
		assert.deepEqual((await call(`/api/case/release/${after.id}`, { auth: counsellor })).body.earlierFrom, []);

		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: before.id, answers: { topic: 't1' } } });
		assert.equal(released.status, 201);
		const form = await call(`/api/case/release/${after.id}`, { auth: counsellor });
		assert.deepEqual(form.body.answers.problems, ['p1']);
		assert.deepEqual(form.body.earlierFrom, ['Vorher']);

		// Sent without consent: the counsellor may not read the client's answers, so they are not used.
		await call(`/api/me/a-${released.body.id}/submit`, { auth: asker, method: 'POST', body: { answers: { areas: ['a2'], consent: 'nein' } } });
		assert.deepEqual((await call(`/api/case/release/${after.id}`, { auth: counsellor })).body.answers.problems, ['p1']);
	});

	it('adds the client answers once the counsellor may read them', async () => {
		// The newest release counts.
		const start = clock;
		clock += 60 * 1000;
		const released = await call('/api/case/assignments', { auth: counsellor, method: 'POST', body: { questionnaireId: before.id, answers: { topic: 't1' } } });
		const sent = await call(`/api/me/a-${released.body.id}/submit`, { auth: asker, method: 'POST', body: { answers: { areas: ['a2'], consent: 'ja' } } });
		assert.equal(sent.status, 200);
		const form = await call(`/api/case/release/${after.id}`, { auth: counsellor });
		assert.deepEqual([...form.body.answers.problems].sort(), ['p1', 'p2']);
		clock = start;
	});
});
