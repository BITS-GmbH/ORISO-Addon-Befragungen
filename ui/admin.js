// Administration in ORISO-Admin (admin.page), for global admins: questionnaires counsellors can
// release, evaluations for groups of users, results and CSV export.
import { QUESTION_TYPES, emptyDefinition, questionsOf } from './survey.mjs';
import { Runner } from './runner.js';
import {
	Button,
	Fragment,
	IconButton,
	Loading,
	Notice,
	cx,
	formatDate,
	h,
	newId,
	requestJson,
	tell,
	useJson,
	useMemo,
	useState
} from './common.js';

const KIND_LABEL = { instrument: 'Fragebögen für die Beratung', evaluation: 'Evaluationen' };

const statusOf = (item, now = Date.now()) => {
	if (item.status === 'draft') {
		return { key: 'draft', label: 'Entwurf' };
	}
	if (item.status === 'closed') {
		return { key: 'closed', label: 'Beendet' };
	}
	if (item.kind === 'evaluation') {
		if (item.startsAt && Date.parse(item.startsAt) > now) {
			return { key: 'draft', label: 'Geplant' };
		}
		if (item.endsAt && Date.parse(item.endsAt) < now) {
			return { key: 'closed', label: 'Abgelaufen' };
		}
		return { key: 'active', label: 'Läuft' };
	}
	return { key: 'active', label: 'Aktiv' };
};

const toDateInput = (iso) => {
	if (!iso) {
		return '';
	}
	const date = new Date(iso);
	const pad = (n) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Start of the day for a start date, end of the day for an end date, in the admin's time zone. */
const fromDateInput = (value, end) => (value ? new Date(`${value}T${end ? '23:59:59' : '00:00:00'}`).toISOString() : null);

const listInput = (values) => (values ?? []).join(', ');
const parseList = (text) =>
	text
		.split(/[\s,;]+/)
		.map((part) => part.trim())
		.filter(Boolean);

const download = async (api, path, fallbackName) => {
	const response = await api(path);
	if (!response.ok) {
		throw new Error(`Export fehlgeschlagen (HTTP ${response.status})`);
	}
	const blob = await response.blob();
	const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? fallbackName;
	const url = URL.createObjectURL(blob);
	const link = Object.assign(document.createElement('a'), { href: url, download: name });
	document.body.append(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// ---------------------------------------------------------------------------------------------
// List

function Overview({ api, notify, onEdit, onCreate, onResults }) {
	const [state] = useJson(api, '/admin/questionnaires');
	const [kind, setKind] = useState('instrument');
	if (state.loading) {
		return h(Loading);
	}
	if (!state.data) {
		return h(Notice, { kind: 'error' }, state.error === 'HTTP 403' ? 'Die Befragungen verwalten nur globale Admins.' : 'Die Befragungen konnten nicht geladen werden.');
	}
	const items = state.data.questionnaires.filter((item) => item.kind === kind);
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', null, h('h2', { className: 'bf-title' }, 'Befragungen'), h('p', { className: 'bf-muted' }, kind === 'instrument'
				? 'Fragebögen, die Beratende ihren Ratsuchenden freigeben können.'
				: 'Befragungen in einem Zeitraum an Ratsuchende und/oder Beratende.')),
			h(Button, { iconName: 'add', onClick: () => onCreate(kind) }, kind === 'instrument' ? 'Neuer Fragebogen' : 'Neue Evaluation')
		),
		h(
			'div',
			{ className: 'bf-tabs', role: 'tablist' },
			Object.entries(KIND_LABEL).map(([key, label]) =>
				h('button', { key, type: 'button', role: 'tab', className: 'bf-tab', 'aria-selected': kind === key, onClick: () => setKind(key) }, label)
			)
		),
		items.length === 0
			? h(Notice, null, kind === 'instrument' ? 'Noch keine Fragebögen.' : 'Noch keine Evaluationen.')
			: h(
					'table',
					{ className: 'bf-table' },
					h(
						'thead',
						null,
						h(
							'tr',
							null,
							h('th', null, 'Titel'),
							h('th', null, 'Status'),
							kind === 'evaluation' ? h('th', null, 'Zeitraum') : h('th', null, 'Freigaben'),
							h('th', null, 'Ausgefüllt'),
							h('th', null, 'Begonnen'),
							h('th', null, '')
						)
					),
					h(
						'tbody',
						null,
						items.map((item) => {
							const status = statusOf(item);
							return h(
								'tr',
								{ key: item.id },
								h('td', null, h('div', { className: 'bf-item__title' }, item.title), item.revision > 1 ? h('div', { className: 'bf-small bf-muted' }, `Version ${item.revision}`) : null),
								h('td', null, h('span', { className: cx('bf-chip', `bf-chip--${status.key}`) }, status.label)),
								kind === 'evaluation'
									? h('td', { className: 'bf-small' }, item.startsAt || item.endsAt ? `${formatDate(item.startsAt) || 'offen'} – ${formatDate(item.endsAt) || 'offen'}` : 'ohne Zeitraum')
									: h('td', { className: 'bf-num' }, item.counts.released),
								h('td', { className: 'bf-num' }, item.counts.submitted),
								h('td', { className: 'bf-num' }, item.counts.inProgress),
								h(
									'td',
									null,
									h(
										'div',
										{ className: 'bf-row bf-row--end' },
										h(IconButton, { iconName: 'edit', label: 'Bearbeiten', onClick: () => onEdit(item.id) }),
										h(IconButton, { iconName: 'chart', label: 'Ergebnisse', onClick: () => onResults(item.id) }),
										h(IconButton, {
											iconName: 'download',
											label: 'Antworten als CSV exportieren',
											disabled: item.counts.submitted === 0,
											onClick: () => download(api, `/admin/questionnaires/${item.id}/export`, 'befragung.csv').catch((error) => tell(notify, 'error', error.message))
										})
									)
								)
							);
						})
					)
				)
	);
}

