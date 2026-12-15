// The questionnaire model, shared by the server and the UI (served as /ui/survey.mjs): checking a
// definition an admin built, which questions are shown for the answers so far, cleaning answers,
// required answers and the summary of many responses. No Node APIs here.

export const QUESTION_TYPES = {
	text: { label: 'Kurze Antwort', answer: 'text' },
	textarea: { label: 'Längerer Text', answer: 'text' },
	single: { label: 'Einfachauswahl (Radiobuttons)', answer: 'choice', choice: true, options: true },
	dropdown: { label: 'Auswahlliste (Dropdown)', answer: 'choice', choice: true, options: true },
	multi: { label: 'Mehrfachauswahl (Checkboxen)', answer: 'choices', choice: true, options: true },
	matrix: { label: 'Matrix (mehrere Aussagen, eine Skala)', answer: 'matrix', options: true },
	number: { label: 'Zahl', answer: 'number' },
	slider: { label: 'Schieberegler', answer: 'number' },
	date: { label: 'Datum', answer: 'date' },
	info: { label: 'Hinweistext (ohne Antwort)', answer: null }
};

export const LIMITS = {
	title: 200,
	description: 1000,
	intro: 3000,
	pages: 50,
	questions: 300,
	options: 300,
	columns: 12,
	rows: 60,
	conditions: 5,
	label: 1000,
	help: 2000,
	option: 300,
	text: 300,
	textarea: 10000,
	code: 20,
	fileName: 100
};

/** Comparisons a condition on a number can make. */
export const OPERATORS = { eq: '=', ne: '≠', lt: '<', le: '≤', gt: '>', ge: '≥' };

/** Missing-value codes of the export, per kind of answer. */
export const MISSING_KINDS = { choice: 'Einfachauswahl und Matrix', multi: 'Mehrfachauswahl', number: 'Zahl und Schieberegler', text: 'Text und Datum' };

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const VARIABLE = /^[A-Za-z0-9_]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Codes are written as text, so numbers from older drafts or imports count too. */
const code = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : str(value, LIMITS.code));

const optionalNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** Key of the free text that belongs to an option with a text field ("Sonstiges: …"). */
export const otherKey = (questionId, optionId) => `${questionId}.${optionId}`;

/** All questions of a definition in order, each with the index of its page. */
export const questionsOf = (definition) =>
	(definition?.pages ?? []).flatMap((page, pageIndex) => page.questions.map((question) => ({ ...question, pageIndex })));

export const isAnswerable = (question) => QUESTION_TYPES[question.type]?.answer != null;

/**
 * A page the counsellor fills in when releasing the questionnaire, e.g. "the client ended the
 * counselling early". The client never sees it; later questions can depend on its answers.
 */
export const isCounsellorPage = (page) => page?.byCounsellor === true;

/** Where a question of the counsellor can be filled in from before the release. */
export const PREFILLS = { 'released-tools': 'Freigegebene Beratungstools' };

const normal = (text) => String(text ?? '').trim().toLocaleLowerCase('de');

/**
 * Answers to prefill for the counsellor's questions that name a source: for `released-tools` the
 * options of a multiple choice whose text (or code) is the title (or id) of a tool released to the
 * client. The counsellor can still change them.
 */
export const prefillAnswers = (definition, { releasedTools } = {}) => {
	const answers = {};
	for (const page of (definition?.pages ?? []).filter(isCounsellorPage)) {
		for (const question of page.questions) {
			if (question.prefill === 'released-tools' && question.type === 'multi' && Array.isArray(releasedTools)) {
				const names = new Set(releasedTools.flatMap((tool) => [normal(tool.title), normal(tool.id)]));
				const chosen = question.options.filter((option) => !option.exclusive && (names.has(normal(option.label)) || (option.code && names.has(normal(option.code)))));
				if (chosen.length > 0) {
					answers[question.id] = chosen.map((option) => option.id);
				}
			}
		}
	}
	return answers;
};

/** The counsellor's part of a definition: only the pages filled in at the release. */
export const counsellorPart = (definition) => ({ ...definition, pages: (definition?.pages ?? []).filter(isCounsellorPage) });

export const hasCounsellorPart = (definition) => (definition?.pages ?? []).some(isCounsellorPage);

const counsellorQuestionIds = (definition) =>
	new Set((definition?.pages ?? []).filter(isCounsellorPage).flatMap((page) => page.questions.map((question) => question.id)));

