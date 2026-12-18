// The DigiSucht Nachbefragung (t1) after delphi's specification: counsellor page, branches for
// affected persons and relatives, tools, consent for the counsellor and the coded export.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nachbefragung } from '../src/presets/nachbefragung.mjs';
import { presetDefinition } from '../src/presets/index.mjs';
import { cleanAnswers, closingText, counsellorPart, missingRequired, prefillAnswers, questionLabel, questionsOf, sharedWithCounsellor, visibility } from '../src/survey.mjs';
import { toCodedCsv } from '../src/export.mjs';

const definition = presetDefinition(nachbefragung);
const self = { beratung_abgebrochen: 'beratung_abgebrochen_1', beratung_fuer: 'fuer_selbst', problembereiche: ['problem01'], tools_frei: ['tool_keines'] };
const relative = { ...self, beratung_fuer: 'fuer_angehoerige' };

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
const shownPages = (answers) => visibility(definition, answers, { client: true }).pages.map((index) => definition.pages[index].id);
const shownQuestions = (answers) => visibility(definition, answers).questions;

describe('Nachbefragung', () => {
	it('is a valid preset with the variable names of the specification', () => {
		const names = new Set(
			questionsOf(definition).flatMap((question) => [
				question.variable,
				...(question.rows ?? []).map((row) => row.variable),
				...(question.options ?? []).map((option) => option.variable),
				question.total?.variable
			])
		);
		for (const name of [
			'abbruch_beratung',
			'abbruch_grund_01',
			'abbruch_grund_10',
			'abbruch_grund_txt',
			'wiederaufnahme_beratung',
			'problem_belastung_01',
			'problem_belastung_14',
			'nutzen_beratung',
			'nutzen_austausch_3',
			'nutzen_tool_1',
			'nutzen_tool_9_txt',
			'zufrieden_gesamt_txt',
			'empfehlung_txt',
			'anmerkungen_beratung_txt',
			'30tage_substanz_01',
			'dosis_substanz_10',
			'eingestellt_substanz_05',
			'alktag_1',
			'alktag_7_bier_kl',
			'alktag_3_biermix',
			'alktag_1_gramm',
			'alkaudit_10',
			'canntag_2_jo',
			'sds_5',
			'gluecksspiel_nutzung',
			'30tage_gluecksspiel',
			'30tage_gluecksspiel_15',
			'pgsi_9',
			'mediennutzung_hauptproblem',
			'cius_5',
			'gd_6',
			'suchthilfe_7',
			'suchthilfe_txt',
			'erwerb',
			'programm_effekt_angeho',
			'bezskala',
			'30tage_angeho_suchtprobleme',
			'suchthilfe_angeho',
			'suchthilfe_angeho_1',
			'suchthilfe_angeho_txt',
			'einwilligung_nachbefragung',
			'einwilligung_datenweitergabe'
		]) {
			assert.ok(names.has(name), name);
		}
		assert.equal(definition.export.fileName, 'digisucht_nachbefragung_t1');
	});

	it('asks about breaking off only when the counsellor said so', () => {
		assert.ok(!shownPages(self).includes('abbruch'));
		const broken = { ...self, beratung_abgebrochen: 'beratung_abgebrochen_2' };
		assert.ok(shownPages(broken).includes('abbruch'));
		assert.ok(!shownQuestions({ ...broken, abbruch_beratung: 'abbruch_beratung_1' }).has('abbruch_grund'));
		assert.ok(shownQuestions({ ...broken, abbruch_beratung: 'abbruch_beratung_2' }).has('abbruch_grund'));
		assert.ok(shownPages(relative).every((id) => id !== 'abbruch'));
	});

	it('asks affected persons and relatives different questions', () => {
		assert.deepEqual(shownPages({ ...self, problembereiche: ['problem14'] }), ['bewertung', 'allgemein', 'hilfen', 'erwerb_seite', 'abschluss']);
		assert.deepEqual(shownPages(relative), ['bewertung', 'allgemein', 'effekte_angeho', 'hilfen', 'erwerb_seite', 'abschluss']);
		const burden = questionsOf(definition).find((question) => question.id === 'problem_belastung');
		assert.match(questionLabel(burden, self), /^Zu Beginn der Beratung haben Sie angegeben, in welchen Bereichen Probleme vorliegen/);
		assert.match(questionLabel(burden, relative), /Ihre Angehörige \/ Ihr Angehöriger Probleme hat/);
		assert.match(questionLabel(burden, { ...relative, beratung_fuer: 'fuer_eltern' }), /Ihre Angehörige/);
		// The export keeps the wording for affected persons.
		assert.match(questionLabel(burden), /in welchen Bereichen Probleme vorliegen/);
	});

	it('closes with the thanks for the second Nachbefragung only after agreeing to it', () => {
		assert.match(closingText(definition, { ...self, einwilligung_nachbefragung: 'einwilligung_nachbefragung_2' }), /in 6 Monaten bei Ihnen melden/);
		assert.equal(closingText(definition, { ...self, einwilligung_nachbefragung: 'einwilligung_nachbefragung_1' }), 'Vielen Dank für Ihre Teilnahme an der Nachbefragung. Wir wünschen Ihnen alles Gute!');
	});

	it('preselects the problem areas of the registration and the Einstiegsbefragung', () => {
		const part = counsellorPart(definition);
		const einstieg = { beratung_fuer: 'fuer_selbst', thema: 'thema01', subcode: ['sub121', 'sub112'], problz: ['problz2', 'problz_andere'] };
		const answers = prefillAnswers(part, { profile: { topic: { name: 'Glücksspiele' } }, earlier: { 'digisucht-einstiegsbefragung': einstieg } });
		assert.deepEqual([...answers.problembereiche].sort(), ['problem01', 'problem02', 'problem03', 'problem11', 'problem12', 'problem14']);
		assert.deepEqual(prefillAnswers(part, { profile: { topic: { name: 'Glücksspiele' } } }).problembereiche, ['problem11']);
	});

	it('shows the consumption questions by the problem areas and the last 30 days', () => {
		const sections = ['konsum', 'alkohol_woche', 'audit', 'cannabis', 'gluecksspiel', 'medien'];
		const shown = (answers) => shownPages(answers).filter((id) => sections.includes(id));
		assert.deepEqual(shown({ ...self, problembereiche: ['problem01'] }), ['konsum', 'audit']);
		assert.deepEqual(shown({ ...self, problembereiche: ['problem01'], substanz30_01: 4 }), ['konsum', 'alkohol_woche', 'audit']);
		assert.deepEqual(shown({ ...self, problembereiche: ['problem03', 'problem11', 'problem12'], substanz30_03: 2 }), ['konsum', 'cannabis', 'gluecksspiel', 'medien']);
		// "When did you stop" only for a substance with 0 days.
		const stopped = shownQuestions({ ...self, problembereiche: ['problem01', 'problem03'], substanz30_01: 0, substanz30_03: 5 });
		assert.ok(stopped.has('eingestellt_substanz_01'));
		assert.ok(!stopped.has('eingestellt_substanz_03'));
		assert.deepEqual(shown({ ...relative, problembereiche: ['problem01'] }), []);
	});

	it('rates only the tools that were released and skips the block without', () => {
		assert.ok(!shownPages(self).includes('tools'));
		const answers = { ...self, tools_frei: ['tool_2', 'tool_4'] };
		assert.ok(shownPages(answers).includes('tools'));
		const shown = shownQuestions(answers);
		assert.ok(shown.has('nutzen_tool_2') && shown.has('nutzen_tool_4'));
		assert.ok(!shown.has('nutzen_tool_1') && !shown.has('nutzen_tool_5'));
		assert.ok(!shownQuestions({ ...answers, nutzen_tool_2: 'nutzen_tool_2_8' }).has('nutzen_tool_2_txt'));
		assert.ok(shownQuestions({ ...answers, nutzen_tool_2: 'nutzen_tool_2_3' }).has('nutzen_tool_2_txt'));
	});

	it('prefills the released tools and the registration at the release', () => {
		const prefilled = prefillAnswers(counsellorPart(definition), {
			releasedTools: [{ id: 'balance', title: 'Motivationswaage' }, { id: 'risk-situations', title: 'Risikosituationen und Kontrollstrategien' }],
			profile: { counsellingRelation: 'RELATIVE_COUNSELLING', topic: { name: 'Cannabis' } }
		});
		assert.deepEqual(prefilled.tools_frei.sort(), ['tool_3', 'tool_4']);
		assert.equal(prefilled.beratung_fuer, 'fuer_angehoerige');
		assert.deepEqual(prefilled.problembereiche, ['problem03']);
	});

	it('shares the answers with the counsellor only with consent', () => {
		assert.equal(sharedWithCounsellor(definition, { ...self, einwilligung_datenweitergabe: 'einwilligung_datenweitergabe_2' }), true);
		assert.equal(sharedWithCounsellor(definition, { ...self, einwilligung_datenweitergabe: 'einwilligung_datenweitergabe_1' }), false);
		assert.equal(sharedWithCounsellor(definition, self), false);
	});

	it('requires the counsellor to name the tools, "none" included', () => {
		const missing = missingRequired(counsellorPart(definition), { ...self, tools_frei: undefined });
		assert.ok(missing.includes('tools_frei'));
		assert.equal(cleanAnswers(definition, { ...self, tools_frei: ['tool_keines', 'tool_1'] }).tools_frei, undefined);
	});

	it('exports codes, grams and missing codes', () => {
		const row = exported({
			...self,
			substanz30_01: 3,
			alktag: { alktag_1: 'alktag_ja', alktag_2: 'alktag_nein', alktag_3: 'alktag_nein', alktag_4: 'alktag_nein', alktag_5: 'alktag_nein', alktag_6: 'alktag_nein', alktag_7: 'alktag_nein' },
			'alktag.day': '2026-12-17',
			alktag_1_menge: { alktag_1_bier_gr: 2 },
			nutzen_beratung: 'nutzen_beratung_3',
			problem_belastung: { problem_belastung_01: 'problem_belastung_c4' },
			nutzen_austausch: { nutzen_austausch_1: 'nutzen_austausch_c8' },
			einwilligung_datenweitergabe: 'einwilligung_datenweitergabe_2',
			bezskala: 50
		});
		assert.equal(row['30tage_substanz_01'], '3');
		assert.equal(row['30tage_substanz_03'], '99');
		assert.deepEqual([row.alktag_1, row.alktag_2, row.alktag_1_bier_gr, row.alktag_1_gramm, row.alktag_2_gramm], ['2', '1', '2', '38.4', '99']);
		assert.deepEqual([row.nutzen_beratung, row.problem_belastung_01, row.problem_belastung_03, row.nutzen_austausch_1], ['3', '4', '9', '8']);
		assert.deepEqual([row.abbruch_beratung, row.alkaudit_01, row.einwilligung_datenweitergabe], ['9', '9', '2']);
		// Not shown to an affected person: the relatives' slider, its missing code 999.
		assert.equal(row.bezskala, '999');
		assert.deepEqual([row.suchthilfe_1, row.suchthilfe_txt, row.tool_frei_0, row.tool_frei_1], ['9', '', '2', '1']);
	});
});
