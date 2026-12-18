// Filling in a questionnaire page by page: conditions, back and next, saving drafts on the way,
// a review before sending. Also the read-only list of answers.
import {
	cleanAnswers,
	closingText,
	counsellorPart,
	dayKey,
	decimalsOf,
	formatAnswer,
	formatRowNumber,
	hasCounsellorPart,
	isAnswerable,
	isValidAnswer,
	missingRequired,
	otherKey,
	questionHelp,
	questionLabel,
	questionsOf,
	rowLabel,
	shownOptions,
	shownRows,
	visibility
} from './survey.mjs';
import { Button, Card, Fragment, Notice, Title, cx, h, icon, tx, useEffect, useMemo, useRef, useState } from './common.js';

const SAVE_DELAY_MS = 800;

/** The privacy policy of the platform: an in-app route of the ORISO frontend showing the Träger's text. */
const PRIVACY_PATH = '/datenschutz';

/** Today in the client's time zone, as YYYY-MM-DD. */
const today = () => {
	const now = new Date();
	return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
};

/** The question with only the options and rows these answers show, and the help of its text variant. */
const visiblePart = (question, answers, shown) => ({
	...question,
	help: questionHelp(question, answers),
	...(question.options ? { options: shownOptions(question, answers, shown) } : {}),
	...(question.rows ? { rows: shownRows(question, answers, shown) } : {})
});

/** The heading of a group of options or rows, before the first one of it. */
const groupHeading = (list, index) =>
	list[index].group && list[index].group !== list[index - 1]?.group ? h('div', { className: 'bf-group' }, list[index].group) : null;

/** The free text of an option with a text field ("Sonstiges: …"), shown while it is chosen. */
function OtherText({ question, option, answers, onOther, disabled }) {
	return h('input', {
		className: 'bf-input bf-other',
		value: answers?.[otherKey(question.id, option.id)] ?? '',
		maxLength: 300,
		disabled,
		'aria-label': `${option.label}: bitte beschreiben`,
		placeholder: 'Bitte beschreiben',
		onChange: (e) => onOther(option.id, e.target.value)
	});
}

/** The next selection of a multiple choice: an exclusive option ("none of these") stands alone. */
const toggle = (options, selected, option, checked) => {
	if (checked) {
		return selected.filter((id) => id !== option.id);
	}
	if (option.exclusive) {
		return [option.id];
	}
	const exclusive = new Set(options.filter((candidate) => candidate.exclusive).map((candidate) => candidate.id));
	return [...selected.filter((id) => !exclusive.has(id)), option.id];
};

/** The step of a number input for the decimals a question allows. */
const stepOf = (decimals) => (decimals > 0 ? 1 / 10 ** decimals : 1);

/** A multiple choice shown as a drop-down list: the chosen options as its summary, check boxes inside. */
function DropdownChoices(props) {
	const { question, value } = props;
	const chosen = question.options.filter((option) => Array.isArray(value) && value.includes(option.id));
	return h(
		'details',
		{ className: 'bf-details bf-dropdown' },
		h('summary', null, chosen.length ? chosen.map((option) => option.label).join(', ') : 'Bitte auswählen'),
		h(Choices, { ...props, multiple: true })
	);
}