// ---------------------------------------------------------------------------------------------
// Editor

const newQuestion = (type = 'single') => ({
	id: newId(),
	type,
	label: '',
	help: '',
	required: false,
	...(QUESTION_TYPES[type].choice ? { options: [{ id: newId(), label: '' }, { id: newId(), label: '' }] } : {}),
	...(type === 'number' ? { min: null, max: null } : {})
});

const move = (list, index, delta) => {
	const target = index + delta;
	if (target < 0 || target >= list.length) {
		return list;
	}
	const copy = [...list];
	[copy[index], copy[target]] = [copy[target], copy[index]];
	return copy;
};

function Field({ label, hint, children }) {
	return h('label', { className: 'bf-field' }, h('span', null, label), children, hint ? h('small', null, hint) : null);
}

function ConditionEditor({ value, candidates, onChange }) {
	if (candidates.length === 0) {
		return null;
	}
	if (!value) {
		return h(Button, { kind: 'text', onClick: () => onChange({ question: candidates[0].id, anyOf: [] }) }, 'Nur anzeigen, wenn …');
	}
	const target = candidates.find((candidate) => candidate.id === value.question) ?? candidates[0];
	return h(
		'div',
		{ className: 'bf-condition bf-stack bf-stack--tight' },
		h(
			'div',
			{ className: 'bf-row' },
			h('span', { className: 'bf-small' }, 'Nur anzeigen, wenn bei'),
			h(
				'select',
				{ className: 'bf-select bf-grow', value: target.id, onChange: (e) => onChange({ question: e.target.value, anyOf: [] }) },
				candidates.map((candidate) => h('option', { key: candidate.id, value: candidate.id }, candidate.label || '(ohne Fragetext)'))
			),
			h(IconButton, { iconName: 'close', label: 'Bedingung entfernen', onClick: () => onChange(null) })
		),
		h('span', { className: 'bf-small' }, 'eine dieser Antworten gewählt wurde:'),
		h(
			'div',
			{ className: 'bf-row' },
			target.options.map((option) =>
				h(
					'label',
					{ key: option.id, className: 'bf-check' },
					h('input', {
						type: 'checkbox',
						checked: value.anyOf.includes(option.id),
						onChange: (e) =>
							onChange({
								question: target.id,
								anyOf: e.target.checked ? [...value.anyOf, option.id] : value.anyOf.filter((id) => id !== option.id)
							})
					}),
					option.label || '(leer)'
				)
			)
		)
	);
}

