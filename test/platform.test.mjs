import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { CRITERIA, cleanAudience, criteriaOf, inSample } from '../src/audience.mjs';
import { createPlatform } from '../src/platform.mjs';

const NOW = Date.parse('2026-12-08T10:00:00Z');
const quiet = { warn() {} };

/** Sources that answer from a table of `<source> <query without role and paging>`. */
const setup = (answers, { store = {}, pageSize = 1000, urls } = {}) => {
	const asked = [];
	const clock = { now: NOW };
	const fetchImpl = async (url, init) => {
		const { host, searchParams } = new URL(url);
		const role = searchParams.get('role');
		const after = searchParams.get('after');
		for (const name of ['role', 'limit', 'after']) {
			searchParams.delete(name);
		}
		const key = `${host} ${role} ${decodeURIComponent(searchParams.toString())}`.trim();
		asked.push({ key, token: init.headers.Authorization });
		if (!(key in answers)) {
			return new Response('{}', { status: 400 });
		}
		const ids = answers[key].filter((id) => !after || id > after);
		const userIds = ids.slice(0, pageSize);
		return new Response(JSON.stringify({ total: answers[key].length, userIds, next: ids.length > pageSize ? userIds.at(-1) : null }));
	};
	const platform = createPlatform({
		serviceToken: async (tenantId) => `own-${tenantId}`,
		urls: urls ?? { core: 'http://core/audience', tools: 'http://tools/audience', docs: 'http://docs/audience' },
		store: {
			optedOutUsers: async () => new Set(),
			invitedUsers: async () => new Set(),
			evaluationHistories: async () => new Map(),
			releasingCounsellors: async () => ['k1'],
			...store
		},
		fetchImpl,
		now: () => clock.now,
		log: quiet
	});
	const count = (input, options = {}) => {
		const { audience, problems } = cleanAudience(input);
		assert.deepEqual(problems, []);
		return platform.count({ audience, criteria: criteriaOf(audience), tenantIds: [5], ...options });
	};
	return { platform, asked, clock, count };
};

const only = (roles, ...items) => ({ roles, criteria: { items } });