/** Options to put in order: the order shown is the answer once moved or confirmed. */
function Ranking({ question, value, onChange, disabled }) {
	const ids = question.options.map((option) => option.id);
	const order = Array.isArray(value) && value.length === ids.length && ids.every((id) => value.includes(id)) ? value : ids;
	const byId = new Map(question.options.map((option) => [option.id, option]));
	const move = (index, delta) => {
		const next = [...order];
		[next[index], next[index + delta]] = [next[index + delta], next[index]];
		onChange(next);
	};
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		h(
			'ol',
			{ className: 'bf-ranking', 'aria-labelledby': `bf-${question.id}-label` },
			order.map((id, index) =>
				h(
					'li',
					{ key: id, className: cx('bf-choice', value && 'bf-choice--checked') },
					h('span', { className: 'bf-ranking__place' }, `${index + 1}.`),
					h('span', { className: 'bf-grow' }, byId.get(id)?.label),
					h('button', { type: 'button', className: 'bf-icon-btn', 'aria-label': `${byId.get(id)?.label} nach oben`, disabled: disabled || index === 0, onClick: () => move(index, -1) }, icon('up')),
					h('button', { type: 'button', className: 'bf-icon-btn', 'aria-label': `${byId.get(id)?.label} nach unten`, disabled: disabled || index === order.length - 1, onClick: () => move(index, 1) }, icon('down'))
				)
			)
		),
		value
			? null
			: h('div', null, h(Button, { kind: 'text', disabled, onClick: () => onChange(order) }, 'Diese Reihenfolge übernehmen'))
	);
}

function Choices({ question, value, onChange, disabled, multiple, answers, onOther }) {
	const selected = multiple ? (Array.isArray(value) ? value : []) : value;
	const name = `bf-${question.id}`;
	return h(
		'div',
		{ className: 'bf-choices', role: multiple ? 'group' : 'radiogroup', 'aria-labelledby': `${name}-label` },
		question.options.map((option, index) => {
			const full = multiple && question.max && selected.length >= question.max;
			const checked = multiple ? selected.includes(option.id) : selected === option.id;
			return h(
				Fragment,
				{ key: option.id },
				groupHeading(question.options, index),
				h(
					'label',
					{ className: cx('bf-choice', checked && 'bf-choice--checked') },
					h('input', {
						type: multiple ? 'checkbox' : 'radio',
						name,
						checked,
						disabled: disabled || (full && !checked && !option.exclusive),
						onChange: () => onChange(multiple ? toggle(question.options, selected, option, checked) : option.id)
					}),
					h('span', null, option.label)
				),
				option.other && checked ? h(OtherText, { question, option, answers, onOther, disabled }) : null
			);
		})
	);
}

/** One row per statement, each a group of radio buttons with the shared scale. */
function Matrix({ question, value, onChange, disabled, answers, onDay }) {
	const given = value && typeof value === 'object' ? value : {};
	const dated = question.rows.some((row) => row.daysAgo);
	const choose = (rowId, optionId) => {
		// The dates stay those of the day the question was first answered.
		if (dated && !answers?.[dayKey(question.id)]) {
			onDay(today());
		}
		onChange({ ...given, [rowId]: optionId });
	};
	return h(
		'div',
		{ className: 'bf-matrix' },
		question.rows.map((row) =>
			h(
				'div',
				{ key: row.id, className: 'bf-matrix__row', role: 'radiogroup', 'aria-label': rowLabel(question, row, answers, today()) },
				h('div', { className: 'bf-matrix__label' }, rowLabel(question, row, answers, today())),
				h(
					'div',
					{ className: 'bf-matrix__options' },
					question.options.map((option) => {
						const checked = given[row.id] === option.id;
						return h(
							'label',
							{ key: option.id, className: cx('bf-choice', 'bf-choice--pill', checked && 'bf-choice--checked') },
							h('input', {
								type: 'radio',
								name: `bf-${question.id}-${row.id}`,
								checked,
								disabled,
								onChange: () => choose(row.id, option.id)
							}),
							h('span', null, option.label)
						);
					})
				)
			)
		)
	);
}

