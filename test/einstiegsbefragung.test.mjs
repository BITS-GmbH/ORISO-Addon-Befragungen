// The Einstiegsbefragung against delphi's specification: filters, the codes of its examples.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { einstiegsbefragung } from '../src/presets/einstiegsbefragung.mjs';
import { presetDefinition } from '../src/presets/index.mjs';
import { cleanAnswers, formatAnswer, missingRequired, prefillAnswers, questionLabel, questionsOf, rowLabel, summarize, visibility } from '../src/survey.mjs';
import { toCodedCsv } from '../src/export.mjs';

const definition = presetDefinition(einstiegsbefragung);
const question = (id) => questionsOf(definition).find((entry) => entry.id === id);
const self = { beratung_fuer: 'fuer_selbst', thema: 'thema01', geschl: 'geschl_m' };
const relative = { beratung_fuer: 'fuer_angehoerige', geschl: 'geschl_w' };

const exported = (answers) => {
	const csv = toCodedCsv({
		questionnaire: { id: 'q', definition },
		revisions: [{ revision: 1, definition }],
		responses: [{ id: 'r', revision: 1, role: 'asker', answers: cleanAnswers(definition, answers) }]
	});
	const [header, row] = csv
		.replace('\uFEFF', '')
		.trim()
		.split('\r\n')
		.map((line) => line.slice(1, -1).split('","'));
	return Object.fromEntries(header.map((name, index) => [name, row[index]]));
};
const slots = (row, name) => Array.from({ length: 15 }, (_, index) => row[`${name}${String(index + 1).padStart(2, '0')}`]);
const padded = (values, missing) => [...values, ...Array(15 - values.length).fill(missing)];
const shownPages = (answers) => visibility(definition, answers, { client: true }).pages.map((index) => definition.pages[index].id);

