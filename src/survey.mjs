// The questionnaire model, shared by the server and the UI (served as /ui/survey.mjs): checking a
// definition an admin built, which questions are shown for the answers so far, cleaning answers,
// required answers and the summary of many responses. No Node APIs here.

export const QUESTION_TYPES = {
	text: { label: 'Kurze Antwort', answer: 'text' },
	textarea: { label: 'Längerer Text', answer: 'text' },
	single: { label: 'Einfachauswahl (Radiobuttons)', answer: 'choice', choice: true },
	dropdown: { label: 'Auswahlliste (Dropdown)', answer: 'choice', choice: true },
	multi: { label: 'Mehrfachauswahl (Checkboxen)', answer: 'choices', choice: true },
	number: { label: 'Zahl', answer: 'number' },
	date: { label: 'Datum', answer: 'date' },
	info: { label: 'Hinweistext (ohne Antwort)', answer: null }
};

export const LIMITS = {
	title: 200,
	description: 1000,
	intro: 3000,
	pages: 50,
	questions: 300,
	options: 60,
	label: 1000,
	help: 2000,
	option: 300,
	text: 300,
	textarea: 10000
};

const ID = /^[A-Za-z0-9_-]{1,40}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const str = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const optionalNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

/** All questions of a definition in order, each with the index of its page. */
export const questionsOf = (definition) =>
	(definition?.pages ?? []).flatMap((page, pageIndex) => page.questions.map((question) => ({ ...question, pageIndex })));

export const isAnswerable = (question) => QUESTION_TYPES[question.type]?.answer != null;

/**
 * Checks and normalises a definition. Returns `{ definition, problems }`; with problems the
 * definition must not be stored. `newId` makes ids for pages, questions and options without one.
 */
export const cleanDefinition = (input, newId) => {
	const problems = [];
	const seen = new Set();
	const id = (value, what) => {
		const candidate = typeof value === 'string' && ID.test(value) ? value : newId();
		if (seen.has(candidate)) {
			problems.push(`${what}: doppelte ID ${candidate}`);
		}
		seen.add(candidate);
		return candidate;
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
			problems.push(`${where}: Die Bedingung muss sich auf eine vorherige Auswahlfrage beziehen.`);
			return null;
		}
		if (!QUESTION_TYPES[target.type].choice) {
			problems.push(`${where}: Bedingungen gehen nur auf Auswahlfragen.`);
			return null;
		}
		const anyOf = (Array.isArray(raw.anyOf) ? raw.anyOf : []).filter((option) =>
			target.options.some((candidate) => candidate.id === option)
		);
		if (anyOf.length === 0) {
			problems.push(`${where}: Die Bedingung braucht mindestens eine Antwortoption.`);
			return null;
		}
		return { question: target.id, anyOf: [...new Set(anyOf)] };
	};

	const pages = pagesIn.slice(0, LIMITS.pages).map((pageIn, pageIndex) => {
		const pageName = `Seite ${pageIndex + 1}`;
		const page = {
			id: id(pageIn?.id, pageName),
			title: str(pageIn?.title, LIMITS.label),
			showIf: condition(pageIn?.showIf, pageName),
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
			if (QUESTION_TYPES[type].choice) {
				const optionsIn = Array.isArray(questionIn.options) ? questionIn.options : [];
				question.options = optionsIn.slice(0, LIMITS.options).map((option, optionIndex) => ({
					id: id(option?.id, `${name}, Option ${optionIndex + 1}`),
					label: str(option?.label, LIMITS.option)
				}));
				if (question.options.length < 2) {
					problems.push(`${name}: Eine Auswahlfrage braucht mindestens zwei Antwortoptionen.`);
				}
				if (question.options.some((option) => !option.label)) {
					problems.push(`${name}: Eine Antwortoption hat keinen Text.`);
				}
			}
			if (type === 'number') {
				const min = optionalNumber(questionIn.min);
				const max = optionalNumber(questionIn.max);
				question.min = Number.isFinite(min) ? min : null;
				question.max = Number.isFinite(max) ? max : null;
				if (question.min !== null && question.max !== null && question.min > question.max) {
					problems.push(`${name}: Der kleinste Wert ist größer als der größte.`);
				}
			}
			const showIf = condition(questionIn.showIf, name);
			if (showIf) {
				question.showIf = showIf;
			}
			page.questions.push(question);
			known.set(question.id, question);
		}
		if (!page.showIf) {
			delete page.showIf;
		}
		return page;
	});
	if (count === 0 && pagesIn.length > 0) {
		problems.push('Der Fragebogen braucht mindestens eine Frage.');
	}
	return {
		definition: {
			title: str(input?.title, LIMITS.title),
			description: str(input?.description, LIMITS.description),
			intro: str(input?.intro, LIMITS.intro),
			pages
		},
		problems: [...(str(input?.title, LIMITS.title) ? [] : ['Der Titel fehlt.']), ...problems]
	};
};