/** Years and months of one number of months. */
function YearsMonths({ label, value, max, onChange, disabled }) {
	const years = value === undefined ? '' : Math.floor(value / 12);
	const months = value === undefined ? '' : value % 12;
	const field = (text, shown, limit, total) =>
		h(
			'label',
			{ className: 'bf-number' },
			h('input', {
				type: 'number',
				inputMode: 'numeric',
				className: 'bf-input bf-input--number',
				'aria-label': `${label}: ${text}`,
				min: 0,
				max: limit,
				step: 1,
				value: shown,
				disabled,
				onChange: (e) => {
					const number = Number(e.target.value);
					if (Number.isInteger(number) && number >= 0 && number <= limit) {
						const next = total(number);
						onChange(e.target.value === '' && next === 0 ? undefined : next);
					}
				}
			}),
			text
		);
	return h(
		Fragment,
		null,
		field('Jahre', years, Math.floor((max ?? 1187) / 12), (number) => number * 12 + (months || 0)),
		field('Monate', months, 11, (number) => (years || 0) * 12 + number)
	);
}

/** Several numbers, one per row; with `need: 'one'` only one row can be filled in. */
function Numbers({ question, value, onChange, disabled }) {
	const given = value && typeof value === 'object' ? value : {};
	const set = (rowId, next) => {
		const { [rowId]: _, ...rest } = given;
		const all = next === undefined ? rest : { ...rest, [rowId]: next };
		onChange(Object.keys(all).length > 0 ? all : undefined);
	};
	return h(
		'div',
		{ className: 'bf-numbers' },
		question.rows.map((row, index) => {
			const closed = disabled || (question.need === 'one' && given[row.id] === undefined && Object.keys(given).length > 0);
			const id = `bf-${question.id}-${row.id}`;
			return h(
				Fragment,
				{ key: row.id },
				groupHeading(question.rows, index),
				row.check
					? h(
							'label',
							{ className: cx('bf-choice', given[row.id] && 'bf-choice--checked') },
							h('input', { type: 'checkbox', checked: Boolean(given[row.id]), disabled: closed, onChange: (e) => set(row.id, e.target.checked ? 1 : undefined) }),
							h('span', null, row.label)
						)
					: h(
							'div',
							{ className: 'bf-numbers__row' },
							h(question.inMonths ? 'span' : 'label', { className: 'bf-numbers__label', htmlFor: question.inMonths ? undefined : id }, row.label),
							question.inMonths
								? h(YearsMonths, { label: row.label, value: given[row.id], max: row.max, disabled: closed, onChange: (next) => set(row.id, next) })
								: h(
										'span',
										{ className: 'bf-number' },
										h('input', {
											id,
											type: 'number',
											inputMode: 'numeric',
											className: 'bf-input bf-input--number',
											min: row.min ?? undefined,
											max: row.max ?? undefined,
											step: stepOf(decimalsOf(question)),
											value: given[row.id] ?? '',
											disabled: closed,
											onChange: (e) => set(row.id, e.target.value === '' ? undefined : Number(e.target.value))
										}),
										row.unit || null
									)
						)
			);
		})
	);
}

/** A slider stays unanswered until it is moved, so the middle is not taken for an answer. */
function Slider({ question, value, onChange, disabled }) {
	const id = `bf-${question.id}`;
	const answered = value !== undefined && value !== '';
	const middle = Math.round((question.min + question.max) / 2);
	const choose = (e) => onChange(Number(e.target.value));
	return h(
		'div',
		{ className: cx('bf-slider', !answered && 'bf-slider--untouched') },
		h('input', {
			id,
			type: 'range',
			min: question.min,
			max: question.max,
			step: 1,
			value: answered ? value : middle,
			disabled,
			'aria-valuetext': answered ? String(value) : 'noch nicht gewählt',
			onChange: choose,
			onClick: choose,
			onKeyUp: choose
		}),
		h(
			'div',
			{ className: 'bf-slider__labels' },
			h('span', null, question.minLabel || question.min),
			h('output', { htmlFor: id, className: 'bf-slider__value' }, answered ? value : 'noch nicht gewählt'),
			h('span', null, question.maxLabel || question.max)
		)
	);
}