function QuestionEditor({ question, index, count, candidates, onChange, onMove, onDelete }) {
	const set = (patch) => onChange({ ...question, ...patch });
	const type = QUESTION_TYPES[question.type];
	const changeType = (next) => {
		const fresh = newQuestion(next);
		set({
			type: next,
			options: QUESTION_TYPES[next].choice ? (question.options?.length ? question.options : fresh.options) : undefined,
			min: next === 'number' ? (question.min ?? null) : undefined,
			max: next === 'number' ? (question.max ?? null) : undefined,
			required: QUESTION_TYPES[next].answer ? question.required : false
		});
	};
	const options = question.options ?? [];
	return h(
		'div',
		{ className: 'bf-q-card bf-stack bf-stack--tight' },
		h(
			'div',
			{ className: 'bf-q-card__head' },
			h('span', { className: 'bf-overline' }, `Frage ${index + 1}`),
			h(IconButton, { iconName: 'up', label: 'Nach oben', disabled: index === 0, onClick: () => onMove(-1) }),
			h(IconButton, { iconName: 'down', label: 'Nach unten', disabled: index === count - 1, onClick: () => onMove(1) }),
			h(IconButton, { iconName: 'delete', label: 'Frage löschen', onClick: onDelete })
		),
		h(
			'div',
			{ className: 'bf-grid' },
			h(
				Field,
				{ label: 'Fragetyp' },
				h(
					'select',
					{ className: 'bf-select', value: question.type, onChange: (e) => changeType(e.target.value) },
					Object.entries(QUESTION_TYPES).map(([key, definition]) => h('option', { key, value: key }, definition.label))
				)
			),
			type.answer
				? h(
						'label',
						{ className: 'bf-check', style: { alignSelf: 'end', paddingBottom: '10px' } },
						h('input', { type: 'checkbox', checked: question.required, onChange: (e) => set({ required: e.target.checked }) }),
						'Pflichtfrage'
					)
				: null
		),
		h(Field, { label: question.type === 'info' ? 'Überschrift' : 'Fragetext' }, h('input', { className: 'bf-input', value: question.label, maxLength: 1000, onChange: (e) => set({ label: e.target.value }) })),
		h(Field, { label: question.type === 'info' ? 'Text' : 'Hilfetext (optional)' }, h('textarea', { className: 'bf-textarea', style: { minHeight: '60px' }, value: question.help, maxLength: 2000, onChange: (e) => set({ help: e.target.value }) })),
		type.choice
			? h(
					'div',
					{ className: 'bf-stack bf-stack--tight' },
					h('span', { className: 'bf-small', style: { fontWeight: 600 } }, 'Antwortoptionen'),
					options.map((option, optionIndex) =>
						h(
							'div',
							{ key: option.id, className: 'bf-option-row' },
							h('input', {
								className: 'bf-input',
								value: option.label,
								placeholder: `Option ${optionIndex + 1}`,
								maxLength: 300,
								onChange: (e) => set({ options: options.map((o) => (o.id === option.id ? { ...o, label: e.target.value } : o)) })
							}),
							h(IconButton, { iconName: 'up', label: 'Nach oben', disabled: optionIndex === 0, onClick: () => set({ options: move(options, optionIndex, -1) }) }),
							h(IconButton, { iconName: 'down', label: 'Nach unten', disabled: optionIndex === options.length - 1, onClick: () => set({ options: move(options, optionIndex, 1) }) }),
							h(IconButton, { iconName: 'delete', label: 'Option löschen', disabled: options.length <= 2, onClick: () => set({ options: options.filter((o) => o.id !== option.id) }) })
						)
					),
					h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => set({ options: [...options, { id: newId(), label: '' }] }) }, 'Option hinzufügen'))
				)
			: null,
		question.type === 'number'
			? h(
					'div',
					{ className: 'bf-grid' },
					h(Field, { label: 'Kleinster Wert (optional)' }, h('input', { type: 'number', className: 'bf-input', value: question.min ?? '', onChange: (e) => set({ min: e.target.value === '' ? null : Number(e.target.value) }) })),
					h(Field, { label: 'Größter Wert (optional)' }, h('input', { type: 'number', className: 'bf-input', value: question.max ?? '', onChange: (e) => set({ max: e.target.value === '' ? null : Number(e.target.value) }) }))
				)
			: null,
		h(ConditionEditor, { value: question.showIf, candidates, onChange: (showIf) => set({ showIf: showIf ?? undefined }) })
	);
}

