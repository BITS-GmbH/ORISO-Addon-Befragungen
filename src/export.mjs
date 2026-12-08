// CSV export of the submitted responses of one questionnaire, one row per response, for Excel
// (semicolons, UTF-8 with BOM). Not anonymised yet: delphi still decides what the export may contain.

import { formatAnswer, isAnswerable, questionsOf } from './survey.mjs';
import { ROLES } from './audience.mjs';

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
				columns.set(question.id, question.label);
			}
		}
	}
	return [...columns.entries()].map(([id, label]) => ({ id, label }));
};

export const toCsv = ({ questionnaire, revisions, responses }) => {
	const columns = columnsOf(revisions);
	const byRevision = new Map(
		revisions.map(({ revision, definition }) => [revision, new Map(questionsOf(definition).map((q) => [q.id, q]))])
	);
	const header = [
		'Antwort-ID',
		'Fragebogen',
		'Version',
		'Abgeschickt am',
		'Rolle',
		'Träger-ID',
		'Beratungsstellen-IDs',
		'Nutzer-ID',
		'Freigabe-ID',
		'Registrierungsdaten',
		...columns.map((column) => column.label)
	];
	const rows = responses.map((response) => {
		const questions = byRevision.get(response.revision) ?? new Map();
		const meta = response.metadata ?? {};
		return [
			response.id,
			questionnaire.definition?.title ?? questionnaire.id,
			response.revision,
			response.submittedAt ?? '',
			ROLES[response.role] ?? response.role,
			response.tenantId,
			(meta.agencyIds ?? []).join(', '),
			response.userId,
			response.assignmentId ?? '',
			meta.registration?.length ? JSON.stringify(meta.registration) : '',
			...columns.map((column) => {
				const question = questions.get(column.id);
				if (!question) {
					return '';
				}
				const text = formatAnswer(question, response.answers?.[column.id]);
				return question.type === 'text' || question.type === 'textarea' ? safeText(text) : text;
			})
		];
	});
	return `﻿${[header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n')}\r\n`;
};