export function QuestionInput({ question, value, onChange, disabled, answers, onOther, onDay }) {
	const id = `bf-${question.id}`;
	switch (question.type) {
		case 'text':
			return h('input', { id, className: 'bf-input', value: value ?? '', disabled, maxLength: 300, onChange: (e) => onChange(e.target.value) });
		case 'textarea':
			return h('textarea', { id, className: 'bf-textarea', value: value ?? '', disabled, maxLength: 10000, onChange: (e) => onChange(e.target.value) });
		case 'single':
			return h(Choices, { question, value, onChange, disabled, answers, onOther });
		case 'multi':
			return h(question.display === 'dropdown' ? DropdownChoices : Choices, { question, value, onChange, disabled, multiple: true, answers, onOther });
		case 'ranking':
			return h(Ranking, { question, value, onChange, disabled });
		case 'time':
			return h('input', { id, type: 'time', className: 'bf-input bf-input--short', value: value ?? '', disabled, onChange: (e) => onChange(e.target.value || undefined) });
		case 'matrix':
			return h(Matrix, { question, value, onChange, disabled, answers, onDay });
		case 'numbers':
			return h(Numbers, { question, value, onChange, disabled });
		case 'slider':
			return h(Slider, { question, value, onChange, disabled });
		case 'dropdown': {
			const chosen = question.options.find((option) => option.id === value);
			return h(
				Fragment,
				null,
				h(
					'select',
					{ id, className: 'bf-select', value: value ?? '', disabled, onChange: (e) => onChange(e.target.value || undefined) },
					h('option', { value: '' }, 'Bitte auswählen'),
					question.options.map((option) => h('option', { key: option.id, value: option.id }, option.label))
				),
				chosen?.other ? h(OtherText, { question, option: chosen, answers, onOther, disabled }) : null
			);
		}
		case 'number':
			return h(
				'span',
				{ className: 'bf-number' },
				h('input', {
					id,
					type: 'number',
					inputMode: question.decimals === 0 ? 'numeric' : 'decimal',
					className: 'bf-input bf-input--short',
					value: value ?? '',
					min: question.min ?? undefined,
					max: question.max ?? undefined,
					step: Number.isInteger(question.decimals) ? stepOf(question.decimals) : 'any',
					disabled,
					onChange: (e) => onChange(e.target.value === '' ? undefined : e.target.value)
				}),
				question.unit || null
			);
		case 'date':
			return h('input', { id, type: 'date', className: 'bf-input bf-input--short', value: value ?? '', disabled, onChange: (e) => onChange(e.target.value || undefined) });
		default:
			return null;
	}
}

const multiHint = (question) =>
	question.min && question.max
		? `Mehrere Antworten möglich, mindestens ${question.min} und höchstens ${question.max}`
		: question.min
			? `Mehrere Antworten möglich, mindestens ${question.min}`
			: question.max
				? `Mehrere Antworten möglich, höchstens ${question.max}`
				: 'Mehrere Antworten möglich';

const rangeHint = (question) => {
	if (question.type === 'numbers') {
		const rows = question.inMonths ? [] : question.rows.filter((row) => !row.check);
		const same = rows.length > 0 && rows.every((row) => row.min === rows[0].min && row.max === rows[0].max);
		const kind = decimalsOf(question) > 0 ? `Zahlen mit bis zu ${decimalsOf(question)} Nachkommastellen` : 'Ganze Zahlen';
		return same && rows[0].min !== null && rows[0].max !== null ? `${kind} von ${rows[0].min} bis ${rows[0].max}` : null;
	}
	if (question.type === 'ranking') {
		return 'Bringen Sie die Antworten mit den Pfeilen in Ihre Reihenfolge, die wichtigste zuerst.';
	}
	if (question.type !== 'number' || (question.min === null && question.max === null)) {
		return null;
	}
	if (question.min !== null && question.max !== null) {
		return `Zahl von ${question.min} bis ${question.max}`;
	}
	return question.min !== null ? `Zahl ab ${question.min}` : `Zahl bis ${question.max}`;
};

/** Whether a raw value is not usable, e.g. a number outside its range. */
const isInvalid = (question, value) =>
	value !== undefined &&
	value !== '' &&
	isAnswerable(question) &&
	!isValidAnswer(question, value);

