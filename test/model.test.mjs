// Matrix, slider, exclusive options, "Sonstiges" texts, number conditions, variables and the coded
// export: the parts of the model the DigiSucht questionnaires need.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAnswers, cleanDefinition, formatAnswer, missingRequired, summarize, visibility } from '../src/survey.mjs';
import { encodeCsv, exportFileName, toCodedCsv } from '../src/export.mjs';

let counter = 0;
const newId = () => `gen${(counter += 1)}`;

const definition = () => ({
	title: 'Modell',
	export: { fileName: 'modell', delimiter: ',', missing: { choice: '99', multi: '9', number: '999', text: '' } },
	pages: [
		{
			id: 'p1',
			questions: [
				{
					id: 'help',
					type: 'multi',
					label: 'An wen haben Sie sich gewendet?',
					required: true,
					selectedCode: '2',
					unselectedCode: '1',
					options: [
						{ id: 'none', label: 'An niemanden', exclusive: true, variable: 'help_none' },
						{ id: 'friends', label: 'Freunde', variable: 'help_friends' },
						{ id: 'other', label: 'Sonstiges', other: true, variable: 'help_txt' }
					]
				},
				{
					id: 'scale',
					type: 'matrix',
					label: 'Wie oft?',
					required: true,
					rows: [
						{ id: 'r1', label: 'Aussage 1', variable: 'pgsi1' },
						{ id: 'r2', label: 'Aussage 2', variable: 'pgsi2' }
					],
					options: [
						{ id: 'never', label: 'nie', code: '0' },
						{ id: 'often', label: 'oft', code: '3' }
					]
				},
				{ id: 'days', type: 'number', variable: 'tage', label: 'An wie vielen Tagen?', min: 0, max: 30 },
				{
					id: 'why',
					type: 'text',
					variable: 'warum',
					label: 'Warum nie?',
					showIf: { all: [{ question: 'days', op: 'eq', value: 0 }, { question: 'scale', row: 'r1', anyOf: ['never'] }] }
				},
				{ id: 'mood', type: 'slider', variable: 'bezskala', label: 'Beziehung', minLabel: 'sehr schlecht', maxLabel: 'sehr gut' },
				{
					id: 'kind',
					type: 'single',
					variable: 'art',
					label: 'Art',
					options: [
						{ id: 'a', label: 'A', code: '1' },
						{ id: 'b', label: 'anderes, und zwar', code: '2', other: true }
					]
				}
			]
		}
	]
});

const clean = () => {
	const { definition: cleaned, problems } = cleanDefinition(definition(), newId);
	assert.deepEqual(problems, []);
	return cleaned;
};

describe('model for the DigiSucht questionnaires', () => {
	it('keeps matrix, slider, codes, variables and export settings', () => {
		const cleaned = clean();
		const [help, scale, , why, mood] = cleaned.pages[0].questions;
		assert.equal(help.options[0].exclusive, true);
		assert.equal(help.options[2].other, true);
		assert.equal(help.selectedCode, '2');
		assert.equal(scale.rows[1].variable, 'pgsi2');
		assert.equal(scale.options[1].code, '3');
		assert.equal(why.showIf.all.length, 2);
		assert.deepEqual([mood.min, mood.max, mood.minLabel], [0, 100, 'sehr schlecht']);
		assert.deepEqual(cleaned.export, { fileName: 'modell', delimiter: ',', missing: { choice: '99', multi: '9', number: '999', text: '' } });
	});

	it('reports invalid and duplicate variable names, duplicate codes and broken conditions', () => {
		const input = definition();
		const [help, scale, days, why] = input.pages[0].questions;
		help.options[1].variable = 'help_none';
		scale.rows[0].variable = 'pgsi 1';
		scale.options[1].code = '0';
		days.variable = 'tage';
		why.showIf = { question: 'days', op: 'about', value: 1 };
		const { problems } = cleanDefinition(input, newId);
		assert.ok(problems.some((p) => p.includes('help_none kommt doppelt vor')));
		assert.ok(problems.some((p) => p.includes('„pgsi 1“')));
		assert.ok(problems.some((p) => p.includes('Ein Code kommt doppelt vor')));
		assert.ok(problems.some((p) => p.includes('einen Vergleich und eine Zahl')));
	});

	it('does not let an exclusive option be combined with another one', () => {
		const cleaned = clean();
		assert.equal(cleanAnswers(cleaned, { help: ['none', 'friends'] }).help, undefined);
		assert.deepEqual(cleanAnswers(cleaned, { help: ['friends', 'other'] }).help, ['friends', 'other']);
	});

	it('keeps the text of a "Sonstiges" option only while it is chosen', () => {
		const cleaned = clean();
		const kept = cleanAnswers(cleaned, { help: ['other'], 'help.other': 'Hausarzt', kind: 'a', 'kind.b': 'vergessen' });
		assert.equal(kept['help.other'], 'Hausarzt');
		assert.equal(kept['kind.b'], undefined);
		assert.equal(formatAnswer(cleaned.pages[0].questions[0], kept.help, kept), 'Sonstiges: Hausarzt');
	});

	it('needs every row of a required matrix and keeps partial rows of a draft', () => {
		const cleaned = clean();
		const partial = cleanAnswers(cleaned, { help: ['friends'], scale: { r1: 'never', r9: 'never', r2: 'bogus' } });
		assert.deepEqual(partial.scale, { r1: 'never' });
		assert.ok(missingRequired(cleaned, partial).includes('scale'));
		assert.ok(!missingRequired(cleaned, { ...partial, scale: { r1: 'never', r2: 'often' } }).includes('scale'));
	});

	it('shows a question only when all of its conditions hold, numbers included', () => {
		const cleaned = clean();
		const shown = (answers) => visibility(cleaned, answers).questions.has('why');
		assert.equal(shown({ days: 0, scale: { r1: 'never' } }), true);
		assert.equal(shown({ days: 3, scale: { r1: 'never' } }), false);
		assert.equal(shown({ days: 0, scale: { r1: 'often' } }), false);
		assert.equal(shown({ scale: { r1: 'never' } }), false);
		assert.equal(cleanAnswers(cleaned, { days: 5, why: 'weil' }).why, undefined);
	});

	it('summarises a matrix per row and a slider like a number', () => {
		const cleaned = clean();
		const summary = summarize(cleaned, [{ answers: { scale: { r1: 'often' }, mood: 40 } }, { answers: { scale: { r1: 'often', r2: 'never' }, mood: 80 } }]);
		const scale = summary.find((q) => q.id === 'scale');
		assert.deepEqual(scale.rows[0].options.map((o) => o.count), [0, 2]);
		assert.deepEqual(scale.rows[1].options.map((o) => o.count), [1, 0]);
		assert.equal(summary.find((q) => q.id === 'mood').mean, 60);
	});
});

