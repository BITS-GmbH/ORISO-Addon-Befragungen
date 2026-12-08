import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sample } from './fixtures.mjs';
import { cleanAnswers, cleanDefinition, formatAnswer, missingRequired, summarize, visibility } from '../src/survey.mjs';

let counter = 0;
const newId = () => `gen${(counter += 1)}`;

describe('cleanDefinition', () => {
	it('keeps a valid definition and its ids', () => {
		const { definition, problems } = cleanDefinition(sample(), newId);
		assert.deepEqual(problems, []);
		assert.equal(definition.pages[1].showIf.question, 'substance');
		assert.equal(definition.pages[0].questions[1].min, 0);
		assert.equal(definition.pages[0].questions[2].required, false);
	});

	it('gives new ids where they are missing and reports what is wrong', () => {
		const input = {
			title: '',
			pages: [
				{
					questions: [
						{ type: 'single', label: 'Nur eine Option', options: [{ label: 'a' }] },
						{ type: 'text', label: '' },
						{ type: 'bogus', label: 'x' },
						{ type: 'text', label: 'Bedingt', showIf: { question: 'later', anyOf: ['x'] } },
						{ type: 'number', label: 'Zahl', min: 5, max: 1 }
					]
				}
			]
		};
		const { definition, problems } = cleanDefinition(input, newId);
		assert.match(definition.pages[0].id, /^gen/);
		assert.ok(problems.includes('Der Titel fehlt.'));
		assert.ok(problems.some((p) => p.includes('mindestens zwei Antwortoptionen')));
		assert.ok(problems.some((p) => p.includes('Fragetext fehlt')));
		assert.ok(problems.some((p) => p.includes('unbekannter Fragetyp')));
		assert.ok(problems.some((p) => p.includes('vorherige Auswahlfrage')));
		assert.ok(problems.some((p) => p.includes('größer als der größte')));
	});

	it('rejects duplicate ids and conditions on non-choice questions', () => {
		const input = {
			title: 'T',
			pages: [
				{
					id: 'p',
					questions: [
						{ id: 'a', type: 'text', label: 'A' },
						{ id: 'a', type: 'text', label: 'B' },
						{ id: 'c', type: 'text', label: 'C', showIf: { question: 'a', anyOf: ['x'] } }
					]
				}
			]
		};
		const { problems } = cleanDefinition(input, newId);
		assert.ok(problems.some((p) => p.includes('doppelte ID a')));
		assert.ok(problems.some((p) => p.includes('nur auf Auswahlfragen')));
	});
});

describe('answers', () => {
	const { definition } = cleanDefinition(sample(), newId);

	it('shows pages and questions depending on earlier answers', () => {
		assert.deepEqual(visibility(definition, {}).pages, [0]);
		assert.ok(!visibility(definition, {}).questions.has('drinks'));
		assert.ok(visibility(definition, { substance: 'alc' }).questions.has('drinks'));
		assert.deepEqual(visibility(definition, { substance: 'gam' }).pages, [0, 1]);
	});

	it('drops invalid values and answers to hidden questions', () => {
		const answers = cleanAnswers(definition, {
			substance: 'gam',
			drinks: 12,
			games: ['slots', 'nope', 'poker'],
			note: '   ',
			unknown: 'x'
		});
		assert.deepEqual(answers, { substance: 'gam', games: ['slots', 'poker'] });
		assert.deepEqual(cleanAnswers(definition, { substance: 'alc', drinks: 500 }), { substance: 'alc' });
		assert.deepEqual(cleanAnswers(definition, { substance: 'alc', drinks: '7' }), { substance: 'alc', drinks: 7 });
	});

	it('lists missing required answers that are shown', () => {
		assert.deepEqual(missingRequired(definition, {}), ['substance']);
		assert.deepEqual(missingRequired(definition, { substance: 'alc' }), []);
		assert.deepEqual(missingRequired(definition, { substance: 'gam' }), ['games']);
	});

	it('formats and summarises answers', () => {
		const games = definition.pages[1].questions[0];
		assert.equal(formatAnswer(games, ['slots', 'poker']), 'Automaten; Poker');
		const summary = summarize(definition, [
			{ answers: { substance: 'alc', drinks: 10, note: 'eins' } },
			{ answers: { substance: 'alc', drinks: 20 } },
			{ answers: { substance: 'gam', games: ['sport'] } }
		]);
		const substance = summary.find((q) => q.id === 'substance');
		assert.deepEqual(
			substance.options.map((o) => o.count),
			[2, 1]
		);
		assert.deepEqual(summary.find((q) => q.id === 'drinks'), {
			id: 'drinks',
			label: 'Getränke pro Woche',
			type: 'number',
			answered: 2,
			min: 10,
			max: 20,
			mean: 15
		});
		assert.deepEqual(summary.find((q) => q.id === 'note').texts, ['eins']);
	});
});