function DefinitionEditor({ definition, onChange }) {
	const set = (patch) => onChange({ ...definition, ...patch });
	const setPage = (pageIndex, page) => set({ pages: definition.pages.map((p, i) => (i === pageIndex ? page : p)) });
	const choiceQuestions = questionsOf(definition).filter((question) => QUESTION_TYPES[question.type]?.choice);
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-card bf-stack' },
			h(Field, { label: 'Titel' }, h('input', { className: 'bf-input', value: definition.title, maxLength: 200, onChange: (e) => set({ title: e.target.value }) })),
			h(Field, { label: 'Kurzbeschreibung', hint: 'Steht in der Liste und auf der Startseite des Fragebogens.' }, h('textarea', { className: 'bf-textarea', style: { minHeight: '60px' }, value: definition.description, maxLength: 1000, onChange: (e) => set({ description: e.target.value }) })),
			h(Field, { label: 'Einleitung (optional)', hint: 'Längerer Text vor der ersten Frage.' }, h('textarea', { className: 'bf-textarea', value: definition.intro, maxLength: 3000, onChange: (e) => set({ intro: e.target.value }) }))
		),
		definition.pages.map((page, pageIndex) => {
			const before = choiceQuestions.filter((question) => question.pageIndex < pageIndex);
			return h(
				'div',
				{ key: page.id, className: 'bf-card bf-page-card bf-stack' },
				h(
					'div',
					{ className: 'bf-q-card__head' },
					h('span', { className: 'bf-subtitle', style: { flex: '1 1 auto' } }, `Seite ${pageIndex + 1}`),
					h(IconButton, { iconName: 'up', label: 'Seite nach oben', disabled: pageIndex === 0, onClick: () => set({ pages: move(definition.pages, pageIndex, -1) }) }),
					h(IconButton, { iconName: 'down', label: 'Seite nach unten', disabled: pageIndex === definition.pages.length - 1, onClick: () => set({ pages: move(definition.pages, pageIndex, 1) }) }),
					h(IconButton, { iconName: 'delete', label: 'Seite löschen', disabled: definition.pages.length <= 1, onClick: () => set({ pages: definition.pages.filter((p) => p.id !== page.id) }) })
				),
				h(Field, { label: 'Überschrift der Seite (optional)' }, h('input', { className: 'bf-input', value: page.title, maxLength: 1000, onChange: (e) => setPage(pageIndex, { ...page, title: e.target.value }) })),
				h(ConditionEditor, { value: page.showIf, candidates: before, onChange: (showIf) => setPage(pageIndex, { ...page, showIf: showIf ?? undefined }) }),
				page.questions.map((question, questionIndex) => {
					const candidates = [
						...before,
						...page.questions.slice(0, questionIndex).filter((q) => QUESTION_TYPES[q.type]?.choice)
					];
					return h(QuestionEditor, {
						key: question.id,
						question,
						index: questionIndex,
						count: page.questions.length,
						candidates,
						onChange: (next) => setPage(pageIndex, { ...page, questions: page.questions.map((q) => (q.id === question.id ? next : q)) }),
						onMove: (delta) => setPage(pageIndex, { ...page, questions: move(page.questions, questionIndex, delta) }),
						onDelete: () => setPage(pageIndex, { ...page, questions: page.questions.filter((q) => q.id !== question.id) })
					});
				}),
				h('div', null, h(Button, { kind: 'outlined', iconName: 'add', onClick: () => setPage(pageIndex, { ...page, questions: [...page.questions, newQuestion()] }) }, 'Frage hinzufügen'))
			);
		}),
		h('div', null, h(Button, { kind: 'outlined', iconName: 'add', onClick: () => set({ pages: [...definition.pages, { id: newId(), title: '', questions: [] }] }) }, 'Seite hinzufügen'))
	);
}