/** Only the answers to the counsellor's questions (including their free texts). */
const onlyCounsellorAnswers = (definition, answers) => {
	const ids = counsellorQuestionIds(definition);
	return Object.fromEntries(Object.entries(answers ?? {}).filter(([key]) => ids.has(key.split('.')[0])));
};

/** The counsellor's answers of a release, checked against their part of the definition. */
export const cleanReleaseAnswers = (definition, input) => {
	const part = counsellorPart(definition);
	return cleanAnswers(part, onlyCounsellorAnswers(definition, input));
};

/**
 * A client's answers together with the counsellor's answers of the release: the client cannot
 * give or change answers to the counsellor's questions.
 */
export const withReleaseAnswers = (definition, input, releaseAnswers) => {
	const ids = counsellorQuestionIds(definition);
	const own = Object.fromEntries(Object.entries(input && typeof input === 'object' ? input : {}).filter(([key]) => !ids.has(key.split('.')[0])));
	return cleanAnswers(definition, { ...own, ...onlyCounsellorAnswers(definition, releaseAnswers) });
};

/** Whether a question can carry a condition of a later question or page. */
export const canBeCondition = (question) => ['choice', 'choices', 'number', 'matrix'].includes(QUESTION_TYPES[question.type]?.answer);

/** The conditions of a `showIf` as a list: one condition, or all of `{ all: [...] }`. */
export const conditionsOf = (showIf) => (!showIf ? [] : Array.isArray(showIf.all) ? showIf.all : [showIf]);

/**
 * Checks and normalises a definition. Returns `{ definition, problems }`; with problems the
 * definition must not be stored. `newId` makes ids for pages, questions and options without one.
 */