function Question({ question: whole, shown, number, value, onChange, disabled, missing, answers, onOther, onDay }) {
	const question = visiblePart(whole, answers, shown);
	// Checked with all options: what is hidden by now is dropped when saving, not an error.
	const invalid = isInvalid(whole, value);
	if (question.type === 'info') {
		return h(
			'div',
			{ className: 'bf-question' },
			h('div', { className: 'bf-question__label' }, questionLabel(question, answers)),
			question.help ? h('div', { className: 'bf-question__help' }, question.help) : null
		);
	}
	const labelId = `bf-${question.id}-label`;
	const hint = rangeHint(question);
	return h(
		'div',
		{ className: cx('bf-question', (missing || invalid) && 'bf-question--missing') },
		h(
			['single', 'multi', 'matrix', 'numbers'].includes(question.type) ? 'div' : 'label',
			{ id: labelId, className: 'bf-question__label', htmlFor: `bf-${question.id}` },
			number ? `${number}. ` : null,
			questionLabel(question, answers),
			question.required ? h('span', { className: 'bf-required', 'aria-label': 'Pflichtfrage' }, '*') : null
		),
		question.help ? h('div', { className: 'bf-question__help' }, question.help) : null,
		question.type === 'multi' ? h('div', { className: 'bf-question__help' }, multiHint(question)) : null,
		hint ? h('div', { className: 'bf-question__help' }, hint) : null,
		h(QuestionInput, { question, value, onChange, disabled, answers, onOther, onDay }),
		invalid ? h('div', { className: 'bf-question__error' }, 'Diese Angabe ist nicht gültig.') : null,
		missing && !invalid ? h('div', { className: 'bf-question__error' }, 'Bitte beantworten.') : null
	);
}

/**
 * All shown questions of a short definition on one form, e.g. what the counsellor fills in at the
 * release. `onChange(key, value)` gets a question id or the key of a free text.
 */
export function QuestionForm({ definition, answers, onChange, missing = new Set(), disabled }) {
	const shown = visibility(definition, answers);
	return h(
		'div',
		{ className: 'bf-stack' },
		questionsOf(definition)
			.filter((question) => shown.questions.has(question.id))
			.map((question) =>
				h(Question, {
					key: question.id,
					question,
					shown: shown.questions,
					value: answers[question.id],
					onChange: (value) => onChange(question.id, value),
					answers,
					disabled,
					onOther: (optionId, text) => onChange(otherKey(question.id, optionId), text || undefined),
					onDay: (day) => onChange(dayKey(question.id), day),
					missing: missing.has(question.id)
				})
			)
	);
}

/**
 * Answers in the order of the questionnaire, only questions that were shown. With `client` the
 * pages the counsellor filled in at the release are left out.
 */
