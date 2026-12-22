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
	numbers: { label: 'Zahlen (mehrere Zeilen)', answer: 'numbers' },
	slider: { label: 'Schieberegler', answer: 'number' },
	date: { label: 'Datum', answer: 'date' },
	time: { label: 'Uhrzeit', answer: 'time' },
	ranking: { label: 'Rangfolge (Optionen ordnen)', answer: 'ranking', options: true },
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
	fileName: 100,
	mailSubject: 120,
	mailText: 2000,
	remindDays: 60
};

/**
 * A link other than a plain https address, which the platform refuses in an add-on's e-mail text
 * (same rule as UserService): another scheme, or user info that makes a link pose as another host.
 */
const UNSAFE_LINK = /\b(?!https:\/\/)[a-z][a-z0-9+.-]*:\/\/|\b(?:javascript|data|vbscript|file):|https:\/\/[^\s/?#]*@/i;

/** The one placeholder the platform fills in an add-on's e-mail text: the recipient's user name. */
export const USERNAME_PLACEHOLDER = '{{username}}';

/** Comparisons a condition on a number can make. */
export const OPERATORS = { eq: '=', ne: '≠', lt: '<', le: '≤', gt: '>', ge: '≥' };

/** Missing-value codes of the export, per kind of answer. */
export const MISSING_KINDS = { choice: 'Einfachauswahl, Matrix und Rangfolge', multi: 'Mehrfachauswahl', number: 'Zahl und Schieberegler', text: 'Text, Datum und Uhrzeit' };

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const VARIABLE = /^[A-Za-z0-9_]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Whether a number has at most `decimals` places (0: a whole number). */
export const hasDecimals = (number, decimals = 0) => Number.isFinite(number) && Math.abs(Number(number.toFixed(decimals)) - number) < 1e-9;

/** The decimals a number question or the rows of several numbers allow: none unless set. */
export const decimalsOf = (question) => (Number.isInteger(question?.decimals) ? question.decimals : 0);

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Codes are written as text, so numbers from older drafts or imports count too. */
const code = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : str(value, LIMITS.code));

const optionalNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** Key of the free text that belongs to an option with a text field ("Sonstiges: …"). */
export const otherKey = (questionId, optionId) => `${questionId}.${optionId}`;

/** All questions of a definition in order, each with the index of its page. */
export const questionsOf = (definition) =>
	(definition?.pages ?? []).flatMap((page, pageIndex) => page.questions.map((question) => ({ ...question, pageIndex })));

/** Key of the date the rows "n days ago" of a matrix count back from: the day it was first answered. */
export const dayKey = (questionId) => `${questionId}.day`;

const dayBefore = (day, daysAgo) => new Date(Date.parse(day) - daysAgo * 24 * 60 * 60 * 1000);

const dayText = (day, daysAgo) =>
	dayBefore(day, daysAgo).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' });

/** The text of a matrix row; a row "n days ago" shows its date once `today` or the stored day is known. */
export const rowLabel = (question, row, answers, today) => {
	const day = answers?.[dayKey(question.id)] ?? today;
	if (!row.daysAgo || !day) {
		return row.label;
	}
	return `${row.daysAgo === 1 && day === today ? 'gestern, ' : ''}${dayText(day, row.daysAgo)}`;
};

/**
 * The text variant of a question for the answers so far: the first of `variants` whose condition
 * holds, e.g. a question worded for relatives. Its conditions are on earlier questions, mostly the
 * counsellor's, so the answers given are enough to test them.
 */
const variantOf = (question, answers) =>
	answers && question.variants?.find((variant) => matches(variant.showIf, answers, new Set(Object.keys(answers))));

/** The question text; `{tag}` becomes the date of the day the question is about (`day`). */
export const questionLabel = (question, answers) => {
	const label = variantOf(question, answers)?.label ?? question.label;
	if (!question.day) {
		return label;
	}
	const day = answers?.[dayKey(question.day.question)];
	return label.replace('{tag}', day ? `am ${dayText(day, question.day.daysAgo)}` : `vor ${question.day.daysAgo} ${question.day.daysAgo === 1 ? 'Tag' : 'Tagen'}`);
};

