// Filling in a questionnaire page by page: conditions, back and next, saving drafts on the way,
// a review before sending. Also the read-only list of answers.
import { cleanAnswers, formatAnswer, isAnswerable, missingRequired, otherKey, questionsOf, visibility } from './survey.mjs';
import { Button, Card, Fragment, Notice, Title, cx, h, icon, tx, useEffect, useMemo, useRef, useState } from './common.js';

const SAVE_DELAY_MS = 800;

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

function Choices({ question, value, onChange, disabled, multiple, answers, onOther }) {
	const selected = multiple ? (Array.isArray(value) ? value : []) : value;
	const name = `bf-${question.id}`;
	return h(
		'div',
		{ className: 'bf-choices', role: multiple ? 'group' : 'radiogroup', 'aria-labelledby': `${name}-label` },
		question.options.map((option) => {
			const checked = multiple ? selected.includes(option.id) : selected === option.id;
			return h(
				Fragment,
				{ key: option.id },
				h(
					'label',
					{ className: cx('bf-choice', checked && 'bf-choice--checked') },
					h('input', {
						type: multiple ? 'checkbox' : 'radio',
						name,
						checked,
						disabled,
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
function Matrix({ question, value, onChange, disabled }) {
	const given = value && typeof value === 'object' ? value : {};
	return h(
		'div',
		{ className: 'bf-matrix' },
		question.rows.map((row) =>
			h(
				'div',
				{ key: row.id, className: 'bf-matrix__row', role: 'radiogroup', 'aria-label': row.label },
				h('div', { className: 'bf-matrix__label' }, row.label),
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
								onChange: () => onChange({ ...given, [row.id]: option.id })
							}),
							h('span', null, option.label)
						);
					})
				)
			)
		)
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

export function QuestionInput({ question, value, onChange, disabled, answers, onOther }) {
	const id = `bf-${question.id}`;
	switch (question.type) {
		case 'text':
			return h('input', { id, className: 'bf-input', value: value ?? '', disabled, maxLength: 300, onChange: (e) => onChange(e.target.value) });
		case 'textarea':
			return h('textarea', { id, className: 'bf-textarea', value: value ?? '', disabled, maxLength: 10000, onChange: (e) => onChange(e.target.value) });
		case 'single':
			return h(Choices, { question, value, onChange, disabled, answers, onOther });
		case 'multi':
			return h(Choices, { question, value, onChange, disabled, multiple: true, answers, onOther });
		case 'matrix':
			return h(Matrix, { question, value, onChange, disabled });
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
			return h('input', {
				id,
				type: 'number',
				inputMode: 'decimal',
				className: 'bf-input bf-input--short',
				value: value ?? '',
				min: question.min ?? undefined,
				max: question.max ?? undefined,
				disabled,
				onChange: (e) => onChange(e.target.value === '' ? undefined : e.target.value)
			});
		case 'date':
			return h('input', { id, type: 'date', className: 'bf-input bf-input--short', value: value ?? '', disabled, onChange: (e) => onChange(e.target.value || undefined) });
		default:
			return null;
	}
}

const rangeHint = (question) => {
	if (question.type !== 'number' || (question.min === null && question.max === null)) {
		return null;
	}
	if (question.min !== null && question.max !== null) {
		return `Zahl von ${question.min} bis ${question.max}`;
	}
	return question.min !== null ? `Zahl ab ${question.min}` : `Zahl bis ${question.max}`;
};

/**
 * Whether a raw value is usable; a number outside its range counts as not answered. The question is
 * checked on its own, so without its condition (the question that condition refers to is not there).
 */
const isInvalid = (question, value) =>
	value !== undefined &&
	value !== '' &&
	isAnswerable(question) &&
	cleanAnswers({ pages: [{ questions: [{ ...question, showIf: undefined }] }] }, { [question.id]: value })[question.id] === undefined;

function Question({ question, value, onChange, disabled, missing, answers, onOther }) {
	const invalid = isInvalid(question, value);
	if (question.type === 'info') {
		return h(
			'div',
			{ className: 'bf-question' },
			h('div', { className: 'bf-question__label' }, question.label),
			question.help ? h('div', { className: 'bf-question__help' }, question.help) : null
		);
	}
	const labelId = `bf-${question.id}-label`;
	const hint = rangeHint(question);
	return h(
		'div',
		{ className: cx('bf-question', (missing || invalid) && 'bf-question--missing') },
		h(
			['single', 'multi', 'matrix'].includes(question.type) ? 'div' : 'label',
			{ id: labelId, className: 'bf-question__label', htmlFor: `bf-${question.id}` },
			question.label,
			question.required ? h('span', { className: 'bf-required', 'aria-label': 'Pflichtfrage' }, '*') : null
		),
		question.help ? h('div', { className: 'bf-question__help' }, question.help) : null,
		question.type === 'multi' ? h('div', { className: 'bf-question__help' }, 'Mehrere Antworten möglich') : null,
		hint ? h('div', { className: 'bf-question__help' }, hint) : null,
		h(QuestionInput, { question, value, onChange, disabled, answers, onOther }),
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
					value: answers[question.id],
					onChange: (value) => onChange(question.id, value),
					answers,
					disabled,
					onOther: (optionId, text) => onChange(otherKey(question.id, optionId), text || undefined),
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
						if (question.type === 'matrix') {
							return h(
								Fragment,
								{ key: question.id },
								h('dt', null, question.label),
								h(
									'dd',
									null,
									h(
										'ul',
										{ className: 'bf-answers__rows' },
										question.rows.map((row) => {
											const chosen = question.options.find((option) => option.id === clean[question.id]?.[row.id]);
											return h('li', { key: row.id }, `${row.label}: `, chosen ? chosen.label : h('span', { className: 'bf-empty' }, emptyText));
										})
									)
								)
							);
						}
						const text = formatAnswer(question, clean[question.id], clean);
						return h(
							Fragment,
							{ key: question.id },
							h('dt', null, question.label),
							h('dd', { className: text ? undefined : 'bf-empty' }, text || emptyText)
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
						value: answers[question.id],
						onChange: (value) => change(question.id, value),
						answers,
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
			definition.outro ? h('p', { className: 'bf-pre' }, definition.outro) : null,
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
