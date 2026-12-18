// CSV export of the responses of one questionnaire, submitted and begun (drafts), one row per
// response, UTF-8 with BOM for Excel. Two forms: readable (question texts and answer texts) and
// coded (variable names and answer codes, for statistics). Everything from the registration and
// the user id (to link a client's questionnaires), but no user name or e-mail address (the add-on
// keeps neither).

import { QUESTION_TYPES, formatAnswer, isAnswerable, otherKey, questionLabel, questionsOf, slotName, visibility } from './survey.mjs';
import { ROLES } from './audience.mjs';
import { PROFILE_COLUMNS } from './profile.mjs';

const FORMULA = /^[=+\-@\t\r]/;

const cell = (value) => {
	const text = value === null || value === undefined ? '' : String(value);
	return `"${text.replace(/"/g, '""')}"`;
};

/** Free text could start a spreadsheet formula; prefix it so Excel shows it as text. */
const safeText = (text) => (FORMULA.test(text) ? `'${text}` : text);

/**
 * Columns for every question that appears in any revision, in the order of the newest revision
 * and then older ones, so changes over time do not lose answers.
 */
const columnsOf = (revisions) => {
	const columns = new Map();
	for (const { definition } of [...revisions].reverse()) {
		for (const question of questionsOf(definition).filter(isAnswerable)) {
			if (!columns.has(question.id)) {
				columns.set(question.id, { id: question.id, label: questionLabel(question) });
			}
			if (question.total && !columns.has(`${question.id}#total`)) {
				columns.set(`${question.id}#total`, { id: question.id, total: true, label: `${questionLabel(question)}: ${question.total.label || 'Summe'}` });
			}
		}
	}
	return [...columns.values()];
};

/** State of a response in the export: sent, or begun and not sent. */
export const STATUS_LABELS = { submitted: 'abgeschickt', draft: 'begonnen' };