export const cleanDefinition = (input, newId) => {
	const problems = [];
	const seen = new Set();
	const variables = new Set();
	const id = (value, what) => {
		const candidate = typeof value === 'string' && ID.test(value) ? value : newId();
		if (seen.has(candidate)) {
			problems.push(`${what}: doppelte ID ${candidate}`);
		}
		seen.add(candidate);
		return candidate;
	};
	const variable = (value, what) => {
		const name = str(value, 64);
		if (!name) {
			return undefined;
		}
		if (!VARIABLE.test(name)) {
			problems.push(`${what}: Der Variablenname „${name}“ darf nur Buchstaben, Ziffern und _ enthalten.`);
			return undefined;
		}
		if (variables.has(name.toLowerCase())) {
			problems.push(`${what}: Der Variablenname ${name} kommt doppelt vor.`);
		}
		variables.add(name.toLowerCase());
		return name;
	};
	const known = new Map();
	const pagesIn = Array.isArray(input?.pages) ? input.pages : [];
	if (pagesIn.length === 0) {
		problems.push('Der Fragebogen braucht mindestens eine Seite.');
	}
	if (pagesIn.length > LIMITS.pages) {
		problems.push(`Höchstens ${LIMITS.pages} Seiten.`);
	}
	let count = 0;
	const condition = (raw, where) => {
		if (!raw || typeof raw !== 'object' || !raw.question) {
			return null;
		}
		const target = known.get(raw.question);
		if (!target) {
			problems.push(`${where}: Die Bedingung muss sich auf eine vorherige Frage beziehen.`);
			return null;
		}
		if (!canBeCondition(target)) {
			problems.push(`${where}: Bedingungen gehen nur auf Auswahl-, Matrix-, Zahlen- und Schiebereglerfragen.`);
			return null;
		}
		if (QUESTION_TYPES[target.type].answer === 'number') {
			const value = optionalNumber(raw.value);
			if (!Object.hasOwn(OPERATORS, raw.op) || !Number.isFinite(value)) {
				problems.push(`${where}: Die Bedingung braucht einen Vergleich und eine Zahl.`);
				return null;
			}
			return { question: target.id, op: raw.op, value };
		}
		let row;
		if (target.type === 'matrix') {
			row = target.rows.find((candidate) => candidate.id === raw.row)?.id;
			if (!row) {
				problems.push(`${where}: Die Bedingung braucht eine Zeile der Matrix.`);
				return null;
			}
		}
		const anyOf = (Array.isArray(raw.anyOf) ? raw.anyOf : []).filter((option) =>
			target.options.some((candidate) => candidate.id === option)
		);
		if (anyOf.length === 0) {
			problems.push(`${where}: Die Bedingung braucht mindestens eine Antwortoption.`);
			return null;
		}
		return { question: target.id, ...(row ? { row } : {}), anyOf: [...new Set(anyOf)] };
	};
	const showIf = (raw, where) => {
		const list = conditionsOf(raw && typeof raw === 'object' ? raw : null);
		if (list.length > LIMITS.conditions) {
			problems.push(`${where}: Höchstens ${LIMITS.conditions} Bedingungen.`);
		}
		const kept = list
			.slice(0, LIMITS.conditions)
			.map((entry, index) => condition(entry, list.length > 1 ? `${where}, Bedingung ${index + 1}` : where))
			.filter(Boolean);
		return kept.length === 0 ? null : kept.length === 1 ? kept[0] : { all: kept };
	};

	const pages = pagesIn.slice(0, LIMITS.pages).map((pageIn, pageIndex) => {
		const pageName = `Seite ${pageIndex + 1}`;
		const page = {
			id: id(pageIn?.id, pageName),
			title: str(pageIn?.title, LIMITS.label),
			showIf: showIf(pageIn?.showIf, pageName),
			questions: []
		};
		const questionsIn = Array.isArray(pageIn?.questions) ? pageIn.questions : [];
		for (const [questionIndex, questionIn] of questionsIn.entries()) {
			const name = `${pageName}, Frage ${questionIndex + 1}`;
			count += 1;
			if (count > LIMITS.questions) {
				problems.push(`Höchstens ${LIMITS.questions} Fragen.`);
				break;
			}
			const type = Object.hasOwn(QUESTION_TYPES, questionIn?.type) ? questionIn.type : null;
			if (!type) {
				problems.push(`${name}: unbekannter Fragetyp.`);
				continue;
			}
			const kind = QUESTION_TYPES[type];
			const question = {
				id: id(questionIn.id, name),
				type,
				label: str(questionIn.label, LIMITS.label),
				help: str(questionIn.help, LIMITS.help),
				required: isAnswerable({ type }) && questionIn.required === true
			};
			if (!question.label) {
				problems.push(`${name}: Der Fragetext fehlt.`);
			}
			if (kind.answer) {
				const questionVariable = variable(questionIn.variable, name);
				if (questionVariable) {
					question.variable = questionVariable;
				}
				const missing = code(questionIn.missing);
				if (missing) {
					question.missing = missing;
				}
			}
			if (kind.options) {
				const max = type === 'matrix' ? LIMITS.columns : LIMITS.options;
				const optionsIn = Array.isArray(questionIn.options) ? questionIn.options : [];
				if (optionsIn.length > max) {
					problems.push(`${name}: Höchstens ${max} ${type === 'matrix' ? 'Spalten' : 'Antwortoptionen'}.`);
				}
				question.options = optionsIn.slice(0, max).map((optionIn, optionIndex) => {
					const where = `${name}, Option ${optionIndex + 1}`;
					const option = { id: id(optionIn?.id, where), label: str(optionIn?.label, LIMITS.option) };
					const optionCode = code(optionIn?.code);
					if (optionCode) {
						option.code = optionCode;
					}
					if (kind.choice && optionIn?.other === true) {
						option.other = true;
					}
					if (type === 'multi' && optionIn?.exclusive === true) {
						option.exclusive = true;
					}
					// A column per option (multi) or the column of the free text (other); see the export.
					if (type === 'multi' || option.other) {
						const optionVariable = variable(optionIn?.variable, where);
						if (optionVariable) {
							option.variable = optionVariable;
						}
					}
					return option;
				});
				if (question.options.length < 2) {
					problems.push(`${name}: Eine ${type === 'matrix' ? 'Matrix braucht mindestens zwei Spalten' : 'Auswahlfrage braucht mindestens zwei Antwortoptionen'}.`);
				}
				if (question.options.some((option) => !option.label)) {
					problems.push(`${name}: Eine ${type === 'matrix' ? 'Spalte' : 'Antwortoption'} hat keinen Text.`);
				}
				const codes = question.options.map((option) => option.code).filter(Boolean);
				if (new Set(codes).size !== codes.length) {
					problems.push(`${name}: Ein Code kommt doppelt vor.`);
				}
			}
			if (type === 'multi') {
				question.selectedCode = code(questionIn.selectedCode) || '1';
				question.unselectedCode = code(questionIn.unselectedCode) || '0';
			}
			if (type === 'matrix') {
				const rowsIn = Array.isArray(questionIn.rows) ? questionIn.rows : [];
				if (rowsIn.length > LIMITS.rows) {
					problems.push(`${name}: Höchstens ${LIMITS.rows} Zeilen.`);
				}
				question.rows = rowsIn.slice(0, LIMITS.rows).map((rowIn, rowIndex) => {
					const where = `${name}, Zeile ${rowIndex + 1}`;
					const row = { id: id(rowIn?.id, where), label: str(rowIn?.label, LIMITS.label) };
					const rowVariable = variable(rowIn?.variable, where);
					if (rowVariable) {
						row.variable = rowVariable;
					}
					return row;
				});
				if (question.rows.length === 0) {
					problems.push(`${name}: Eine Matrix braucht mindestens eine Zeile.`);
				}
				if (question.rows.some((row) => !row.label)) {
					problems.push(`${name}: Eine Zeile hat keinen Text.`);
				}
			}
			if (type === 'number' || type === 'slider') {
				const min = optionalNumber(questionIn.min);
				const max = optionalNumber(questionIn.max);
				question.min = Number.isFinite(min) ? min : type === 'slider' ? 0 : null;
				question.max = Number.isFinite(max) ? max : type === 'slider' ? 100 : null;
				// A slider needs room to move; a number may be fixed to one value.
				const tooSmall = type === 'slider' ? question.min >= question.max : question.min > question.max;
				if (question.min !== null && question.max !== null && tooSmall) {
					problems.push(`${name}: Der kleinste Wert ist größer als der größte.`);
				}
			}
			if (type === 'slider') {
				question.minLabel = str(questionIn.minLabel, LIMITS.option);
				question.maxLabel = str(questionIn.maxLabel, LIMITS.option);
			}
			if (type === 'multi' && pageIn?.byCounsellor === true && Object.hasOwn(PREFILLS, questionIn.prefill)) {
				question.prefill = questionIn.prefill;
			}
			const questionShowIf = showIf(questionIn.showIf, name);
			if (questionShowIf) {
				question.showIf = questionShowIf;
			}
			page.questions.push(question);
			known.set(question.id, question);
		}
		if (!page.showIf) {
			delete page.showIf;
		}
		if (pageIn?.byCounsellor === true) {
			page.byCounsellor = true;
		}
		return page;
	});
	if (count === 0 && pagesIn.length > 0) {
		problems.push('Der Fragebogen braucht mindestens eine Frage.');
	}
	// The counsellor answers first: their pages lead, so they never depend on the client's answers.
	const firstClientPage = pages.findIndex((page) => !isCounsellorPage(page));
	if (pages.some((page, index) => isCounsellorPage(page) && firstClientPage !== -1 && index > firstClientPage)) {
		problems.push('Seiten, die die Beratung bei der Freigabe ausfüllt, müssen am Anfang stehen.');
	}
	if (pages.length > 0 && !pages.some((page) => !isCounsellorPage(page) && page.questions.length > 0)) {
		problems.push('Der Fragebogen braucht mindestens eine Seite für die ratsuchende Person.');
	}
	const exportIn = input?.export && typeof input.export === 'object' ? input.export : {};
	const fileName = str(exportIn.fileName, LIMITS.fileName).replace(/\.csv$/i, '');
	if (fileName && !/^[A-Za-z0-9_.-]+$/.test(fileName)) {
		problems.push('Der Dateiname des Exports darf nur Buchstaben, Ziffern, _ . und - enthalten.');
	}
	const missingIn = exportIn.missing && typeof exportIn.missing === 'object' ? exportIn.missing : {};
	return {
		definition: {
			title: str(input?.title, LIMITS.title),
			description: str(input?.description, LIMITS.description),
			intro: str(input?.intro, LIMITS.intro),
			outro: str(input?.outro, LIMITS.intro),
			pages,
			export: {
				fileName: /^[A-Za-z0-9_.-]*$/.test(fileName) ? fileName : '',
				delimiter: exportIn.delimiter === ',' ? ',' : ';',
				missing: Object.fromEntries(Object.keys(MISSING_KINDS).map((kind) => [kind, code(missingIn[kind])]))
			}
		},
		problems: [...(str(input?.title, LIMITS.title) ? [] : ['Der Titel fehlt.']), ...problems]
	};
};