function AudienceEditor({ value, onChange }) {
	const [tenantText, setTenantText] = useState(listInput(value.audience.tenantIds));
	const [agencyText, setAgencyText] = useState(listInput(value.audience.agencyIds));
	const [postcodeText, setPostcodeText] = useState(listInput(value.audience.postcodes));
	const audience = value.audience;
	const setAudience = (patch) => onChange({ ...value, audience: { ...audience, ...patch } });
	const toggleRole = (role, on) => setAudience({ roles: on ? [...new Set([...(audience.roles ?? []), role])] : (audience.roles ?? []).filter((r) => r !== role) });
	return h(
		'div',
		{ className: 'bf-card bf-stack' },
		h('h3', { className: 'bf-subtitle' }, 'Zielgruppe und Zeitraum'),
		h(
			'div',
			{ className: 'bf-row' },
			h('span', { style: { fontWeight: 600, fontSize: '14px' } }, 'Befragt werden:'),
			[['asker', 'Ratsuchende'], ['consultant', 'Beratende']].map(([role, label]) =>
				h('label', { key: role, className: 'bf-check' }, h('input', { type: 'checkbox', checked: (audience.roles ?? []).includes(role), onChange: (e) => toggleRole(role, e.target.checked) }), label)
			)
		),
		h(
			'div',
			{ className: 'bf-grid' },
			h(Field, { label: 'Beginn', hint: 'Leer: sofort nach dem Veröffentlichen' }, h('input', { type: 'date', className: 'bf-input', value: toDateInput(value.startsAt), onChange: (e) => onChange({ ...value, startsAt: fromDateInput(e.target.value, false) }) })),
			h(Field, { label: 'Ende', hint: 'Leer: bis zum Beenden' }, h('input', { type: 'date', className: 'bf-input', value: toDateInput(value.endsAt), onChange: (e) => onChange({ ...value, endsAt: fromDateInput(e.target.value, true) }) }))
		),
		h('div', { className: 'bf-overline' }, 'Filter (optional)'),
		h(
			'div',
			{ className: 'bf-grid' },
			h(Field, { label: 'Nur diese Träger (IDs)', hint: 'Mehrere mit Komma trennen. Leer: alle.' }, h('input', { className: 'bf-input', value: tenantText, onChange: (e) => { setTenantText(e.target.value); setAudience({ tenantIds: parseList(e.target.value).map(Number).filter(Number.isInteger) }); } })),
			h(Field, { label: 'Nur diese Beratungsstellen (IDs)', hint: 'Leer: alle.' }, h('input', { className: 'bf-input', value: agencyText, onChange: (e) => { setAgencyText(e.target.value); setAudience({ agencyIds: parseList(e.target.value).map(Number).filter(Number.isInteger) }); } })),
			h(Field, { label: 'Nur Postleitzahlen beginnend mit', hint: 'z. B. 80, 81. Greift erst, wenn ORISO Registrierungsdaten an Add-ons gibt; bis dahin erreicht ein PLZ-Filter niemanden.' }, h('input', { className: 'bf-input', value: postcodeText, onChange: (e) => { setPostcodeText(e.target.value); setAudience({ postcodes: parseList(e.target.value).filter((p) => /^\d{1,5}$/.test(p)) }); } }))
		)
	);
}