export function AnswerList({ definition, answers, emptyText = 'keine Angabe', client = false }) {
	const clean = cleanAnswers(definition, answers);
	const shown = visibility(definition, clean, { client });
	return h(
		'div',
		{ className: 'bf-answers' },
		shown.pages.map((pageIndex) => {
			const page = definition.pages[pageIndex];
			const questions = page.questions.filter((question) => isAnswerable(question) && shown.questions.has(question.id));
			if (questions.length === 0) {
				return null;
			}
			return h(
				'div',
				{ key: page.id, className: 'bf-answers__page' },
				page.title ? h('div', { className: 'bf-overline' }, page.title) : null,
				h(
					'dl',
					{ className: 'bf-answers' },
					questions.map((question) => {
						const label = questionLabel(question, clean);
						if (question.type === 'numbers') {
							const rows = shownRows(question, clean, shown.questions).filter((row) => clean[question.id]?.[row.id] !== undefined);
							return h(
								Fragment,
								{ key: question.id },
								h('dt', null, label),
								rows.length === 0
									? h('dd', { className: 'bf-empty' }, emptyText)
									: h(
											'dd',
											null,
											h(
												'ul',
												{ className: 'bf-answers__rows' },
												rows.map((row) => h('li', { key: row.id }, row.check ? row.label : `${row.label}: ${formatRowNumber(question, row, clean[question.id][row.id])}`))
											)
										)
							);
						}
						if (question.type === 'matrix') {
							return h(
								Fragment,
								{ key: question.id },
								h('dt', null, label),
								h(
									'dd',
									null,
									h(
										'ul',
										{ className: 'bf-answers__rows' },
										shownRows(question, clean, shown.questions).map((row) => {
											const chosen = question.options.find((option) => option.id === clean[question.id]?.[row.id]);
											return h('li', { key: row.id }, `${rowLabel(question, row, clean)}: `, chosen ? chosen.label : h('span', { className: 'bf-empty' }, emptyText));
										})
									)
								)
							);
						}
						const text = formatAnswer(question, clean[question.id], clean);
						return h(
							Fragment,
							{ key: question.id },
							h('dt', null, label),
							h('dd', { className: text ? undefined : 'bf-empty' }, text || (question.emptyIsAnswer ? 'nichts ausgewählt' : emptyText))
						);
					})
				)
			);
		})
	);
}

function SaveState({ state }) {
	if (state === 'saving') {
		return h('span', { className: 'bf-saved' }, 'Wird gespeichert …');
	}
	if (state === 'saved') {
		return h('span', { className: 'bf-saved' }, icon('saved'), 'Zwischengespeichert');
	}
	if (state === 'error') {
		return h('span', { className: 'bf-saved bf-saved--error' }, 'Speichern fehlgeschlagen');
	}
	return null;
}

/**
 * Runs a questionnaire. `onSave(answers, page)` stores a draft (optional, e.g. not in the demo),
 * `onSubmit(answers)` sends it and resolves `{ missing }` when answers are still required.
 */