/** The help text (or text of an info) of a question, from its text variant if that has one. */
export const questionHelp = (question, answers) => {
	const variant = variantOf(question, answers);
	return variant && typeof variant.help === 'string' ? variant.help : question.help;
};

export const isAnswerable = (question) => QUESTION_TYPES[question.type]?.answer != null;

/**
 * A page the counsellor fills in when releasing the questionnaire, e.g. "the client ended the
 * counselling early". The client never sees it; later questions can depend on its answers.
 */
export const isCounsellorPage = (page) => page?.byCounsellor === true;

/** Where a question of the counsellor can be filled in from before the release. */
export const PREFILLS = {
	'released-tools': 'Freigegebene Beratungstools',
	'registration-topic': 'Thema der Registrierung',
	'registration-relation': 'Beratung für (Registrierung)',
	'registration-gender': 'Geschlecht (Registrierung)'
};

const PROFILE_VALUE = {
	'registration-topic': (profile) => profile?.topic?.name,
	'registration-relation': (profile) => profile?.counsellingRelation,
	'registration-gender': (profile) => profile?.gender
};

const normal = (text) => String(text ?? '').trim().toLocaleLowerCase('de');

/** Whether earlier answers hold a source "question=option" of an option, e.g. "subcode=sub100". */
const earlierHolds = (answers, source) => {
	const [questionId, optionId] = String(source).split('=');
	if (!optionId) {
		return false;
	}
	const answer = answers?.[questionId];
	return Array.isArray(answer) ? answer.includes(optionId) : answer === optionId;
};

/**
 * Answers to prefill for the counsellor's questions that name a source: for `released-tools` the
 * options of a multiple choice whose text (or code) is the title (or id) of a tool released to the
 * client; for the registration the options whose text, code or one of its `sources` is the value the
 * client registered with. A question with `prefillFrom` also gets the options one of whose `sources`
 * "question=option" the client's answers to that questionnaire hold (`earlier`, by `prefillFrom`):
 * a multiple choice adds them, a single choice takes the first if nothing else was filled in.
 * The counsellor can still change them.
 */