describe('coded export', () => {
	const responses = [
		{
			id: 'r1',
			revision: 1,
			role: 'asker',
			tenantId: 1,
			userId: 'u1',
			assignmentId: 'a1',
			submittedAt: '2026-12-10T10:00:00.000Z',
			metadata: { agencyIds: [4, 5], profile: { consultingType: 0, topic: { id: 7, name: 'Alkohol' }, postcode: '80331', age: '3', state: null } },
			answers: { help: ['friends', 'other'], 'help.other': '=Hausarzt', scale: { r1: 'never', r2: 'often' }, days: 0, why: 'weil', kind: 'b', 'kind.b': 'Nachbar' }
		},
		{ id: 'r2', revision: 1, role: 'asker', tenantId: 1, userId: 'u2', submittedAt: '2026-12-10T11:00:00.000Z', answers: { help: ['none'], days: 4, mood: 70 } }
	];

	it('writes variable names, codes and missing codes', () => {
		const cleaned = clean();
		const csv = toCodedCsv({ questionnaire: { id: 'q1', definition: cleaned }, revisions: [{ revision: 1, definition: cleaned }], responses });
		assert.ok(csv.startsWith('﻿'));
		const [header, first, second] = csv.slice(1).trim().split('\r\n').map((line) => line.split(',').map((cell) => cell.replace(/^"|"$/g, '')));
		assert.ok(header.includes('user_id'));
		assert.deepEqual(header.slice(12, 21), [
			'consulting_type',
			'topic',
			'topic_id',
			'postcode',
			'age_code',
			'state_code',
			'age_years',
			'gender',
			'counselling_relation'
		]);
		assert.deepEqual(header.slice(21), ['help_none', 'help_friends', 'help_txt', 'pgsi1', 'pgsi2', 'tage', 'warum', 'bezskala', 'art', 'art_2_txt']);
		const row = (line) => Object.fromEntries(header.map((name, index) => [name, line[index]]));
		assert.deepEqual(
			{ ...row(first) },
			{
				...row(first),
				response_id: 'r1',
				agency_ids: '4 5',
				topic: 'Alkohol',
				postcode: '80331',
				state_code: '',
				help_none: '1',
				help_friends: '2',
				help_txt: "'=Hausarzt",
				pgsi1: '0',
				pgsi2: '3',
				tage: '0',
				warum: 'weil',
				bezskala: '999',
				art: '2',
				art_2_txt: 'Nachbar'
			}
		);
		// Not shown (why) and not answered (matrix, single choice) get the missing codes.
		const two = row(second);
		assert.deepEqual([two.help_none, two.help_friends, two.help_txt, two.pgsi1, two.warum, two.bezskala, two.art], ['2', '1', '1', '99', '', '70', '99']);
	});

	it('names the file as set in the questionnaire', () => {
		const cleaned = clean();
		assert.equal(exportFileName({ id: 'q1', definition: cleaned }, true, '2026-12-10'), 'modell.csv');
		assert.equal(exportFileName({ id: 'q1', definition: cleaned }, false, '2026-12-10'), 'befragung-q1-2026-12-10.csv');
		assert.equal(exportFileName({ id: 'q1', definition: { ...cleaned, export: { fileName: '' } } }, true, '2026-12-10'), 'befragung-q1-codes-2026-12-10.csv');
	});
});

describe('export encoding', () => {
	it('writes UTF-8 with BOM by default and Windows-1252 without BOM on request', () => {
		const csv = '\uFEFF"Größe";"5 €";"„ok“";"✓"\r\n';
		assert.equal(encodeCsv(csv).toString('utf-8'), csv);
		assert.deepEqual([...encodeCsv(csv, 'windows-1252')], [
			...Buffer.from('"Gr', 'ascii'), 0xf6, 0xdf, ...Buffer.from('e";"5 ', 'ascii'), 0x80, ...Buffer.from('";"', 'ascii'),
			0x84, ...Buffer.from('ok', 'ascii'), 0x93, ...Buffer.from('";"?"\r\n', 'ascii')
		]);
	});
});