export const toCsv = ({ questionnaire, revisions, responses }) => {
	const columns = columnsOf(revisions);
	const byRevision = new Map(
		revisions.map(({ revision, definition }) => [revision, new Map(questionsOf(definition).map((q) => [q.id, q]))])
	);
	const header = [
		'Antwort-ID',
		'Fragebogen',
		'Version',
		'Messzeitpunkt',
		'Status',
		'Freigegeben / eingeladen am',
		'Begonnen am',
		'Abgeschickt am',
		'Rolle',
		'Träger-ID',
		'Beratungsstellen-IDs',
		'Nutzer-ID',
		'Freigabe-ID',
		...PROFILE_COLUMNS.map((column) => column.label),
		...columns.map((column) => column.label)
	];
	const rows = responses.map((response) => {
		const questions = byRevision.get(response.revision) ?? new Map();
		const meta = response.metadata ?? {};
		return [
			response.id,
			questionnaire.definition?.title ?? questionnaire.id,
			response.revision,
			questionnaire.definition?.export?.timepoint ?? '',
			STATUS_LABELS[response.status] ?? response.status,
			response.releasedAt ?? '',
			response.startedAt ?? '',
			response.submittedAt ?? '',
			ROLES[response.role] ?? response.role,
			response.tenantId,
			(meta.agencyIds ?? []).join(', '),
			response.userId,
			response.assignmentId ?? '',
			...PROFILE_COLUMNS.map((column) => column.value(meta.profile)),
			...columns.map((column) => {
				const question = questions.get(column.id);
				if (!question) {
					return '';
				}
				if (column.total) {
					const given = response.answers?.[column.id];
					return question.total && given ? String(numbersTotal(question, given)).replace('.', ',') : '';
				}
				const text = formatAnswer(question, response.answers?.[column.id], response.answers);
				return question.type === 'text' || question.type === 'textarea' ? safeText(text) : text;
			})
		];
	});
	return `﻿${[header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
};

// ---------------------------------------------------------------------------------------------
// Coded export

const MISSING_KIND = { choice: 'choice', choices: 'multi', matrix: 'choice', ranking: 'choice', number: 'number', numbers: 'number', text: 'text', date: 'text', time: 'text' };

/** The code of an option: its own, or its position counted from 1. */
const optionCode = (question, optionId) => {
	const index = question.options.findIndex((option) => option.id === optionId);
	return index < 0 ? '' : (question.options[index].code ?? String(index + 1));
};

/**
 * The export columns of one question. Each column has a name and `value(answers, shown, missing)`,
 * where `missing` is the code for "not shown or not answered".
 *
 * - single choice and dropdown: one column with the option's code, plus a column for the free text
 *   of each option with a text field;
 * - multiple choice: one column per option with the selected or unselected code; an option with a
 *   text field writes its text when selected;
 * - matrix: one column per row with the code of the chosen column;
 * - ranking: one column per option with its place (1 = first);
 * - several numbers: one column per row (a tick box row as a multiple choice: 2, 1, missing 0);
 * - numbered variables (`slots`): `subcode01` … with the codes of the chosen options in order, or,
 *   with `of`, this question's answers for the options chosen there, in the same order;
 * - everything else: one column with the value.
 *
 * A multiple choice that may stay empty (`emptyIsAnswer`) counts as answered once it was shown.
 */
/** Sum of value × weight over the rows of several numbers, rounded to one decimal (`total`). */
export const numbersTotal = (question, given) =>
	Math.round(question.rows.reduce((sum, row) => sum + (row.weight && Number.isFinite(given?.[row.id]) ? given[row.id] * row.weight : 0), 0) * 10) / 10;

const linkedTo = (entry, optionId) => entry.showIf?.anyOf?.includes(optionId);

const slotColumns = (question, kind) =>
	Array.from({ length: question.slots.count }, (_, index) => ({
		name: slotName(question.slots.variable, index + 1),
		value: (answers, shown, missing) => {
			const own = answers?.[question.id];
			if (!question.slots.of) {
				const chosen = shown.has(question.id) ? own?.[index] : undefined;
				return chosen === undefined ? missing : optionCode(question, chosen);
			}
			const source = answers?.[question.slots.of]?.[index];
			if (source === undefined || !shown.has(question.id)) {
				return missing;
			}
			if (kind === 'numbers') {
				const value = own?.[question.rows.find((row) => linkedTo(row, source))?.id];
				return value === undefined ? missing : String(value);
			}
			const option = question.options.find((candidate) => linkedTo(candidate, source));
			if (!option || (own === undefined && !question.emptyIsAnswer)) {
				return missing;
			}
			return own?.includes(option.id) ? question.selectedCode : question.unselectedCode;
		}
	}));

const questionColumns = (question) => {
	const name = question.variable ?? question.id;
	const answerOf = (answers, shown) => (shown.has(question.id) ? answers?.[question.id] : undefined);
	const kind = QUESTION_TYPES[question.type].answer;
	if (question.slots) {
		return slotColumns(question, kind);
	}
	if (kind === 'numbers') {
		const rows = question.rows.map((row, index) => ({
			name: row.variable ?? `${name}_${index + 1}`,
			value: (answers, shown, missing) => {
				const given = answerOf(answers, shown);
				if (row.check) {
					return given === undefined ? '0' : given[row.id] ? '2' : '1';
				}
				return given?.[row.id] === undefined ? missing : String(given[row.id]);
			}
		}));
		if (!question.total) {
			return rows;
		}
		return [
			...rows,
			{
				name: question.total.variable,
				value: (answers, shown, missing) => {
					const given = answerOf(answers, shown);
					return given === undefined ? missing : String(numbersTotal(question, given));
				}
			}
		];
	}
	if (kind === 'choice') {
		return [
			{ name, value: (answers, shown, missing) => { const value = answerOf(answers, shown); return value === undefined ? missing : optionCode(question, value); } },
			...question.options
				.map((option, index) => ({ option, index }))
				.filter(({ option }) => option.other)
				.map(({ option, index }) => ({
					name: option.variable ?? `${name}_${index + 1}_txt`,
					text: true,
					value: (answers, shown) => (answerOf(answers, shown) === option.id ? (answers[otherKey(question.id, option.id)] ?? '') : '')
				}))
		];
	}
	if (kind === 'choices') {
		return question.options.map((option, index) => ({
			name: option.variable ?? `${name}_${index + 1}`,
			text: option.other,
			value: (answers, shown, missing) => {
				const value = answerOf(answers, shown) ?? (question.emptyIsAnswer && shown.has(question.id) ? [] : undefined);
				if (value === undefined) {
					return option.other ? (question.emptyText ?? missing) : missing;
				}
				if (!value.includes(option.id)) {
					return option.other ? (question.emptyText ?? question.unselectedCode) : question.unselectedCode;
				}
				return option.other ? answers[otherKey(question.id, option.id)] || question.selectedCode : question.selectedCode;
			}
		}));
	}
	if (kind === 'ranking') {
		return question.options.map((option, index) => ({
			name: option.variable ?? `${name}_${index + 1}`,
			value: (answers, shown, missing) => {
				const place = answerOf(answers, shown)?.indexOf(option.id);
				return place === undefined || place < 0 ? missing : String(place + 1);
			}
		}));
	}
	if (kind === 'matrix') {
		return question.rows.map((row, index) => ({
			name: row.variable ?? `${name}_${index + 1}`,
			value: (answers, shown, missing) => {
				const chosen = answerOf(answers, shown)?.[row.id];
				return chosen === undefined ? missing : optionCode(question, chosen);
			}
		}));
	}
	return [
		{
			name,
			text: kind === 'text',
			value: (answers, shown, missing) => {
				const value = answerOf(answers, shown);
				return value === undefined ? missing : String(value);
			}
		}
	];
};

/**
 * Columns of every question in any revision, newest revision first, merged by column name so a
 * column keeps its answers when a question changes between revisions.
 */
const codedColumns = (revisions) => {
	const names = [];
	const seen = new Set();
	for (const { definition } of [...revisions].reverse()) {
		for (const question of questionsOf(definition).filter(isAnswerable)) {
			for (const column of questionColumns(question)) {
				if (!seen.has(column.name)) {
					seen.add(column.name);
					names.push(column.name);
				}
			}
		}
	}
	return names;
};

export const META_COLUMNS = [
	'response_id',
	'questionnaire',
	'version',
	'timepoint',
	'status',
	'released_at',
	'started_at',
	'submitted_at',
	'role',
	'tenant_id',
	'agency_ids',
	'user_id',
	'assignment_id',
	...PROFILE_COLUMNS.map((column) => column.name)
];

/** The coded export: variable names as header, answer codes, missing codes from the definition. */
export const toCodedCsv = ({ questionnaire, revisions, responses }) => {
	const settings = questionnaire.definition?.export ?? {};
	const delimiter = settings.delimiter === ',' ? ',' : ';';
	const names = codedColumns(revisions);
	const byRevision = new Map(
		revisions.map(({ revision, definition }) => {
			const columns = new Map();
			for (const question of questionsOf(definition).filter(isAnswerable)) {
				const missing = question.missing ?? settings.missing?.[MISSING_KIND[QUESTION_TYPES[question.type].answer]] ?? '';
				for (const column of questionColumns(question)) {
					columns.set(column.name, { ...column, missing });
				}
			}
			return [revision, { definition, columns }];
		})
	);
	const rows = responses.map((response) => {
		const { definition, columns } = byRevision.get(response.revision) ?? { definition: null, columns: new Map() };
		const answers = response.answers ?? {};
		const shown = visibility(definition, answers).questions;
		return [
			response.id,
			questionnaire.id,
			response.revision,
			settings.timepoint ?? '',
			response.status,
			response.releasedAt ?? '',
			response.startedAt ?? '',
			response.submittedAt ?? '',
			response.role,
			response.tenantId,
			(response.metadata?.agencyIds ?? []).join(' '),
			response.userId,
			response.assignmentId ?? '',
			...PROFILE_COLUMNS.map((column) => column.value(response.metadata?.profile)),
			...names.map((name) => {
				const column = columns.get(name);
				if (!column) {
					return '';
				}
				const value = column.value(answers, shown, column.missing);
				return column.text ? safeText(value) : value;
			})
		];
	});
	const line = (row) => row.map(cell).join(delimiter);
	return `\uFEFF${[[...META_COLUMNS, ...names], ...rows].map(line).join('\r\n')}\r\n`;
};

// ---------------------------------------------------------------------------------------------
// Encoding: UTF-8 with BOM by default, Windows-1252 ("ANSI") on request

export const ENCODINGS = { 'utf-8': 'utf-8', 'windows-1252': 'windows-1252' };

/** Windows-1252 bytes 0x80–0x9F; 0xA0–0xFF are the same as in Unicode (Latin-1). */
const CP1252_HIGH = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008DŽ\u008F\u0090‘’“”•–—˜™š›œ\u009DžŸ';
const CP1252 = new Map([...CP1252_HIGH].map((char, index) => [char, 0x80 + index]));

/** The CSV as bytes; characters Windows-1252 cannot hold become "?". */
export const encodeCsv = (csv, encoding = 'utf-8') => {
	if (encoding !== 'windows-1252') {
		return Buffer.from(csv, 'utf-8');
	}
	const text = csv.replace(/^\uFEFF/, '');
	const bytes = [];
	for (const char of text) {
		const point = char.codePointAt(0);
		bytes.push(point < 0x80 || (point >= 0xa0 && point <= 0xff) ? point : (CP1252.get(char) ?? 0x3f));
	}
	return Buffer.from(bytes);
};

/** File name of an export: the one set in the questionnaire, else one with id and date. */
export const exportFileName = (questionnaire, coded, day) =>
	coded && questionnaire.definition?.export?.fileName
		? `${questionnaire.definition.export.fileName}.csv`
		: `befragung-${questionnaire.id}${coded ? '-codes' : ''}-${day}.csv`;