function Editor({ api, notify, id, kind: newKind, onClose, onSaved }) {
	const [loaded] = useJson(api, id ? `/admin/questionnaires/${id}` : '/admin/questionnaires');
	const [draft, setDraft] = useState(null);
	const [meta, setMeta] = useState(null);
	const [problems, setProblems] = useState([]);
	const [busy, setBusy] = useState(false);
	const [preview, setPreview] = useState(false);

	if (!draft && !loaded.loading) {
		if (id && loaded.data?.definition) {
			const data = loaded.data;
			setMeta(data);
			setDraft({ definition: data.definition, audience: data.audience ?? {}, startsAt: data.startsAt, endsAt: data.endsAt });
			setProblems(data.problems ?? []);
		} else if (!id) {
			setMeta({ kind: newKind, status: 'draft', used: false });
			setDraft({ definition: emptyDefinition(newId), audience: { roles: newKind === 'evaluation' ? ['asker'] : [] }, startsAt: null, endsAt: null });
		}
	}
	if (!draft) {
		return loaded.loading ? h(Loading) : h(Notice, { kind: 'error' }, 'Der Fragebogen konnte nicht geladen werden.');
	}
	const kind = meta.kind;
	const body = () => ({ kind, definition: draft.definition, audience: draft.audience, startsAt: draft.startsAt, endsAt: draft.endsAt });

	const save = async () => {
		setBusy(true);
		try {
			const saved = meta.id
				? await requestJson(api, `/admin/questionnaires/${meta.id}`, 'PUT', body())
				: await requestJson(api, '/admin/questionnaires', 'POST', body());
			setMeta(saved);
			setDraft({ definition: saved.definition, audience: saved.audience ?? {}, startsAt: saved.startsAt, endsAt: saved.endsAt });
			setProblems(saved.problems ?? []);
			tell(notify, 'success', 'Gespeichert');
			onSaved?.(saved.id);
			return saved;
		} catch (error) {
			setProblems(error.body?.problems ?? [error.message]);
			tell(notify, 'error', 'Nicht gespeichert');
			return null;
		} finally {
			setBusy(false);
		}
	};

	const setStatus = async (status) => {
		const saved = await save();
		if (!saved) {
			return;
		}
		setBusy(true);
		try {
			const updated = await requestJson(api, `/admin/questionnaires/${saved.id}/status`, 'POST', { status });
			setMeta(updated);
			setProblems(updated.problems ?? []);
			tell(notify, 'success', status === 'active' ? 'Veröffentlicht' : 'Beendet');
		} catch (error) {
			setProblems(error.body?.problems ?? [error.message]);
		} finally {
			setBusy(false);
		}
	};

	const remove = async () => {
		setBusy(true);
		try {
			await api(`/admin/questionnaires/${meta.id}`, { method: 'DELETE' }).then((response) => {
				if (!response.ok) {
					throw new Error('Löschen nicht möglich: es gibt schon Freigaben oder Antworten.');
				}
			});
			tell(notify, 'success', 'Gelöscht');
			onClose();
		} catch (error) {
			tell(notify, 'error', error.message);
		} finally {
			setBusy(false);
		}
	};

	if (preview) {
		return h(
			'div',
			{ className: 'bf-demo' },
			h('div', { className: 'bf-demo__label' }, h('span', null, 'Vorschau – es wird nichts gespeichert.'), h(Button, { kind: 'outlined', onClick: () => setPreview(false) }, 'Zurück zum Editor')),
			h(Runner, { definition: draft.definition, onSubmit: async () => ({}), onClose: () => setPreview(false) })
		);
	}

	const status = meta.id ? statusOf({ ...meta, kind }) : { key: 'draft', label: 'Neu' };
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h(
				'div',
				{ className: 'bf-grow' },
				h('div', { className: 'bf-overline' }, kind === 'instrument' ? 'Fragebogen für die Beratung' : 'Evaluation'),
				h('div', { className: 'bf-row' }, h('h2', { className: 'bf-title' }, draft.definition.title || 'Ohne Titel'), h('span', { className: cx('bf-chip', `bf-chip--${status.key}`) }, status.label))
			),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		meta.used
			? h(Notice, { kind: 'warning' }, 'Dieser Fragebogen wurde schon verteilt. Änderungen gelten für neue Teilnahmen; wer schon begonnen hat, behält die bisherigen Fragen. Antwortoptionen und Fragen besser ergänzen als umdeuten.')
			: null,
		problems.length > 0
			? h(Notice, { kind: meta.status === 'draft' ? 'warning' : 'error' }, meta.status === 'draft' ? 'Vor dem Veröffentlichen noch zu klären:' : 'Nicht gespeichert:', h('ul', null, problems.map((problem) => h('li', { key: problem }, problem))))
			: null,
		kind === 'evaluation' ? h(AudienceEditor, { key: meta.id ?? 'new', value: draft, onChange: setDraft }) : null,
		h(DefinitionEditor, { definition: draft.definition, onChange: (definition) => setDraft({ ...draft, definition }) }),
		h(
			'div',
			{ className: 'bf-card bf-card--tinted bf-row bf-row--between' },
			h(
				'div',
				{ className: 'bf-row' },
				meta.id && !meta.used ? h(Button, { kind: 'danger', iconName: 'delete', disabled: busy, onClick: remove }, 'Löschen') : null,
				h(Button, { kind: 'text', iconName: 'eye', onClick: () => setPreview(true) }, 'Vorschau')
			),
			h(
				'div',
				{ className: 'bf-row' },
				h(Button, { kind: 'outlined', disabled: busy, onClick: save }, 'Speichern'),
				meta.status !== 'active'
					? h(Button, { iconName: 'check', disabled: busy, onClick: () => setStatus('active') }, meta.status === 'closed' ? 'Wieder öffnen' : 'Veröffentlichen')
					: h(Button, { kind: 'danger', disabled: busy, onClick: () => setStatus('closed') }, kind === 'instrument' ? 'Nicht mehr anbieten' : 'Befragung beenden')
			)
		)
	);
}