describe('counting an audience', () => {
	it('puts groups and exclusion together from the answers, over all pages', async () => {
		const { count, asked } = setup(
			{
				'core asker': ['a1', 'a2', 'a3', 'a4', 'a5'],
				'core asker ageFrom=18&ageTo=27': ['a1', 'a2', 'a3'],
				'core asker gender=MALE': ['a2'],
				'tools asker tool=balance&used=true': ['a3', 'a5'],
				'core asker appointmentsMin=2': ['a1', 'a4']
			},
			{ pageSize: 2 }
		);
		const result = await count(
			only(
				['asker'],
				{ field: 'age', min: 18, max: 27 },
				{ field: 'gender', values: ['MALE'], not: true },
				{ any: true, items: [{ field: 'toolUsed', values: ['balance'] }, { field: 'appointments', min: 2 }] }
			)
		);
		assert.deepEqual(result, { matching: 2, byRole: { asker: 2 }, invited: 0, reachable: 2 });
		assert.ok(asked.every((call) => call.token === 'Bearer own-5'));
	});

	it('takes days ago as whole days', async () => {
		const { count, asked } = setup({
			'core asker': ['a1'],
			'core asker enquiryFrom=2026-11-02T10:00:00.001Z&enquiryUntil=2026-11-10T10:00:00.001Z': ['a1']
		});
		assert.equal((await count(only(['asker'], { field: 'enquiryDays', min: 28, max: 35 }))).matching, 1);
		assert.equal(asked.length, 2);
	});

	it('asks for both roles when they last used the platform', async () => {
		const { count } = setup({
			'core asker': ['a1', 'a2'],
			'core asker lastUsedUntil=2026-11-10T10:00:00.001Z': ['a2'],
			'core consultant': ['k1'],
			'core consultant lastUsedUntil=2026-11-10T10:00:00.001Z': ['k1']
		});
		assert.deepEqual((await count(only(['asker', 'consultant'], { field: 'lastUsedDays', min: 28 }))).byRole, { asker: 1, consultant: 1 });
	});

	it('takes a case nobody documented as open once the enquiry is accepted', async () => {
		const { count } = setup({
			'core asker': ['new', 'running', 'ended', 'resumed', 'mixed'],
			'core asker accepted=true': ['running', 'ended', 'resumed', 'mixed'],
			'docs asker status=open': ['resumed', 'mixed'],
			'docs asker status=completed&status=aborted': ['ended', 'mixed'],
			'docs asker status=completed&until=2026-11-10T10:00:00.001Z': ['ended']
		});
		assert.equal((await count(only(['asker'], { field: 'caseStatus', values: ['open'] }))).matching, 3);
		assert.equal((await count(only(['asker'], { field: 'caseStatus', values: ['completed'], min: 28 }))).matching, 1);
	});

	it('never applies a criterion to the other role, also not when excluded', async () => {
		const { count } = setup({
			'core asker': ['a1', 'a2'],
			'core consultant': ['k1', 'k2'],
			'core consultant activeCasesMax=0': ['k2'],
			'docs consultant': ['k1']
		});
		assert.deepEqual((await count(only(['asker', 'consultant'], { field: 'activeCases', max: 0, not: true }))).byRole, { asker: 0, consultant: 1 });
		assert.deepEqual((await count(only(['asker', 'consultant'], { field: 'documents' }, { field: 'releasesSurveys' }))).byRole, { asker: 0, consultant: 1 });
	});

	it('counts whom an invitation would reach', async () => {
		const ids = ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'];
		const store = {
			optedOutUsers: async () => new Set(['a1']),
			invitedUsers: async () => new Set(['a2']),
			evaluationHistories: async () => new Map([['a3', { invited: 2, submitted: 1, declined: 0, lastSubmittedAt: null }]])
		};
		const { count } = setup({ 'core asker': ids, 'core asker agencyId=3&agencyId=4': ids.slice(0, 4), 'core asker postcode=8': ids.slice(1) }, { store });
		assert.deepEqual(await count({ roles: ['asker'] }, { questionnaireId: 'q' }), { matching: 6, byRole: { asker: 6 }, invited: 1, reachable: 4 });
		assert.equal((await count({ roles: ['asker'], limit: 3 }, { questionnaireId: 'q' })).reachable, 2);
		assert.equal((await count({ roles: ['asker'], agencyIds: [3, 4], postcodes: ['8'] })).matching, 3);
		assert.equal((await count(only(['asker'], { field: 'submitted', max: 0 }))).matching, 5);
		const sampled = { roles: ['asker'], sample: { percent: 50 } };
		assert.equal(
			(await count(sampled, { questionnaireId: 'q' })).reachable,
			['a3', 'a4', 'a5', 'a6'].filter((id) => inSample(sampled, 'q', id)).length
		);
	});

	it('fails rather than count without a criterion', async () => {
		const { count } = setup({ 'core asker': ['a1'] });
		await assert.rejects(count(only(['asker'], { field: 'groupChat' })), /Gruppenchat/);
		const without = setup({ 'core asker': ['a1'], 'core asker accepted=true': ['a1'] }, { urls: { core: 'http://core/audience' } });
		await assert.rejects(without.count(only(['asker'], { field: 'caseStatus', values: ['open'] })), /Beratungsstatus/);
	});

	it('explains every criterion', () => {
		for (const [field, { hint }] of Object.entries(CRITERIA)) {
			assert.ok(hint?.length > 20, field);
		}
	});

	it('has a query for every criterion that needs one', async () => {
		for (const [field, { kind, values, source, span, roles }] of Object.entries(CRITERIA)) {
			if (source === 'history') {
				continue;
			}
			const criterion = {
				field,
				...(kind === 'values' ? { values: values ? [Object.keys(values)[0]] : ['80'] } : {}),
				...(kind === 'range' || span ? { min: 1, max: 2 } : {})
			};
			const warnings = [];
			const platform = createPlatform({
				serviceToken: async () => 't',
				urls: { core: 'http://core', tools: 'http://tools', docs: 'http://docs' },
				store: { releasingCounsellors: async () => [], optedOutUsers: async () => new Set(), evaluationHistories: async () => new Map() },
				fetchImpl: async () => new Response('{"userIds":[],"next":null}'),
				log: { warn: (message) => warnings.push(message) }
			});
			const { audience, problems } = cleanAudience(only(roles, criterion));
			assert.deepEqual(problems, [], field);
			await platform.count({ audience, criteria: criteriaOf(audience), tenantIds: [1] });
			assert.deepEqual(warnings, [], field);
		}
	});
});

describe('answers about a person who is here', () => {
	const criterion = { field: 'accepted' };

	it('asks once for everybody and again after a while', async () => {
		const { platform, asked, clock } = setup({ 'core asker accepted=true': ['a1'] });
		const answer = async (userId, role = 'asker') => (await platform.personAnswers(5, role, userId, [criterion]))(criterion);
		assert.equal(await answer('a1'), true);
		assert.equal(await answer('a2'), false);
		assert.equal(await answer('k1', 'consultant'), null);
		assert.equal(asked.length, 1);
		clock.now += 16 * 60_000;
		await answer('a1');
		assert.equal(asked.length, 2);
	});

	it('does not know after a failure, and leaves other criteria alone', async () => {
		const { platform, asked, clock } = setup({});
		const answers = await platform.personAnswers(5, 'asker', 'a1', [criterion, { field: 'age', min: 1 }]);
		assert.equal(answers(criterion), null);
		assert.equal(answers({ field: 'age', min: 1 }), undefined);
		await platform.personAnswers(5, 'asker', 'a1', [criterion]);
		assert.equal(asked.length, 1);
		clock.now += 31_000;
		await platform.personAnswers(5, 'asker', 'a1', [criterion]);
		assert.equal(asked.length, 2);
	});

	it('does not let the person wait for a slow source', async () => {
		const platform = createPlatform({
			serviceToken: async () => 't',
			urls: { core: 'http://core' },
			store: {},
			fetchImpl: () => new Promise(() => {}),
			log: quiet
		});
		assert.equal((await platform.personAnswers(5, 'asker', 'a1', [criterion], 20))(criterion), null);
	});
});