const holds = (condition, answers, shown) => {
	if (!shown.has(condition.question)) {
		return false;
	}
	let answer = answers?.[condition.question];
	if (condition.op) {
		const number = typeof answer === 'number' ? answer : answer === undefined || answer === '' ? NaN : Number(answer);
		if (!Number.isFinite(number)) {
			return false;
		}
		const { value } = condition;
		return { eq: number === value, ne: number !== value, lt: number < value, le: number <= value, gt: number > value, ge: number >= value }[condition.op] ?? false;
	}
	if (condition.row) {
		answer = answer && typeof answer === 'object' ? answer[condition.row] : undefined;
	}
	const given = Array.isArray(answer) ? answer : answer == null ? [] : [answer];
	return given.some((value) => condition.anyOf.includes(value));
};

const matches = (showIf, answers, shown) => conditionsOf(showIf).every((condition) => holds(condition, answers, shown));

/**
 * Which pages and questions are shown for these answers: a condition only holds when the question
 * it refers to is itself shown. Returns `{ pages: [pageIndex], questions: Set<questionId> }`;
 * with `client` the pages leave out those the counsellor filled in.
 */
export const visibility = (definition, answers, { client = false } = {}) => {
	const shown = new Set();
	const pages = [];
	for (const [pageIndex, page] of (definition?.pages ?? []).entries()) {
		if (!matches(page.showIf, answers, shown)) {
			continue;
		}
		let any = false;
		for (const question of page.questions) {
			if (matches(question.showIf, answers, shown)) {
				shown.add(question.id);
				any = true;
			}
		}
		// For the client the counsellor's pages count for the conditions but are not shown.
		if (any && !(client && isCounsellorPage(page))) {
			pages.push(pageIndex);
		}
	}
	return { pages, questions: shown };
};