export function Runner({ definition, initialAnswers = {}, initialPage = 0, informal, onSave, onSubmit, onDecline, onClose, sharedWith }) {
	const [answers, setAnswers] = useState(initialAnswers);
	const [step, setStep] = useState(definition.intro || definition.description ? 'intro' : 'page');
	const [saveState, setSaveState] = useState('idle');
	const [missing, setMissing] = useState(new Set());
	const [sending, setSending] = useState(false);
	const [error, setError] = useState(null);
	// The client never sees the counsellor's pages; their answers still steer the conditions.
	const shown = useMemo(() => visibility(definition, answers, { client: true }), [definition, answers]);
	// Numbered in the order the client sees them, since conditions leave questions out.
	const numbers = useMemo(
		() =>
			new Map(
				definition.numbered
					? shown.pages
							.flatMap((index) => definition.pages[index].questions)
							.filter((question) => isAnswerable(question) && shown.questions.has(question.id))
							.map((question, index) => [question.id, index + 1])
					: []
			),
		[definition, shown]
	);
	const [position, setPosition] = useState(() => Math.max(0, shown.pages.indexOf(initialPage)));
	const pageIndex = shown.pages[Math.min(position, shown.pages.length - 1)] ?? 0;
	const page = definition.pages[pageIndex];
	const timer = useRef(null);
	const top = useRef(null);
	const dirty = useRef(false);

	const scrollTop = () => top.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });

	useEffect(() => {
		if (!onSave || !dirty.current) {
			return undefined;
		}
		clearTimeout(timer.current);
		timer.current = setTimeout(() => {
			dirty.current = false;
			setSaveState('saving');
			onSave(answers, pageIndex).then(
				() => setSaveState('saved'),
				() => setSaveState('error')
			);
		}, SAVE_DELAY_MS);
		return () => clearTimeout(timer.current);
	}, [answers, pageIndex, onSave]);

	const change = (questionId, value) => {
		dirty.current = true;
		setAnswers((previous) => {
			const next = { ...previous };
			if (value === undefined) {
				delete next[questionId];
			} else {
				next[questionId] = value;
			}
			return next;
		});
		setMissing((previous) => {
			if (!previous.has(questionId)) {
				return previous;
			}
			const next = new Set(previous);
			next.delete(questionId);
			return next;
		});
	};

	const missingOnPage = () => {
		const ids = new Set(missingRequired(definition, cleanAnswers(definition, answers)));
		const invalid = page.questions.filter((question) => shown.questions.has(question.id) && isInvalid(question, answers[question.id]));
		return [...page.questions.filter((question) => ids.has(question.id)).map((question) => question.id), ...invalid.map((question) => question.id)];
	};

	const next = () => {
		const open = missingOnPage();
		if (open.length > 0) {
			setMissing(new Set(open));
			return;
		}
		setMissing(new Set());
		if (position >= shown.pages.length - 1) {
			setStep('review');
		} else {
			setPosition(position + 1);
		}
		dirty.current = true;
		scrollTop();
	};

	const back = () => {
		if (step === 'review') {
			setStep('page');
			setPosition(shown.pages.length - 1);
		} else if (position > 0) {
			setPosition(position - 1);
		} else if (definition.intro || definition.description) {
			setStep('intro');
		}
		scrollTop();
	};

	const submit = async () => {
		setSending(true);
		setError(null);
		clearTimeout(timer.current);
		try {
			const result = await onSubmit(cleanAnswers(definition, answers));
			if (result?.missing?.length) {
				const first = questionsOf(definition).find((question) => question.id === result.missing[0]);
				setMissing(new Set(result.missing));
				setStep('page');
				setPosition(Math.max(0, shown.pages.indexOf(first?.pageIndex ?? 0)));
				return;
			}
			setStep('done');
		} catch (problem) {
			setError(problem.message);
		} finally {
			setSending(false);
		}
	};

	const progress = step === 'review' || step === 'done' ? 100 : step === 'intro' ? 0 : Math.round((position / shown.pages.length) * 100);
	const counsellorNote = sharedWith
		? h(Notice, { title: 'Wer sieht die Antworten?' }, sharedWith)
		: null;

	let body;
	if (step === 'intro') {
		body = h(
			'div',
			{ className: 'bf-stack' },
			definition.description ? h('p', { className: 'bf-muted' }, definition.description) : null,
			definition.intro ? h('p', { className: 'bf-pre' }, definition.intro) : null,
			definition.privacyLink
				? h('p', null, h('a', { href: PRIVACY_PATH, target: '_blank', rel: 'noopener' }, 'Datenschutzerklärung'))
				: null,
			counsellorNote,
			h(
				'div',
				{ className: 'bf-nav' },
				onDecline ? h(Button, { kind: 'text', onClick: onDecline }, 'Nicht teilnehmen') : h('span'),
				h(Button, { iconName: 'next', onClick: () => setStep('page') }, Object.keys(answers).length ? 'Fortsetzen' : 'Starten')
			)
		);
	} else if (step === 'page') {
		body = h(
			'div',
			{ className: 'bf-stack' },
			h(
				'div',
				{ className: 'bf-row bf-row--between' },
				h('div', { className: 'bf-overline' }, `Seite ${position + 1} von ${shown.pages.length}`),
				h(SaveState, { state: saveState })
			),
			page.title ? h(Title, { level: 3 }, page.title) : null,
			missing.size > 0 ? h(Notice, { kind: 'error', title: tx(informal, 'Bitte beantworten Sie die markierten Fragen.', 'Bitte beantworte die markierten Fragen.') }) : null,
			page.questions
				.filter((question) => shown.questions.has(question.id))
				.map((question) =>
					h(Question, {
						key: question.id,
						question,
						shown: shown.questions,
						number: numbers.get(question.id),
						value: answers[question.id],
						onChange: (value) => change(question.id, value),
						answers,
						onDay: (day) => change(dayKey(question.id), day),
						onOther: (optionId, text) => change(otherKey(question.id, optionId), text || undefined),
						missing: missing.has(question.id)
					})
				),
			h(
				'div',
				{ className: 'bf-nav' },
				h(Button, { kind: 'outlined', iconName: 'back', onClick: back, disabled: position === 0 && !(definition.intro || definition.description) }, 'Zurück'),
				h(Button, { iconName: 'next', onClick: next }, position >= shown.pages.length - 1 ? 'Zur Übersicht' : 'Weiter')
			)
		);
	} else if (step === 'review') {
		body = h(
			'div',
			{ className: 'bf-stack' },
			h(Title, { level: 3 }, tx(informal, 'Ihre Antworten im Überblick', 'Deine Antworten im Überblick')),
			h('p', { className: 'bf-muted' }, tx(
				informal,
				'Bitte prüfen Sie Ihre Angaben. Nach dem Absenden können Sie sie nicht mehr ändern.',
				'Bitte prüfe deine Angaben. Nach dem Absenden kannst du sie nicht mehr ändern.'
			)),
			h(AnswerList, { definition, answers, client: true }),
			counsellorNote,
			error ? h(Notice, { kind: 'error', title: error }) : null,
			h(
				'div',
				{ className: 'bf-nav' },
				h(Button, { kind: 'outlined', iconName: 'back', onClick: back }, 'Zurück'),
				h(Button, { iconName: 'send', onClick: submit, disabled: sending }, sending ? 'Wird gesendet …' : 'Absenden')
			)
		);
	} else {
		body = h(
			'div',
			{ className: 'bf-stack' },
			h(Notice, { kind: 'success', title: 'Vielen Dank!' }, tx(informal, 'Ihre Antworten wurden gesendet.', 'Deine Antworten wurden gesendet.')),
			closingText(definition, answers) ? h('p', { className: 'bf-pre' }, closingText(definition, answers)) : null,
			onClose ? h('div', { className: 'bf-row' }, h(Button, { kind: 'outlined', iconName: 'back', onClick: onClose }, 'Zur Übersicht')) : null
		);
	}

	const card = h(
		Card,
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', { className: 'bf-grow' }, h(Title, null, definition.title)),
			onClose && step !== 'done' ? h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht') : null
		),
		h('div', { className: 'bf-progress', role: 'progressbar', 'aria-valuenow': progress, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', { style: { width: `${progress}%` } })),
		body
	);
	return h('div', { ref: top }, card);
}