// ---------------------------------------------------------------------------------------------
// Results

function Results({ api, notify, id, onClose, onEdit }) {
	const [state] = useJson(api, `/admin/questionnaires/${id}/results`);
	if (state.loading) {
		return h(Loading);
	}
	if (!state.data) {
		return h(Notice, { kind: 'error' }, 'Die Ergebnisse konnten nicht geladen werden.');
	}
	const data = state.data;
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', { className: 'bf-grow' }, h('div', { className: 'bf-overline' }, 'Ergebnisse'), h('h2', { className: 'bf-title' }, data.title)),
			h(Button, { kind: 'text', iconName: 'edit', onClick: onEdit }, 'Bearbeiten'),
			h(Button, {
				kind: 'outlined',
				iconName: 'download',
				disabled: data.submitted === 0,
				onClick: () => download(api, `/admin/questionnaires/${id}/export`, 'befragung.csv').catch((error) => tell(notify, 'error', error.message))
			}, 'CSV exportieren'),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		h(
			'div',
			{ className: 'bf-card bf-row' },
			h('span', null, h('b', null, data.submitted), ' ausgefüllt'),
			data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.inProgress), ' begonnen')) : null,
			data.kind === 'instrument' && data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.released), ' freigegeben')) : null,
			data.kind === 'evaluation' && data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.declined), ' nicht teilgenommen')) : null
		),
		data.submitted === 0
			? h(Notice, null, 'Noch keine ausgefüllten Fragebögen.')
			: data.questions.map((question) =>
					h(
						'div',
						{ key: question.id, className: 'bf-card bf-stack bf-stack--tight' },
						h('div', { className: 'bf-subtitle' }, question.label),
						h('div', { className: 'bf-small bf-muted' }, `${question.answered} von ${data.submitted} beantwortet`),
						question.options
							? h(
									'div',
									{ className: 'bf-bars' },
									question.options.map((option) => {
										const share = question.answered ? Math.round((option.count / question.answered) * 100) : 0;
										return h(
											'div',
											{ key: option.id, className: 'bf-bar' },
											h('span', null, option.label),
											h('span', { className: 'bf-bar__track' }, h('span', { className: 'bf-bar__fill', style: { width: `${share}%` } })),
											h('span', { className: 'bf-bar__value' }, `${option.count} (${share} %)`)
										);
									})
								)
							: null,
						question.type === 'number' && question.answered
							? h('div', { className: 'bf-row' }, `Minimum ${question.min}`, h('span', { className: 'bf-muted' }, '·'), `Mittelwert ${question.mean}`, h('span', { className: 'bf-muted' }, '·'), `Maximum ${question.max}`)
							: null,
						question.texts?.length ? h('ul', { className: 'bf-texts' }, question.texts.map((text, i) => h('li', { key: i }, text))) : null
					)
				)
	);
}

export function AdminView({ api, notify }) {
	const [view, setView] = useState({ type: 'list' });
	const [version, setVersion] = useState(0);
	const toList = () => {
		setView({ type: 'list' });
		setVersion(version + 1);
	};
	if (view.type === 'edit') {
		// The key stays when a new questionnaire gets its id, so saving does not remount the editor.
		return h(Editor, { key: view.key, api, notify, id: view.id, kind: view.kind, onClose: toList, onSaved: (id) => setView((v) => ({ ...v, id })) });
	}
	if (view.type === 'results') {
		return h(Results, { api, notify, id: view.id, onClose: toList, onEdit: () => setView({ type: 'edit', id: view.id, key: view.id }) });
	}
	return h(Overview, {
		key: version,
		api,
		notify,
		onCreate: (kind) => setView({ type: 'edit', id: null, kind, key: newId() }),
		onEdit: (id) => setView({ type: 'edit', id, key: id }),
		onResults: (id) => setView({ type: 'results', id })
	});
}