const cleanValue = (question, value) => {
	switch (QUESTION_TYPES[question.type].answer) {
		case 'text': {
			const text = typeof value === 'string' ? value.slice(0, question.type === 'text' ? LIMITS.text : LIMITS.textarea) : '';
			return text.trim() ? text : undefined;
		}
		case 'choice':
			return question.options.some((option) => option.id === value) ? value : undefined;
		case 'choices': {
			const list = Array.isArray(value) ? value : [];
			const valid = question.options.filter((option) => list.includes(option.id));
			// An exclusive option ("none of these") cannot be combined with another one.
			if (valid.length > 1 && valid.some((option) => option.exclusive)) {
				return undefined;
			}
			return valid.length > 0 ? valid.map((option) => option.id) : undefined;
		}
		case 'matrix': {
			const given = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
			const valid = Object.fromEntries(
				question.rows
					.filter((row) => question.options.some((option) => option.id === given[row.id]))
					.map((row) => [row.id, given[row.id]])
			);
			return Object.keys(valid).length > 0 ? valid : undefined;
		}
		case 'number': {
			if (value === '' || value === null || value === undefined) {
				return undefined;
			}
			const number = Number(value);
			if (!Number.isFinite(number)) {
				return undefined;
			}
			if ((question.min !== null && number < question.min) || (question.max !== null && number > question.max)) {
				return undefined;
			}
			return number;
		}
		case 'date':
			return typeof value === 'string' && DATE.test(value) && !Number.isNaN(Date.parse(value)) ? value : undefined;
		default:
			return undefined;
	}
};

/** Options of a question whose free text is kept: those with a text field that are chosen. */
const chosenOthers = (question, value) => {
	if (!QUESTION_TYPES[question.type]?.choice) {
		return [];
	}
	const chosen = Array.isArray(value) ? value : value == null ? [] : [value];
	return question.options.filter((option) => option.other && chosen.includes(option.id));
};

/** Keeps only valid answers to questions that are shown for these answers. */
export const cleanAnswers = (definition, input) => {
	const raw = input && typeof input === 'object' ? input : {};
	const valid = {};
	for (const question of questionsOf(definition)) {
		if (isAnswerable(question) && Object.hasOwn(raw, question.id)) {
			const value = cleanValue(question, raw[question.id]);
			if (value !== undefined) {
				valid[question.id] = value;
				for (const option of chosenOthers(question, value)) {
					const key = otherKey(question.id, option.id);
					const text = typeof raw[key] === 'string' ? raw[key].slice(0, LIMITS.text) : '';
					if (text.trim()) {
						valid[key] = text;
					}
				}
			}
		}
	}
	// Answers can hide questions answered before; repeat until nothing hidden is left.
	let answers = valid;
	for (let round = 0; round < 10; round += 1) {
		const { questions } = visibility(definition, answers);
		const kept = Object.fromEntries(Object.entries(answers).filter(([key]) => questions.has(key.split('.')[0])));
		if (Object.keys(kept).length === Object.keys(answers).length) {
			return kept;
		}
		answers = kept;
	}
	return answers;
};