export const prefillAnswers = (definition, { releasedTools, profile, earlier } = {}) => {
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
			const registered = normal(PROFILE_VALUE[question.prefill]?.(profile));
			const option = registered && question.options?.find((candidate) => [candidate.label, candidate.code, ...(candidate.sources ?? [])].some((text) => normal(text) === registered));
			if (option) {
				answers[question.id] = question.type === 'multi' ? [option.id] : option.id;
			}
			const before = question.prefillFrom ? earlier?.[question.prefillFrom] : null;
			const found = before ? question.options.filter((candidate) => !candidate.exclusive && (candidate.sources ?? []).some((source) => earlierHolds(before, source))) : [];
			if (found.length > 0 && question.type === 'multi') {
				answers[question.id] = [...new Set([...(answers[question.id] ?? []), ...found.map((candidate) => candidate.id)])];
			} else if (found.length > 0 && !answers[question.id]) {
				answers[question.id] = found[0].id;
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

/** The conditions of a `showIf` as a list: one condition, those of `{ all: [...] }` or of `{ any: [...] }`. */
export const conditionsOf = (showIf) => (!showIf ? [] : Array.isArray(showIf.all) ? showIf.all : Array.isArray(showIf.any) ? showIf.any : [showIf]);

/** Whether one of several conditions is enough. */
export const isAny = (showIf) => Array.isArray(showIf?.any);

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
		return kept.length === 0 ? null : kept.length === 1 ? kept[0] : isAny(raw) ? { any: kept } : { all: kept };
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
					const group = str(optionIn?.group, LIMITS.option);
					if (group) {
						option.group = group;
					}
					const optionShowIf = type === 'matrix' || type === 'ranking' ? null : showIf(optionIn?.showIf, where);
					if (optionShowIf) {
						option.showIf = optionShowIf;
					}
					if (Array.isArray(optionIn?.sources)) {
						option.sources = optionIn.sources.map((source) => str(source, LIMITS.option)).filter(Boolean).slice(0, 10);
					}
					if (type === 'multi' && optionIn?.exclusive === true) {
						option.exclusive = true;
					}
					// A column per option (multi: chosen or not, ranking: its place) or the column of the free text (other); see the export.
					if (type === 'multi' || type === 'ranking' || option.other) {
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
				const most = optionalNumber(questionIn.max);
				if (Number.isInteger(most) && most > 0) {
					question.max = most;
				}
				const least = optionalNumber(questionIn.min);
				if (Number.isInteger(least) && least > 1) {
					question.min = least;
				}
				if (question.min && ((question.max && question.min > question.max) || question.min > question.options.length)) {
					problems.push(`${name}: Die Mindestanzahl ist größer als die Höchstanzahl oder die Zahl der Optionen.`);
				}
				// Shown as a drop-down list with check boxes instead of a list of check boxes.
				if (questionIn.display === 'dropdown') {
					question.display = 'dropdown';
				}
				if (questionIn.emptyIsAnswer === true) {
					question.emptyIsAnswer = true;
				}
				// What the column of a free text holds without text; by default the code for not selected.
				if (typeof questionIn.emptyText === 'string') {
					question.emptyText = code(questionIn.emptyText);
				}
			}
			if (type === 'matrix' || type === 'numbers') {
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
					const group = str(rowIn?.group, LIMITS.option);
					if (group) {
						row.group = group;
					}
					const rowShowIf = showIf(rowIn?.showIf, where);
					if (rowShowIf) {
						row.showIf = rowShowIf;
					}
					if (type === 'matrix' && Number.isInteger(rowIn?.daysAgo) && rowIn.daysAgo > 0 && rowIn.daysAgo <= 31) {
						row.daysAgo = rowIn.daysAgo;
					}
					if (type === 'numbers') {
						if (rowIn?.check === true) {
							row.check = true;
						} else {
							const min = optionalNumber(rowIn?.min);
							const max = optionalNumber(rowIn?.max);
							row.min = Number.isFinite(min) ? min : null;
							row.max = Number.isFinite(max) ? max : null;
							row.unit = str(rowIn?.unit, 50);
							if (row.min !== null && row.max !== null && row.min > row.max) {
								problems.push(`${where}: Der kleinste Wert ist größer als der größte.`);
							}
							// What one unit of this row counts in the sum of the question (`total`), e.g. grams of alcohol per drink.
							const weight = optionalNumber(rowIn?.weight);
							if (Number.isFinite(weight) && weight > 0) {
								row.weight = weight;
							}
						}
					}
					return row;
				});
				if (question.rows.length === 0) {
					problems.push(`${name}: Die Frage braucht mindestens eine Zeile.`);
				}
				if (question.rows.some((row) => !row.label)) {
					problems.push(`${name}: Eine Zeile hat keinen Text.`);
				}
			}
			// Places after the decimal point a number may have (0 to 4); without, whole numbers only for
			// several numbers and any number for one number.
			if (type === 'numbers' || type === 'number') {
				const decimals = optionalNumber(questionIn.decimals);
				if (Number.isInteger(decimals) && decimals >= 0 && decimals <= 4 && (decimals > 0 || type === 'number')) {
					question.decimals = decimals;
				}
			}
			if (type === 'number') {
				const unit = str(questionIn.unit, 50);
				if (unit) {
					question.unit = unit;
				}
			}
			if (type === 'numbers') {
				question.need = ['any', 'one'].includes(questionIn.need) ? questionIn.need : 'all';
				if (questionIn.inMonths === true) {
					question.inMonths = true;
				}
				// An extra export column with the sum of value × weight over the rows (e.g. grams of pure alcohol on a day).
				if (questionIn.total && typeof questionIn.total === 'object') {
					const totalVariable = variable(questionIn.total.variable, `${name}, Summe`);
					if (!totalVariable || !question.rows.some((row) => row.weight)) {
						problems.push(`${name}: Die Summe braucht einen Variablennamen und Zeilen mit Gewicht.`);
					} else {
						question.total = { variable: totalVariable, label: str(questionIn.total.label, LIMITS.option) };
					}
				}
			}
			if ((type === 'multi' || type === 'numbers') && questionIn.slots && typeof questionIn.slots === 'object') {
				const { of, count: size } = questionIn.slots;
				const slotVariable = str(questionIn.slots.variable, 60);
				const source = of === undefined ? null : known.get(of);
				if (!VARIABLE.test(slotVariable) || !Number.isInteger(size) || size < 1 || size > 99 || (of !== undefined && source?.type !== 'multi')) {
					problems.push(`${name}: Die durchnummerierten Exportvariablen sind unvollständig.`);
				} else {
					for (let slot = 1; slot <= size; slot += 1) {
						variable(slotName(slotVariable, slot), name);
					}
					question.slots = { ...(source ? { of: source.id } : {}), variable: slotVariable, count: size };
				}
			}
			if (questionIn.day && typeof questionIn.day === 'object') {
				const source = known.get(questionIn.day.question);
				if (source?.type !== 'matrix' || !source.rows.some((row) => row.daysAgo === questionIn.day.daysAgo)) {
					problems.push(`${name}: Der Tag der Frage bezieht sich auf keine vorherige Tagesfrage.`);
				} else {
					question.day = { question: source.id, daysAgo: questionIn.day.daysAgo };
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
			if ((type === 'multi' || (kind.choice && questionIn.prefill !== 'released-tools')) && pageIn?.byCounsellor === true && Object.hasOwn(PREFILLS, questionIn.prefill)) {
				question.prefill = questionIn.prefill;
			}
			// Prefilled at the release from the client's answers to an earlier questionnaire (its id or preset key).
			if (kind.choice && pageIn?.byCounsellor === true && typeof questionIn.prefillFrom === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(questionIn.prefillFrom)) {
				question.prefillFrom = questionIn.prefillFrom;
			}
			const questionShowIf = showIf(questionIn.showIf, name);
			if (questionShowIf) {
				question.showIf = questionShowIf;
			}
			// Other wordings of the question, e.g. for relatives: the first whose condition holds is shown.
			if (Array.isArray(questionIn.variants) && questionIn.variants.length > 0) {
				if (questionIn.variants.length > LIMITS.conditions) {
					problems.push(`${name}: Höchstens ${LIMITS.conditions} Textvarianten.`);
				}
				const variants = questionIn.variants.slice(0, LIMITS.conditions).map((variantIn, index) => {
					const where = `${name}, Textvariante ${index + 1}`;
					const variantShowIf = showIf(variantIn?.showIf, where);
					const label = str(variantIn?.label, LIMITS.label);
					if (!variantShowIf || !label) {
						problems.push(`${where}: Eine Textvariante braucht eine Bedingung und einen Fragetext.`);
						return null;
					}
					return { showIf: variantShowIf, label, ...(typeof variantIn.help === 'string' ? { help: str(variantIn.help, LIMITS.help) } : {}) };
				});
				if (variants.every(Boolean)) {
					question.variants = variants;
				}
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
	// Questionnaires for counselling: the counsellor reads the answers only when this holds, e.g.
	// the client agreed in a last question. Without it the counsellor reads every submitted one.
	const shareIf = input?.shareIf ? showIf(input.shareIf, 'Einsicht der Beratung') : null;
	// Closing texts that depend on the answers; the first whose condition holds replaces `outro`.
	const closingsIn = Array.isArray(input?.closings) ? input.closings : [];
	if (closingsIn.length > LIMITS.conditions) {
		problems.push(`Höchstens ${LIMITS.conditions} Abschlusstexte mit Bedingung.`);
	}
	const closings = closingsIn.slice(0, LIMITS.conditions).map((closingIn, index) => {
		const where = `Abschlusstext ${index + 1}`;
		const closingShowIf = showIf(closingIn?.showIf, where);
		const text = str(closingIn?.text, LIMITS.intro);
		if (!closingShowIf || !text) {
			problems.push(`${where}: Ein Abschlusstext braucht eine Bedingung und einen Text.`);
			return null;
		}
		return { showIf: closingShowIf, text };
	});
	// The e-mail the client gets at the release and with the reminder, instead of the platform's
	// neutral "new message" mail. The platform adds the button and the visible link.
	const invitationIn = input?.invitation && typeof input.invitation === 'object' ? input.invitation : {};
	const invitation = {
		subject: str(invitationIn.subject, LIMITS.mailSubject),
		text: str(typeof invitationIn.text === 'string' ? invitationIn.text.replace(/\r\n/g, '\n') : '', LIMITS.mailText)
	};
	if (Boolean(invitation.subject) !== Boolean(invitation.text)) {
		problems.push('Die Einladungs-E-Mail braucht einen Betreff und einen Text.');
	}
	for (const [field, value] of [['Betreff', invitation.subject], ['Text', invitation.text]]) {
		if (UNSAFE_LINK.test(value)) {
			problems.push(`Einladungs-E-Mail, ${field}: Links nur als https-Adresse; den Link zum Fragebogen setzt die Plattform selbst darunter.`);
		}
		if (/[<>]/.test(value)) {
			problems.push(`Einladungs-E-Mail, ${field}: nur Text, keine spitzen Klammern.`);
		}
	}
	if (/\{\{|\}\}/.test(invitation.subject) || /\{\{|\}\}/.test(invitation.text.replaceAll(USERNAME_PLACEHOLDER, ''))) {
		problems.push(`Einladungs-E-Mail: Als Platzhalter gibt es nur ${USERNAME_PLACEHOLDER}, und nur im Text.`);
	}
	// Questionnaires for counselling: the add-on reminds the client once after this many days.
	const remindIn = input?.remindAfterDays;
	const remindAfterDays = remindIn === undefined || remindIn === null || remindIn === '' ? null : Number(remindIn);
	if (remindAfterDays !== null && !(Number.isInteger(remindAfterDays) && remindAfterDays >= 1 && remindAfterDays <= LIMITS.remindDays)) {
		problems.push(`Automatische Erinnerung: eine ganze Zahl von 1 bis ${LIMITS.remindDays} Tagen.`);
	}
	return {
		definition: {
			title: str(input?.title, LIMITS.title),
			description: str(input?.description, LIMITS.description),
			intro: str(input?.intro, LIMITS.intro),
			outro: str(input?.outro, LIMITS.intro),
			pages,
			...(input?.numbered === true ? { numbered: true } : {}),
			// A link to the platform's privacy policy after the introduction.
			...(input?.privacyLink === true ? { privacyLink: true } : {}),
			...(shareIf ? { shareIf } : {}),
			...(closings.length > 0 && closings.every(Boolean) ? { closings } : {}),
			...(invitation.subject && invitation.text ? { invitation } : {}),
			...(remindAfterDays ? { remindAfterDays } : {}),
			export: {
				fileName: /^[A-Za-z0-9_.-]*$/.test(fileName) ? fileName : '',
				// The measurement point of the study (e.g. t0, t1), a column of every row.
				...(str(exportIn.timepoint, LIMITS.code) ? { timepoint: str(exportIn.timepoint, LIMITS.code) } : {}),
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

const matches = (showIf, answers, shown) => {
	const test = (condition) => holds(condition, answers, shown);
	return isAny(showIf) ? showIf.any.some(test) : conditionsOf(showIf).every(test);
};

/** Whether the counsellor may read these submitted answers (`shareIf` of the definition). */
/** The text after sending: the first closing whose condition holds, otherwise `outro`. */
export const closingText = (definition, answers) => {
	if (!definition?.closings?.length || !answers) {
		return definition?.outro ?? '';
	}
	const shown = visibility(definition, answers).questions;
	return definition.closings.find((closing) => matches(closing.showIf, answers, shown))?.text ?? definition.outro ?? '';
};

export const sharedWithCounsellor = (definition, answers) =>
	!definition?.shareIf || matches(definition.shareIf, answers, visibility(definition, answers).questions);

/** The options or rows of a question that are shown; `shown` are the ids of the shown questions. */
export const shownOptions = (question, answers, shown) => question.options.filter((option) => matches(option.showIf, answers, shown));
export const shownRows = (question, answers, shown) => question.rows.filter((row) => matches(row.showIf, answers, shown));

/** The name of a numbered export variable: `subcode` and 1 give `subcode01`. */
export const slotName = (variable, slot) => `${variable}${String(slot).padStart(2, '0')}`;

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
			if (question.max && valid.length > question.max) {
				return undefined;
			}
			return valid.length > 0 ? valid.map((option) => option.id) : undefined;
		}
		case 'ranking': {
			// All options in an order, each once.
			const list = Array.isArray(value) ? value : [];
			const ids = question.options.map((option) => option.id);
			return list.length === ids.length && new Set(list).size === ids.length && list.every((id) => ids.includes(id)) ? [...list] : undefined;
		}
		case 'time':
			return typeof value === 'string' && TIME.test(value) ? value : undefined;
		case 'matrix': {
			const given = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
			const valid = Object.fromEntries(
				question.rows
					.filter((row) => question.options.some((option) => option.id === given[row.id]))
					.map((row) => [row.id, given[row.id]])
			);
			return Object.keys(valid).length > 0 ? valid : undefined;
		}
		case 'numbers': {
			const given = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
			const valid = {};
			for (const row of question.rows) {
				const raw = given[row.id];
				if (raw === undefined || raw === null || raw === '' || raw === false) {
					continue;
				}
				const number = row.check ? 1 : Number(raw);
				if (!hasDecimals(number, row.check ? 0 : decimalsOf(question)) || (!row.check && ((row.min !== null && number < row.min) || (row.max !== null && number > row.max)))) {
					return undefined;
				}
				valid[row.id] = number;
			}
			const size = Object.keys(valid).length;
			return size === 0 || (question.need === 'one' && size > 1) ? undefined : valid;
		}
		case 'number': {
			if (value === '' || value === null || value === undefined) {
				return undefined;
			}
			const number = Number(value);
			if (!Number.isFinite(number) || (question.type === 'number' && Number.isInteger(question.decimals) && !hasDecimals(number, question.decimals))) {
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

/** Whether an answer is valid for its question on its own, without the conditions around it. */
export const isValidAnswer = (question, value) => cleanValue(question, value) !== undefined;

/** An answer without the options or rows that are not shown (any more). */
const withoutHidden = (question, value, answers, shown) => {
	const { answer, choice } = QUESTION_TYPES[question.type];
	if (choice && question.options.some((option) => option.showIf)) {
		const ids = new Set(shownOptions(question, answers, shown).map((option) => option.id));
		if (answer === 'choice') {
			return ids.has(value) ? value : undefined;
		}
		const kept = value.filter((id) => ids.has(id));
		return kept.length === value.length ? value : kept.length > 0 ? kept : undefined;
	}
	if ((answer === 'matrix' || answer === 'numbers') && question.rows.some((row) => row.showIf)) {
		const rows = shownRows(question, answers, shown).filter((row) => value[row.id] !== undefined);
		if (rows.length === Object.keys(value).length) {
			return value;
		}
		return rows.length > 0 ? Object.fromEntries(rows.map((row) => [row.id, value[row.id]])) : undefined;
	}
	return value;
};

/** Keeps only valid answers to questions, options and rows that are shown for these answers. */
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
				const day = raw[dayKey(question.id)];
				if (question.type === 'matrix' && question.rows.some((row) => row.daysAgo) && typeof day === 'string' && DATE.test(day) && !Number.isNaN(Date.parse(day))) {
					valid[dayKey(question.id)] = day;
				}
			}
		}
	}
	// Answers can hide questions answered before; repeat until nothing hidden is left.
	const byId = new Map(questionsOf(definition).map((question) => [question.id, question]));
	let answers = valid;
	for (let round = 0; round < 20; round += 1) {
		const { questions } = visibility(definition, answers);
		const kept = {};
		let changed = false;
		for (const [key, value] of Object.entries(answers)) {
			const [questionId, part] = key.split('.');
			const question = byId.get(questionId);
			const next = !questions.has(questionId) ? undefined : part === undefined ? withoutHidden(question, value, answers, questions) : value;
			changed ||= next !== value;
			if (next !== undefined) {
				kept[key] = next;
			}
		}
		// The text of an option goes with the option, the day with its question.
		for (const key of Object.keys(kept).filter((candidate) => candidate.includes('.'))) {
			const [questionId, part] = key.split('.');
			const question = byId.get(questionId);
			if (kept[questionId] === undefined || (question.options && QUESTION_TYPES[question.type].choice && ![kept[questionId]].flat().includes(part))) {
				delete kept[key];
				changed = true;
			}
		}
		if (!changed) {
			return kept;
		}
		answers = kept;
	}
	return answers;
};

/** Whether a shown question still lacks its answer; a required matrix needs every shown row. */
const isMissing = (question, answers, shown) => {
	const value = answers?.[question.id];
	if (question.type === 'matrix' || (question.type === 'numbers' && question.need === 'all')) {
		return shownRows(question, answers, shown).some((row) => !row.check && value?.[row.id] === undefined);
	}
	return value === undefined;
};

/** A multiple choice with fewer options chosen than its minimum (an exclusive option alone is enough). */
export const tooFew = (question, value) =>
	question.type === 'multi' &&
	Boolean(question.min) &&
	Array.isArray(value) &&
	value.length < question.min &&
	!value.some((id) => question.options.find((option) => option.id === id)?.exclusive);

/**
 * Questions that are shown and still lack their answer, in order: required ones without an answer
 * and multiple choices with fewer options than their minimum, also when not required.
 */
export const missingRequired = (definition, answers) => {
	const { questions } = visibility(definition, answers);
	return questionsOf(definition)
		.filter((question) => questions.has(question.id) && ((question.required && isMissing(question, answers, questions)) || tooFew(question, answers?.[question.id])))
		.map((question) => question.id);
};

/** A number of a row with its unit; months are written as years and months. */
export const formatRowNumber = (question, row, value) => {
	if (!question.inMonths) {
		return row.unit ? `${value} ${row.unit}` : String(value);
	}
	const years = Math.floor(value / 12);
	const months = value % 12;
	return [years > 0 ? `${years} ${years === 1 ? 'Jahr' : 'Jahre'}` : '', months > 0 || years === 0 ? `${months} ${months === 1 ? 'Monat' : 'Monate'}` : ''].filter(Boolean).join(', ');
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
			.map((row) => `${rowLabel(question, row, answers)}: ${optionLabel(question, value[row.id])}`)
			.join('; ');
	}
	if (question.type === 'numbers') {
		return question.rows
			.filter((row) => value[row.id] !== undefined)
			.map((row) => (row.check ? row.label : `${row.label}: ${formatRowNumber(question, row, value[row.id])}`))
			.join('; ');
	}
	if (question.type === 'ranking' && Array.isArray(value)) {
		return value.map((id, index) => `${index + 1}. ${optionLabel(question, id)}`).join('; ');
	}
	if (question.type === 'number' && question.unit) {
		return `${value} ${question.unit}`;
	}
	if (question.type === 'date' && DATE.test(value)) {
		const [year, month, day] = value.split('-');
		return `${day}.${month}.${year}`;
	}
	return String(value);
};

const numberStats = (values) => {
	const numbers = values.filter((value) => typeof value === 'number');
	const sum = numbers.reduce((total, value) => total + value, 0);
	return {
		min: numbers.length ? Math.min(...numbers) : null,
		max: numbers.length ? Math.max(...numbers) : null,
		mean: numbers.length ? Math.round((sum / numbers.length) * 100) / 100 : null
	};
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
			const base = { id: question.id, label: questionLabel(question), type: question.type, answered: values.length };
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
			if (question.type === 'ranking') {
				return {
					...base,
					places: question.options.map((option) => ({ id: option.id, label: option.label, ...numberStats(values.map((value) => value.indexOf(option.id) + 1).filter((place) => place > 0)) }))
				};
			}
			if (QUESTION_TYPES[question.type].answer === 'number') {
				return { ...base, ...numberStats(values), ...(question.unit ? { unit: question.unit } : {}) };
			}
			if (question.type === 'numbers') {
				return {
					...base,
					numberRows: question.rows.map((row) => {
						const given = values.map((value) => value[row.id]).filter((value) => value !== undefined);
						return { id: row.id, label: row.label, check: row.check === true, unit: question.inMonths ? 'Monate' : (row.unit ?? ''), answered: given.length, ...numberStats(given) };
					})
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