describe('Einstiegsbefragung', () => {
	it('codes the substances as in example 1 of the specification', () => {
		const row = exported({
			...self,
			subcode: ['sub111', 'sub100', 'sub161'],
			ktbegsu: { ktbegsu_100: 20, ktbegsu_161: 2, ktbegsu_111: 0 },
			konavsu: ['konavsu_111'],
			alteksu: { alteksu_100: 14, alteksu_161: 25, alteksu_111: 50 }
		});
		assert.deepEqual(slots(row, 'subcode'), padded(['100', '161', '111'], '0'));
		assert.deepEqual(slots(row, 'ktbegsu'), padded(['20', '2', '0'], '99'));
		assert.deepEqual(slots(row, 'konavsu'), padded(['0', '0', '2'], '0'));
		assert.deepEqual(slots(row, 'alteksu'), padded(['14', '25', '50'], '0'));
	});

	it('codes a prescribable substance without prescription as 1', () => {
		const row = exported({ ...self, subcode: ['sub121', 'sub141', 'sub132'], konavsu: ['konavsu_132'] });
		assert.deepEqual(slots(row, 'konavsu'), padded(['1', '0', '2'], '0'));
		assert.equal(exported({ ...self, subcode: ['sub121'] }).konavsu01, '1');
	});

	it('takes at most 15 substances', () => {
		const ids = question('subcode').options.map((option) => option.id);
		assert.equal(cleanAnswers(definition, { ...self, subcode: ids.slice(0, 15) }).subcode.length, 15);
		assert.equal(cleanAnswers(definition, { ...self, subcode: ids.slice(0, 16) }).subcode, undefined);
	});

	it('asks clients and relatives different questions', () => {
		assert.deepEqual(shownPages(self), ['substanzen', 'konsumform', 'alkohol_woche', 'audit', 'verhalten', 'hilfen', 'psyche', 'person', 'herkunft', 'lebenslage', 'abschluss']);
		assert.deepEqual(shownPages(relative), ['angehoerige', 'angehoerige_probleme', 'angehoerige_situation', 'person', 'herkunft', 'lebenslage', 'abschluss']);
	});

	it('shows alcohol, cannabis, gambling and media by the topic or an earlier answer', () => {
		const other = { ...self, thema: 'thema14' };
		const sections = ['alkohol_woche', 'cannabis_woche', 'gluecksspiel', 'medien'];
		const shown = (answers) => shownPages(answers).filter((id) => sections.includes(id));
		assert.deepEqual(shown(other), []);
		assert.deepEqual(shown({ ...other, subcode: ['sub100', 'sub121'], problz: ['problz1', 'problz2'] }), sections);
		assert.deepEqual(shown({ ...self, thema: 'thema03' }), ['cannabis_woche']);
		assert.deepEqual(shown({ ...self, thema: 'thema11' }), ['gluecksspiel']);
		assert.deepEqual(shown({ ...self, thema: 'thema12' }), ['medien']);
		// The main substance is not asked with a behavioural topic and then coded 0.
		assert.ok(!shownPages({ ...self, thema: 'thema11', subcode: ['sub100'] }).includes('problemsubstanz'));
		assert.equal(exported({ ...self, thema: 'thema11', subcode: ['sub100'], mainsub1: 'main100' }).mainsub1, '0');
		assert.equal(exported({ ...self, subcode: ['sub100'], mainsub1: 'main_mehrere' }).mainsub1, '99');
	});

	it('drops answers about a substance that is no longer chosen', () => {
		const answers = cleanAnswers(definition, { ...self, subcode: ['sub100'], ktbegsu: { ktbegsu_100: 3, ktbegsu_141: 5 }, mainsub1: 'main141', mainsub2: 'mainsub2_4' });
		assert.deepEqual(answers.ktbegsu, { ktbegsu_100: 3 });
		assert.equal(answers.mainsub1, undefined);
		assert.equal(answers.mainsub2, undefined);
	});

	it('requires a number for every chosen substance', () => {
		const missing = missingRequired(definition, { ...self, subcode: ['sub100', 'sub141'], ktbegsu: { ktbegsu_100: 0 }, alteksu: { alteksu_100: 14, alteksu_141: 20 } });
		assert.ok(missing.includes('ktbegsu'));
		assert.ok(!missing.includes('alteksu'));
		assert.ok(!missing.includes('konavsu'));
	});

	it('asks for the amounts of the days with consumption, dated from the first answer', () => {
		const answers = {
			...self,
			alktag: { alktag1: 'alktag_ja', alktag2: 'alktag_nein', alktag3: 'alktag_nein', alktag4: 'alktag_nein', alktag5: 'alktag_nein', alktag6: 'alktag_nein', alktag7: 'alktag_ja' },
			'alktag.day': '2021-08-05',
			alktag1_menge: { alktag1bier_gr: 2 },
			alktag2_menge: { alktag2wein: 1 }
		};
		const week = question('alktag');
		assert.equal(rowLabel(week, week.rows[0], answers, '2021-08-09'), 'Do., 29.07.');
		assert.equal(rowLabel(week, week.rows[6], answers, '2021-08-05'), 'gestern, Mi., 04.08.');
		assert.equal(questionLabel(question('alktag1_menge'), answers), 'Wie viel Alkohol haben Sie am Do., 29.07. getrunken?');
		const missing = missingRequired(definition, answers);
		assert.ok(missing.includes('alktag7_menge'));
		assert.ok(!missing.includes('alktag1_menge'));
		const row = exported(answers);
		assert.deepEqual([row.alktag1, row.alktag2, row.alktag7], ['2', '1', '2']);
		assert.deepEqual([row.alktag1bier_gr, row.alktag1wein, row.alktag2wein], ['2', '0', '0']);
		// Grams of pure alcohol per day: 2 × 0.5 l beer at 4.8 Vol.-%; a day without drinking has the missing code.
		assert.deepEqual([row.alktag1gramm, row.alktag2gramm, row.alktag7gramm], ['38.4', '0', '0']);
		assert.equal(exported({ ...answers, alktag7_menge: { alktag7wein: 2, alktag7hoch: 1 } }).alktag7gramm, '23.7');
		assert.equal(cleanAnswers(definition, { ...self, 'alktag.day': '2021-08-05' })['alktag.day'], undefined);
	});

	it('exports scales, durations and texts with their missing codes', () => {
		const row = exported({ ...self, alkaudit01: 'alkaudit01_0', dauer_angeho: { dauer01: 27 }, problz: ['problz_andere'], 'problz.problz_andere': 'Kaufen' });
		assert.deepEqual([row.alkaudit01, row.alkaudit02, row.sds1, row.pgsi1], ['0', '99', '99', '99']);
		assert.deepEqual([row.dauer_angeho01, row.dauer_angeho02], ['27', '9999']);
		assert.deepEqual([row.problz1, row.problz4, row.problz_txt], ['1', '1', 'Kaufen']);
		assert.equal(exported({ ...self, problz: ['problz4'] }).problz_txt, '');
		assert.equal(formatAnswer(question('dauer_angeho'), { dauer01: 27 }, {}), 'Alkohol: 2 Jahre, 3 Monate');
	});

	it('codes the questions of relatives', () => {
		const row = exported({ ...relative, pwbetr: { pwbetr2: 18 }, pbetr: { pbetr5: 1 }, bezskala: 0, untf: ['untf8'] });
		assert.deepEqual([row.pwbetr1, row.pwbetr2], ['0', '18']);
		assert.deepEqual([row.pbetr1, row.pbetr5], ['0', '2']);
		assert.deepEqual([row.bezskala, row.untf1, row.untf8, row.unta1], ['0', '1', '2', '1']);
		assert.equal(exported(self).bezskala, '999');
		assert.equal(cleanAnswers(definition, { ...relative, pwbetr: { pwbetr1: 1, pwbetr2: 3 } }).pwbetr, undefined);
	});

	it('asks about a pregnancy only with the gender female', () => {
		assert.ok(visibility(definition, relative).questions.has('schwanger'));
		assert.ok(!visibility(definition, self).questions.has('schwanger'));
	});

	it('is filled in from the registration', () => {
		const profile = { topic: { id: 24, name: 'Cannabis' }, counsellingRelation: 'SELF_COUNSELLING', gender: 'FEMALE' };
		assert.deepEqual(prefillAnswers(definition, { profile }), { beratung_fuer: 'fuer_selbst', thema: 'thema03', geschl: 'geschl_w' });
		assert.deepEqual(prefillAnswers(definition, { profile: null }), {});
	});

	it('is summarised', () => {
		const summary = summarize(definition, [{ answers: { ...self, subcode: ['sub100'], ktbegsu: { ktbegsu_100: 4 } } }]);
		assert.equal(summary.find((entry) => entry.id === 'ktbegsu').numberRows.find((row) => row.id === 'ktbegsu_100').mean, 4);
	});
});