/** Whether a shown question still lacks its answer; a required matrix needs every row. */
const isMissing = (question, value) =>
	value === undefined || (question.type === 'matrix' && question.rows.some((row) => value[row.id] === undefined));

/** Required questions that are shown and still have no answer, in order. */
export const missingRequired = (definition, answers) => {
	const { questions } = visibility(definition, answers);
	return questionsOf(definition)
		.filter((question) => question.required && questions.has(question.id) && isMissing(question, answers?.[question.id]))
		.map((question) => question.id);
};

const optionLabel = (question, id, answers) => {
	const option = question.options.find((candidate) => candidate.id === id);
	if (!option) {
		return id;
	}
	const text = option.other ? answers?.[otherKey(question.id, option.id)] : undefined;
	return text ? `${option.label}: ${text}` : option.label;
};

/**
 * Readable form of one answer, e.g. option labels instead of ids. `answers` (all answers of the
 * response) adds the free text of a "Sonstiges" option.
 */
export const formatAnswer = (question, value, answers) => {
	if (value === undefined || value === null) {
		return '';
	}
	if (QUESTION_TYPES[question.type]?.choice) {
		const ids = Array.isArray(value) ? value : [value];
		return ids.map((id) => optionLabel(question, id, answers)).join('; ');
	}
	if (question.type === 'matrix') {
		return question.rows
			.filter((row) => value[row.id] !== undefined)
			.map((row) => `${row.label}: ${optionLabel(question, value[row.id])}`)
			.join('; ');
	}
	if (question.type === 'date' && DATE.test(value)) {
		const [year, month, day] = value.split('-');
		return `${day}.${month}.${year}`;
	}
	return String(value);
};

const countOptions = (options, values) => {
	const counts = Object.fromEntries(options.map((option) => [option.id, 0]));
	for (const value of values) {
		for (const id of Array.isArray(value) ? value : [value]) {
			if (Object.hasOwn(counts, id)) {
				counts[id] += 1;
			}
		}
	}
	return options.map((option) => ({ ...option, count: counts[option.id] }));
};

/**
 * Summary of many responses per question: counts per option (per row of a matrix), number
 * statistics, the free texts. `responses` are `{ answers }`; only questions of `definition` count.
 */
export const summarize = (definition, responses) =>
	questionsOf(definition)
		.filter(isAnswerable)
		.map((question) => {
			const answered = responses.filter((response) => response.answers?.[question.id] !== undefined);
			const values = answered.map((response) => response.answers[question.id]);
			const base = { id: question.id, label: question.label, type: question.type, answered: values.length };
			if (QUESTION_TYPES[question.type].choice) {
				return { ...base, options: countOptions(question.options, values) };
			}
			if (question.type === 'matrix') {
				return {
					...base,
					rows: question.rows.map((row) => ({
						id: row.id,
						label: row.label,
						options: countOptions(question.options, values.map((value) => value[row.id]).filter((value) => value !== undefined))
					}))
				};
			}
			if (QUESTION_TYPES[question.type].answer === 'number') {
				const numbers = values.filter((value) => typeof value === 'number');
				const sum = numbers.reduce((total, value) => total + value, 0);
				return {
					...base,
					min: numbers.length ? Math.min(...numbers) : null,
					max: numbers.length ? Math.max(...numbers) : null,
					mean: numbers.length ? Math.round((sum / numbers.length) * 100) / 100 : null
				};
			}
			return { ...base, texts: answered.map((response) => formatAnswer(question, response.answers[question.id], response.answers)) };
		});

/** An empty definition to start from in the editor. */
export const emptyDefinition = (newId) => ({
	title: '',
	description: '',
	intro: '',
	outro: '',
	pages: [{ id: newId(), title: '', questions: [] }],
	export: { fileName: '', delimiter: ';', missing: { choice: '', multi: '', number: '', text: '' } }
});