const matches = (showIf, answers, shown) => {
	if (!showIf) {
		return true;
	}
	if (!shown.has(showIf.question)) {
		return false;
	}
	const answer = answers?.[showIf.question];
	const given = Array.isArray(answer) ? answer : answer == null ? [] : [answer];
	return given.some((value) => showIf.anyOf.includes(value));
};

/**
 * Which pages and questions are shown for these answers: a condition only holds when the question
 * it refers to is itself shown. Returns `{ pages: [pageIndex], questions: Set<questionId> }`.
 */
export const visibility = (definition, answers) => {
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
		if (any) {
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
			const valid = question.options.filter((option) => list.includes(option.id)).map((option) => option.id);
			return valid.length > 0 ? valid : undefined;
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

/** Keeps only valid answers to questions that are shown for these answers. */
export const cleanAnswers = (definition, input) => {
	const raw = input && typeof input === 'object' ? input : {};
	const valid = {};
	for (const question of questionsOf(definition)) {
		if (isAnswerable(question) && Object.hasOwn(raw, question.id)) {
			const value = cleanValue(question, raw[question.id]);
			if (value !== undefined) {
				valid[question.id] = value;
			}
		}
	}
	// Answers can hide questions answered before; repeat until nothing hidden is left.
	let answers = valid;
	for (let round = 0; round < 10; round += 1) {
		const { questions } = visibility(definition, answers);
		const kept = Object.fromEntries(Object.entries(answers).filter(([id]) => questions.has(id)));
		if (Object.keys(kept).length === Object.keys(answers).length) {
			return kept;
		}
		answers = kept;
	}
	return answers;
};

/** Required questions that are shown and still have no answer, in order. */
export const missingRequired = (definition, answers) => {
	const { questions } = visibility(definition, answers);
	return questionsOf(definition)
		.filter((question) => question.required && questions.has(question.id) && answers?.[question.id] === undefined)
		.map((question) => question.id);
};

/** Readable form of one answer, e.g. option labels instead of ids. */
export const formatAnswer = (question, value) => {
	if (value === undefined || value === null) {
		return '';
	}
	if (QUESTION_TYPES[question.type]?.choice) {
		const ids = Array.isArray(value) ? value : [value];
		return ids.map((id) => question.options.find((option) => option.id === id)?.label ?? id).join('; ');
	}
	if (question.type === 'date' && DATE.test(value)) {
		const [year, month, day] = value.split('-');
		return `${day}.${month}.${year}`;
	}
	return String(value);
};

/**
 * Summary of many responses per question: counts per option, number statistics, the free texts.
 * `responses` are `{ answers }`; only questions of `definition` are summarised.
 */
export const summarize = (definition, responses) =>
	questionsOf(definition)
		.filter(isAnswerable)
		.map((question) => {
			const values = responses.map((response) => response.answers?.[question.id]).filter((value) => value !== undefined);
			const base = { id: question.id, label: question.label, type: question.type, answered: values.length };
			if (QUESTION_TYPES[question.type].choice) {
				const counts = Object.fromEntries(question.options.map((option) => [option.id, 0]));
				for (const value of values) {
					for (const id of Array.isArray(value) ? value : [value]) {
						if (Object.hasOwn(counts, id)) {
							counts[id] += 1;
						}
					}
				}
				return { ...base, options: question.options.map((option) => ({ ...option, count: counts[option.id] })) };
			}
			if (question.type === 'number') {
				const numbers = values.filter((value) => typeof value === 'number');
				const sum = numbers.reduce((total, value) => total + value, 0);
				return {
					...base,
					min: numbers.length ? Math.min(...numbers) : null,
					max: numbers.length ? Math.max(...numbers) : null,
					mean: numbers.length ? Math.round((sum / numbers.length) * 100) / 100 : null
				};
			}
			return { ...base, texts: values.map((value) => formatAnswer(question, value)) };
		});

/** An empty definition to start from in the editor. */
export const emptyDefinition = (newId) => ({
	title: '',
	description: '',
	intro: '',
	pages: [{ id: newId(), title: '', questions: [] }]
});
