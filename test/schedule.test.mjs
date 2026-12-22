import { after, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createSchedule } from '../src/schedule.mjs';
import { createStore } from '../src/store.mjs';
import { cleanDefinition } from '../src/survey.mjs';
import { openTestPool } from './db.mjs';
import { sample } from './fixtures.mjs';

const DAY = 24 * 60 * 60 * 1000;
const RELEASED = Date.parse('2026-12-01T10:00:00Z');
const invitation = { subject: 'Ihre Meinung zählt', text: 'Hallo {{username}},\n\nbitte füllen Sie den Fragebogen aus.' };
const quiet = { log() {}, warn() {} };

describe('automatic reminder', () => {
	let pool;
	let store;
	let clock;
	let sent;
	let delivers;
	const host = {
		notifyUser: async (tenantId, userId, notification) => {
			sent.push({ tenantId, userId, notification });
			return delivers();
		}
	};
	const schedule = () => createSchedule({ store, host, now: () => clock, log: quiet });

	before(async () => {
		pool = await openTestPool();
		store = createStore(pool);
	});
	after(() => pool.end());
	beforeEach(async () => {
		for (const table of ['responses', 'assignments', 'revisions', 'questionnaires']) {
			await pool.query(`DELETE FROM ${table}`);
		}
		sent = [];
		delivers = () => true;
		clock = RELEASED + 7 * DAY;
	});

	const questionnaire = async (extra = { remindAfterDays: 7, invitation }) => {
		const { id } = await store.createQuestionnaire({ kind: 'instrument', definition: { ...sample(), ...extra }, audience: {}, by: 'admin' });
		await store.setStatus(id, 'active');
		return id;
	};
	const release = async (questionnaireId, askerId, extra = {}) =>
		(await store.release({ questionnaireId, tenantId: 4, askerId, by: 'consultant', at: new Date(RELEASED).toISOString(), ...extra })).assignment;
	const respond = (assignment, status) =>
		store.saveResponse(
			null,
			{ questionnaireId: assignment.questionnaireId, revision: 1, assignmentId: assignment.id, tenantId: 4, userId: assignment.askerId, role: 'asker' },
			{ status, answers: {}, page: 0, metadata: {} },
			new Date(RELEASED).toISOString()
		);

	it('sends the invitation once more after the days set, and only once', async () => {
		const assignment = await release(await questionnaire(), 'asker-1');
		clock -= 1000;
		assert.deepEqual(await schedule().run(), { sent: 0, failed: 0 });
		clock += 1000;
		assert.deepEqual(await schedule().run(), { sent: 1, failed: 0 });
		assert.equal(sent[0].tenantId, 4);
		assert.equal(sent[0].userId, 'asker-1');
		assert.equal(sent[0].notification.title.de, 'Erinnerung: Fragebogen');
		assert.equal(sent[0].notification.email.subject.de, invitation.subject);
		assert.deepEqual(sent[0].notification.actions[0].target.params, { item: `a-${assignment.id}` });
		assert.equal((await store.assignment(assignment.id)).remindedAt, new Date(clock).toISOString());
		clock += DAY;
		assert.deepEqual(await schedule().run(), { sent: 0, failed: 0 });
		assert.equal(sent.length, 1);
	});

	it('reminds of a begun questionnaire, not of a sent, withdrawn or already reminded one', async () => {
		const id = await questionnaire();
		await respond(await release(id, 'begun'), 'draft');
		await respond(await release(id, 'done'), 'submitted');
		await store.revoke((await release(id, 'withdrawn')).id);
		await store.markReminded((await release(id, 'by-hand')).id);
		await schedule().run();
		assert.deepEqual(sent.map((s) => s.userId), ['begun']);
	});

	it('stays quiet without the setting and for closed questionnaires', async () => {
		await release(await questionnaire({}), 'no-setting');
		const closed = await questionnaire();
		await release(closed, 'closed');
		await store.setStatus(closed, 'closed');
		await schedule().run();
		assert.equal(sent.length, 0);
	});

	it('leaves releases alone that were due more than a week ago', async () => {
		await release(await questionnaire(), 'old');
		clock = RELEASED + 14 * DAY;
		await schedule().run();
		assert.equal(sent.length, 0);
		clock -= 60 * 60 * 1000;
		await schedule().run();
		assert.equal(sent.length, 1);
	});

	it('waits for the morning, in German time also in summer', async () => {
		await release(await questionnaire(), 'winter');
		clock = Date.parse('2026-12-08T19:00:00Z');
		await schedule().run();
		clock = Date.parse('2026-12-09T06:59:00Z');
		await schedule().run();
		assert.equal(sent.length, 0);
		clock = Date.parse('2026-12-09T07:00:00Z');
		await schedule().run();
		assert.equal(sent.length, 1);
		await release(await questionnaire(), 'summer', { at: '2026-07-01T04:00:00.000Z' });
		clock = Date.parse('2026-07-08T06:00:00Z');
		await schedule().run();
		assert.deepEqual(sent.map((s) => s.userId), ['winter', 'summer']);
	});

	it('tries again when a reminder was not delivered, without holding up the others', async () => {
		const id = await questionnaire();
		const first = await release(id, 'a');
		await release(id, 'b', { at: new Date(RELEASED + 1).toISOString() });
		clock += 1000;
		delivers = () => {
			if (sent.length === 1) {
				throw new Error('host down');
			}
			return true;
		};
		assert.deepEqual(await schedule().run(), { sent: 1, failed: 1 });
		assert.equal((await store.assignment(first.id)).remindedAt, null);
		delivers = () => true;
		assert.deepEqual(await schedule().run(), { sent: 1, failed: 0 });
		assert.deepEqual(sent.map((s) => s.userId), ['a', 'b', 'a']);
	});

	it('sends one reminder when two replicas run at the same time', async () => {
		await release(await questionnaire(), 'asker-1');
		await Promise.all([schedule().run(), schedule().run()]);
		assert.equal(sent.length, 1);
	});

	it('addresses the client as at the release', async () => {
		const id = await questionnaire();
		await release(id, 'du', { informal: true });
		await release(id, 'sie', { informal: false });
		await schedule().run();
		const text = Object.fromEntries(sent.map((s) => [s.userId, s.notification.text.de]));
		assert.match(text.du, /^Deine Beratung/);
		assert.match(text.sie, /^Ihre Beratung/);
	});

	it('takes 1 to 60 whole days as the setting', () => {
		const check = (remindAfterDays) => cleanDefinition({ ...sample(), remindAfterDays }, () => 'x1');
		assert.equal(check(7).definition.remindAfterDays, 7);
		assert.equal(check('').definition.remindAfterDays, undefined);
		assert.deepEqual(check('').problems, []);
		for (const wrong of [0, 61, 1.5, 'x']) {
			assert.equal(check(wrong).problems.length, 1, String(wrong));
		}
	});
});