/**
 * A questionnaire to try out, nothing is stored. When the counsellor fills in pages at the release,
 * these come first, since the client's questions depend on them.
 */
export function PreviewRunner({ definition, informal, onClose }) {
	const [given, setGiven] = useState({});
	const [started, setStarted] = useState(!hasCounsellorPart(definition));
	const [missing, setMissing] = useState(new Set());
	if (started) {
		return h(Runner, { definition, initialAnswers: given, informal, onSubmit: async () => ({}), onClose });
	}
	const form = counsellorPart(definition);
	const start = () => {
		const open = missingRequired(form, given);
		setMissing(new Set(open));
		setStarted(open.length === 0);
	};
	const change = (key, value) =>
		setGiven((previous) => {
			const { [key]: _, ...rest } = previous;
			return value === undefined ? rest : { ...rest, [key]: value };
		});
	return h(
		Card,
		{ className: 'bf-stack' },
		h(Title, { level: 3 }, 'Angaben bei der Freigabe'),
		h('p', { className: 'bf-small bf-muted' }, 'Von diesen Angaben hängt ab, welche Fragen die ratsuchende Person bekommt. Sie selbst sieht diesen Schritt nicht.'),
		h(QuestionForm, { definition: form, answers: given, onChange: change, missing }),
		h('div', { className: 'bf-row' }, h(Button, { iconName: 'next', onClick: start }, 'Vorschau starten'))
	);
}
