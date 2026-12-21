import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { followUp, sample } from './fixtures.mjs';
import {
	cleanAnswers,
	cleanDefinition,
	cleanReleaseAnswers,
	counsellorPart,
	formatAnswer,
	missingRequired,
	prefillAnswers,
	summarize,
	visibility,
	withReleaseAnswers
} from '../src/survey.mjs';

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
		assert.ok(problems.some((p) => p.includes('vorherige Frage')));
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
		assert.ok(problems.some((p) => p.includes('nur auf Auswahl-')));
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

describe('pages the counsellor fills in at the release', () => {
	it('are kept, must lead and leave a page for the client', () => {
		assert.deepEqual(cleanDefinition(followUp(), newId).problems, []);
		assert.equal(cleanDefinition(followUp(), newId).definition.pages[0].byCounsellor, true);
		const late = followUp();
		late.pages.push({ ...late.pages[0], id: 'late', questions: [{ id: 'late-q', type: 'text', label: 'Spät' }] });
		assert.ok(cleanDefinition(late, newId).problems.includes('Seiten, die die Beratung bei der Freigabe ausfüllt, müssen am Anfang stehen.'));
		const onlyCounsellor = { title: 'x', pages: [followUp().pages[0]] };
		assert.ok(cleanDefinition(onlyCounsellor, newId).problems.includes('Der Fragebogen braucht mindestens eine Seite für die ratsuchende Person.'));
	});

	it('take only the counsellor answers at the release', () => {
		const definition = followUp();
		assert.deepEqual(
			counsellorPart(definition).pages.map((page) => page.id),
			['release']
		);
		assert.deepEqual(cleanReleaseAnswers(definition, { dropout: 'yes', relation: 'self', grade: 'good' }), { dropout: 'yes', relation: 'self' });
		assert.deepEqual(missingRequired(counsellorPart(definition), { dropout: 'no' }), ['relation']);
	});

	it('steer the client questions, which the client cannot change', () => {
		const definition = followUp();
		const release = { dropout: 'yes', relation: 'relative' };
		const answers = withReleaseAnswers(definition, { dropout: 'no', grade: 'bad', reason: 'zu viel' }, release);
		assert.deepEqual(answers, { dropout: 'yes', relation: 'relative', grade: 'bad', reason: 'zu viel' });
		assert.deepEqual(visibility(definition, answers, { client: true }).pages, [1, 2, 3]);
		assert.deepEqual(visibility(definition, answers).pages, [0, 1, 2, 3]);
		assert.deepEqual(missingRequired(definition, withReleaseAnswers(definition, { grade: 'good' }, release)), ['reason']);
		assert.deepEqual(visibility(definition, withReleaseAnswers(definition, {}, { dropout: 'no', relation: 'self' }), { client: true }).pages, [1]);
	});
});

describe('prefilling the counsellor questions', () => {
	it('keeps the source only on a multiple choice of the counsellor', () => {
		const { definition } = cleanDefinition(followUp(), newId);
		assert.equal(definition.pages[0].questions[1].prefill, 'released-tools');
		const elsewhere = followUp();
		elsewhere.pages[1].questions[0].prefill = 'released-tools';
		assert.equal(cleanDefinition(elsewhere, newId).definition.pages[1].questions[0].prefill, undefined);
	});

	it('chooses the options named like a released tool, by title or code', () => {
		const tools = [{ id: 'goals', title: 'Ausgangssituation und Ziele' }, { id: 'x', title: ' motivationswaage ' }];
		assert.deepEqual(prefillAnswers(followUp(), { releasedTools: tools }), { tools: ['balance', 'goals'] });
		assert.deepEqual(prefillAnswers(followUp(), { releasedTools: [] }), {});
		assert.deepEqual(prefillAnswers(followUp(), {}), {});
	});
});

describe('invitation e-mail', () => {
	const clean = (invitation) => cleanDefinition({ ...sample(), invitation }, newId);

	it('keeps subject and text, with {{username}} and paragraphs', () => {
		const { definition, problems } = clean({ subject: ' Ihre Meinung ', text: 'Hallo {{username}},\r\n\r\nz.B. ca. 5 Min., d.h. bis 12:30 Uhr.' });
		assert.deepEqual(problems, []);
		assert.deepEqual(definition.invitation, { subject: 'Ihre Meinung', text: 'Hallo {{username}},\n\nz.B. ca. 5 Min., d.h. bis 12:30 Uhr.' });
	});

	it('is left out when empty', () => {
		const { definition, problems } = clean({ subject: '', text: '' });
		assert.deepEqual(problems, []);
		assert.equal(definition.invitation, undefined);
	});

	it('needs both subject and text', () => {
		assert.match(clean({ subject: 'Betreff', text: '' }).problems.join(' '), /Betreff und einen Text/);
	});

	it('keeps https links and addresses', () => {
		assert.deepEqual(clean({ subject: 'Neu auf digisucht.de', text: 'Mehr unter https://example.org/info, www.example.org oder team@example.org.' }).problems, []);
	});

	it('refuses other links, markup and other placeholders', () => {
		for (const text of ['http://example.org', 'javascript:alert(1)', 'https://bank.example@evil.example/']) {
			assert.match(clean({ subject: 'Betreff', text }).problems.join(' '), /nur als https-Adresse/, text);
		}
		assert.match(clean({ subject: 'Betreff', text: '<b>Hallo</b>' }).problems.join(' '), /spitzen Klammern/);
		assert.match(clean({ subject: 'Betreff', text: 'Hallo {{loginUrl}}' }).problems.join(' '), /nur \{\{username\}\}/);
		assert.match(clean({ subject: 'Hallo {{username}}', text: 'Text' }).problems.join(' '), /nur im Text/);
	});
});
