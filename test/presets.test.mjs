import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PRESETS, presetDefinition, seedPresets } from '../src/presets/index.mjs';
import { questionsOf } from '../src/survey.mjs';
import { createStore } from '../src/store.mjs';
import { openTestPool } from './db.mjs';

describe('presets', () => {
	let pool;
	let store;
	before(async () => {
		pool = await openTestPool();
		store = createStore(pool);
	});
	after(() => pool.end());

	it('are valid questionnaires with the variable names of the specification', () => {
		for (const preset of PRESETS) {
			assert.ok(questionsOf(presetDefinition(preset)).length > 0);
		}
		const eltern = presetDefinition(PRESETS.find((preset) => preset.key === 'digisucht-elternfragebogen'));
		const names = questionsOf(eltern).flatMap((question) => [question.variable, ...(question.rows ?? []).map((row) => row.variable), ...(question.options ?? []).map((option) => option.variable)]);
		for (const name of ['kind_rolle', 'ereignis_tod', 'ereignis_sonst_txt', 'problem_substanz', 'verhalten_glueck', 'klima_familie', 'eltern_konsum_alk', 'beratung_akt_keine', 'beratung_frueher_sonst_txt']) {
			assert.ok(names.includes(name), name);
		}
	});

	it('are created published once, and not again after an admin deleted them', async () => {
		const log = [];
		await seedPresets(store, PRESETS, (line) => log.push(line));
		await seedPresets(store, PRESETS, (line) => log.push(line));
		assert.equal(log.length, PRESETS.length);
		const active = await store.active('instrument');
		assert.equal(active.length, PRESETS.length);
		const created = active.find((questionnaire) => questionnaire.definition.title === 'Elternfragebogen');
		assert.equal(created.status, 'active');

		assert.equal(await store.deleteQuestionnaire(created.id), true);
		await seedPresets(store, PRESETS, (line) => log.push(line));
		assert.equal((await store.active('instrument')).length, PRESETS.length - 1);
	});

	it('take a newer definition as a new revision unless an admin changed them', async () => {
		const preset = (title) => ({ key: 'test-refresh', kind: 'instrument', definition: { ...PRESETS[1].definition, title } });
		const log = [];
		await seedPresets(store, [preset('Eins')], (line) => log.push(line));
		const id = (await store.active('instrument')).find((questionnaire) => questionnaire.definition.title === 'Eins').id;

		await seedPresets(store, [preset('Zwei')], (line) => log.push(line));
		let current = await store.questionnaire(id);
		assert.equal(current.definition.title, 'Zwei');
		assert.equal(current.revision, 2);
		await seedPresets(store, [preset('Zwei')], (line) => log.push(line));
		assert.equal((await store.questionnaire(id)).revision, 2);

		await store.updateQuestionnaire(id, { definition: { ...current.definition, title: 'Vom Admin' }, audience: {} });
		await seedPresets(store, [preset('Drei')], (line) => log.push(line));
		current = await store.questionnaire(id);
		assert.equal(current.definition.title, 'Vom Admin');
		assert.match(log.at(-1), /an admin changed it/);
	});
});
