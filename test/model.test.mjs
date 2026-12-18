// Matrix, slider, exclusive options, "Sonstiges" texts, number conditions, variables and the coded
// export: the parts of the model the DigiSucht questionnaires need.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAnswers, cleanDefinition, closingText, formatAnswer, missingRequired, questionHelp, questionLabel, summarize, visibility } from '../src/survey.mjs';
import { encodeCsv, exportFileName, toCodedCsv, toCsv } from '../src/export.mjs';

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
		assert.equal(header[3], 'timepoint');
		assert.deepEqual(header.slice(13, 22), [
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
		assert.deepEqual(header.slice(22), ['help_none', 'help_friends', 'help_txt', 'pgsi1', 'pgsi2', 'tage', 'warum', 'bezskala', 'art', 'art_2_txt']);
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

describe('more question types and settings of the editor', () => {
	const choice = (id) => ({ id, label: id.toUpperCase() });
	const input = () => ({
		title: 'Weitere',
		export: { timepoint: 't1', missing: { choice: '99', number: '999', text: '' } },
		closings: [{ showIf: { question: 'who', anyOf: ['rel'] }, text: 'Danke, Angehörige!' }],
		outro: 'Danke!',
		pages: [
			{
				id: 'p1',
				questions: [
					{ id: 'who', type: 'single', label: 'Wer?', options: [{ id: 'self', label: 'selbst' }, { id: 'rel', label: 'Angehörige' }] },
					{
						id: 'when',
						type: 'time',
						variable: 'uhrzeit',
						label: 'Um wie viel Uhr?',
						help: 'Ihre Uhrzeit',
						variants: [{ showIf: { question: 'who', anyOf: ['rel'] }, label: 'Um wie viel Uhr bei Ihrer / Ihrem Angehörigen?', help: 'deren Uhrzeit' }]
					},
					{ id: 'order', type: 'ranking', variable: 'rang', label: 'Was ist wichtig?', options: [{ ...choice('a'), variable: 'rang_a' }, choice('b'), choice('c')] },
					{ id: 'some', type: 'multi', label: 'Welche?', min: 2, max: 3, display: 'dropdown', options: [choice('x'), choice('y'), choice('z'), { id: 'none', label: 'keine', exclusive: true }] },
					{ id: 'weight', type: 'number', label: 'Gewicht', unit: 'kg', decimals: 1, min: 0 },
					{ id: 'drinks', type: 'numbers', label: 'Liter', decimals: 2, need: 'any', rows: [{ id: 'beer', label: 'Bier', min: 0, max: 10 }] }
				]
			}
		]
	});

	it('keeps the new settings and checks them', () => {
		const { definition: cleaned, problems } = cleanDefinition(input(), newId);
		assert.deepEqual(problems, []);
		const [, when, order, some, weight, drinks] = cleaned.pages[0].questions;
		assert.equal(when.type, 'time');
		assert.equal(when.variants.length, 1);
		assert.equal(order.options[0].variable, 'rang_a');
		assert.deepEqual([some.min, some.max, some.display], [2, 3, 'dropdown']);
		assert.deepEqual([weight.unit, weight.decimals], ['kg', 1]);
		assert.equal(drinks.decimals, 2);
		assert.equal(cleaned.export.timepoint, 't1');
		assert.equal(cleaned.closings.length, 1);

		const broken = input();
		broken.pages[0].questions[3].min = 4;
		broken.pages[0].questions[1].variants = [{ label: 'ohne Bedingung' }];
		broken.closings = [{ text: 'ohne Bedingung' }];
		const found = cleanDefinition(broken, newId).problems;
		assert.equal(found.length, 3, found.join('\n'));
	});

	it('checks times, orders, the minimum of a multiple choice and decimals', () => {
		const { definition: cleaned } = cleanDefinition(input(), newId);
		const answers = cleanAnswers(cleaned, {
			when: '07:30',
			order: ['c', 'a', 'b'],
			some: ['x'],
			weight: '72.5',
			drinks: { beer: 0.33 }
		});
		assert.deepEqual(answers, { when: '07:30', order: ['c', 'a', 'b'], some: ['x'], weight: 72.5, drinks: { beer: 0.33 } });
		assert.deepEqual(cleanAnswers(cleaned, { when: '25:00', order: ['a', 'b'], weight: 72.55, drinks: { beer: 0.333 } }), {});
		// One option is too few, "none" alone is enough; also when the question is not required.
		assert.deepEqual(missingRequired(cleaned, answers), ['some']);
		assert.deepEqual(missingRequired(cleaned, { ...answers, some: ['none'] }), []);
		assert.equal(formatAnswer(cleaned.pages[0].questions[2], ['c', 'a', 'b']), '1. C; 2. A; 3. B');
		assert.equal(formatAnswer(cleaned.pages[0].questions[4], 72.5), '72.5 kg');
		const places = summarize(cleaned, [{ answers }, { answers: { order: ['a', 'c', 'b'] } }]).find((entry) => entry.id === 'order').places;
		assert.deepEqual(places.map((place) => [place.id, place.mean]), [['a', 1.5], ['b', 3], ['c', 1.5]]);
	});

	it('words a question and the closing text by earlier answers', () => {
		const { definition: cleaned } = cleanDefinition(input(), newId);
		const when = cleaned.pages[0].questions[1];
		assert.equal(questionLabel(when, { who: 'self' }), 'Um wie viel Uhr?');
		assert.equal(questionLabel(when, { who: 'rel' }), 'Um wie viel Uhr bei Ihrer / Ihrem Angehörigen?');
		assert.equal(questionHelp(when, { who: 'rel' }), 'deren Uhrzeit');
		assert.equal(questionLabel(when), 'Um wie viel Uhr?');
		assert.equal(closingText(cleaned, { who: 'rel' }), 'Danke, Angehörige!');
		assert.equal(closingText(cleaned, { who: 'self' }), 'Danke!');
	});

	it('exports the time, the places of a ranking and the measurement point', () => {
		const { definition: cleaned } = cleanDefinition(input(), newId);
		const responses = [{ id: 'r1', revision: 1, status: 'submitted', role: 'asker', tenantId: 1, userId: 'u1', answers: { who: 'self', when: '07:30', order: ['c', 'a', 'b'] } }];
		const csv = toCodedCsv({ questionnaire: { id: 'q', definition: cleaned }, revisions: [{ revision: 1, definition: cleaned }], responses });
		const [header, row] = csv.slice(1).trim().split('\r\n').map((line) => line.split(';').map((cell) => cell.replace(/^"|"$/g, '')));
		const value = Object.fromEntries(header.map((name, index) => [name, row[index]]));
		assert.equal(value.timepoint, 't1');
		assert.equal(value.uhrzeit, '07:30');
		assert.deepEqual([value.rang_a, value.rang_2, value.rang_3], ['2', '3', '1']);
		assert.equal(value.weight, '999');
		const readable = toCsv({ questionnaire: { id: 'q', definition: cleaned }, revisions: [{ revision: 1, definition: cleaned }], responses });
		assert.match(readable, /"t1"/);
		assert.match(readable, /"1\. C; 2\. A; 3\. B"/);
	});
});
