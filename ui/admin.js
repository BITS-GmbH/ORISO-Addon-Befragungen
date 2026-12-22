// Administration in ORISO-Admin (admin.page, admin.navigation). Global admins: questionnaires
// counsellors can release, evaluations for groups of users, results and CSV export. Träger admins:
// evaluations for their own Träger, with results and export; the server decides who sees what.
import { LIMITS, MISSING_KINDS, OPERATORS, QUESTION_TYPES, PREFILLS, canBeCondition, conditionsOf, emptyDefinition, isAny, questionsOf } from './survey.mjs';
import { PreviewRunner } from './runner.js';
import { CRITERIA } from './criteria.mjs';
import {
	Button,
	Fragment,
	IconButton,
	InfoTip,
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

/** Names may hold spaces, so only commas, semicolons and line breaks separate them. */
const parseNames = (text) =>
	text
		.split(/[,;\n]+/)
		.map((part) => part.trim())
		.filter(Boolean);

const CRITERIA_GROUPS = [...new Set(Object.values(CRITERIA).map((entry) => entry.group))];

/** Says so where a criterion applies to one role only. */
const criterionLabel = ({ label, roles }) => (roles.length > 1 ? label : `${label} – nur ${roles[0] === 'asker' ? 'Ratsuchende' : 'Beratende'}`);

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
	const [chosenKind, setKind] = useState('instrument');
	if (state.loading) {
		return h(Loading);
	}
	if (!state.data) {
		return h(Notice, { kind: 'error' }, state.error === 'HTTP 403' ? 'Die Befragungen verwalten globale Admins und Träger-Admins.' : 'Die Befragungen konnten nicht geladen werden.');
	}
	// Träger admins build evaluations for their Träger only.
	const traeger = state.data.scope?.level === 'tenant';
	const kind = traeger ? 'evaluation' : chosenKind;
	const items = state.data.questionnaires.filter((item) => item.kind === kind);
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', null, h('h2', { className: 'bf-title' }, traeger ? 'Befragungen des Trägers' : 'Befragungen'), h('p', { className: 'bf-muted' }, traeger
				? 'Evaluationen in einem Zeitraum an Ratsuchende und/oder Beratende Ihres Trägers.'
				: kind === 'instrument'
					? 'Fragebögen, die Beratende ihren Ratsuchenden freigeben können.'
					: 'Befragungen in einem Zeitraum an Ratsuchende und/oder Beratende.')),
			h(Button, { iconName: 'add', onClick: () => onCreate(kind) }, kind === 'instrument' ? 'Neuer Fragebogen' : 'Neue Evaluation')
		),
		traeger
			? null
			: h(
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
								h(
									'td',
									null,
									h('div', { className: 'bf-item__title' }, item.title),
									item.revision > 1 ? h('div', { className: 'bf-small bf-muted' }, `Version ${item.revision}`) : null,
									!traeger && item.ownerTenantId != null ? h('div', { className: 'bf-small bf-muted' }, `vom Träger ${item.ownerTenantId}`) : null
								),
								h('td', null, h('span', { className: cx('bf-chip', `bf-chip--${status.key}`) }, status.label)),
								kind === 'evaluation'
									? h(
											'td',
											{ className: 'bf-small' },
											item.startsAt || item.endsAt ? `${formatDate(item.startsAt) || 'offen'} – ${formatDate(item.endsAt) || 'offen'}` : 'ohne Zeitraum',
											item.counts.invited ? h('div', { className: 'bf-muted' }, `${item.counts.invited} eingeladen`) : null
										)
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
												label: 'Antworten als CSV exportieren (Texte)',
												disabled: item.counts.submitted + item.counts.inProgress === 0,
												onClick: () => exportCsv(api, notify, item.id, false)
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

const newOption = () => ({ id: newId(), label: '' });

/** Fields a question of this type needs; `from` keeps what fits (options, range) when the type changes. */
const typeFields = (type, from = {}) => ({
	options: QUESTION_TYPES[type].options ? (from.options?.length ? from.options : [newOption(), newOption()]) : undefined,
	rows: type === 'matrix' || type === 'numbers' ? (from.rows?.length ? from.rows : [newOption()]) : undefined,
	min: type === 'number' ? (from.min ?? null) : type === 'slider' ? (from.min ?? 0) : undefined,
	max: type === 'number' ? (from.max ?? null) : type === 'slider' ? (from.max ?? 100) : undefined,
	minLabel: type === 'slider' ? (from.minLabel ?? '') : undefined,
	maxLabel: type === 'slider' ? (from.maxLabel ?? '') : undefined,
	selectedCode: type === 'multi' ? (from.selectedCode ?? '1') : undefined,
	unselectedCode: type === 'multi' ? (from.unselectedCode ?? '0') : undefined
});

const newQuestion = (type = 'single') => ({ id: newId(), type, label: '', help: '', required: false, ...typeFields(type) });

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

/** A new condition on a candidate question, in the form its type needs. */
const conditionOn = (target) =>
	QUESTION_TYPES[target.type].answer === 'number'
		? { question: target.id, op: 'eq', value: target.min ?? 0 }
		: { question: target.id, ...(target.type === 'matrix' ? { row: target.rows[0]?.id } : {}), anyOf: [] };

function ConditionRow({ condition, candidates, onChange, onRemove, first, any, lead = 'Nur anzeigen, wenn bei' }) {
	const target = candidates.find((candidate) => candidate.id === condition.question) ?? candidates[0];
	const numeric = QUESTION_TYPES[target.type].answer === 'number';
	const anyOf = condition.anyOf ?? [];
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		h(
			'div',
			{ className: 'bf-row' },
			h('span', { className: 'bf-small' }, first ? lead : any ? 'oder bei' : 'und bei'),
			h(
				'select',
				{ className: 'bf-select bf-grow', value: target.id, onChange: (e) => onChange(conditionOn(candidates.find((candidate) => candidate.id === e.target.value))) },
				candidates.map((candidate) => h('option', { key: candidate.id, value: candidate.id }, candidate.label || '(ohne Fragetext)'))
			),
			h(IconButton, { iconName: 'close', label: 'Bedingung entfernen', onClick: onRemove })
		),
		target.type === 'matrix'
			? h(
					'div',
					{ className: 'bf-row' },
					h('span', { className: 'bf-small' }, 'in der Zeile'),
					h(
						'select',
						{ className: 'bf-select bf-grow', value: condition.row ?? '', onChange: (e) => onChange({ ...condition, row: e.target.value }) },
						target.rows.map((row) => h('option', { key: row.id, value: row.id }, row.label || '(leer)'))
					)
				)
			: null,
		numeric
			? h(
					'div',
					{ className: 'bf-row' },
					h('span', { className: 'bf-small' }, 'die Antwort'),
					h(
						'select',
						{ className: 'bf-select', style: { width: 'auto' }, value: condition.op, 'aria-label': 'Vergleich', onChange: (e) => onChange({ ...condition, op: e.target.value }) },
						Object.entries(OPERATORS).map(([op, sign]) => h('option', { key: op, value: op }, sign))
					),
					h('input', {
						type: 'number',
						className: 'bf-input bf-input--short',
						value: condition.value ?? '',
						'aria-label': 'Vergleichswert',
						onChange: (e) => onChange({ ...condition, value: e.target.value === '' ? null : Number(e.target.value) })
					}),
					h('span', { className: 'bf-small' }, 'ist')
				)
			: h(
					Fragment,
					null,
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
									checked: anyOf.includes(option.id),
									onChange: (e) => onChange({ ...condition, anyOf: e.target.checked ? [...anyOf, option.id] : anyOf.filter((id) => id !== option.id) })
								}),
								option.label || '(leer)'
							)
						)
					)
				)
	);
}

/** Conditions of a page or question; of several all must hold, or one is enough. */
function ConditionEditor({ value, candidates, onChange, start = 'Nur anzeigen, wenn …', lead }) {
	const usable = candidates.filter(canBeCondition);
	if (usable.length === 0) {
		return null;
	}
	const list = conditionsOf(value);
	const any = isAny(value);
	const store = (next, either = any) => onChange(next.length === 0 ? null : next.length === 1 ? next[0] : either ? { any: next } : { all: next });
	if (list.length === 0) {
		return h(Button, { kind: 'text', onClick: () => store([conditionOn(usable[0])]) }, start);
	}
	return h(
		'div',
		{ className: 'bf-condition bf-stack bf-stack--tight' },
		list.map((condition, index) =>
			h(ConditionRow, {
				key: index,
				condition,
				candidates: usable,
				first: index === 0,
				any,
				lead,
				onChange: (next) => store(list.map((entry, i) => (i === index ? next : entry))),
				onRemove: () => store(list.filter((_, i) => i !== index))
			})
		),
		list.length > 1
			? h(
					'label',
					{ className: 'bf-row bf-small' },
					'Es müssen gelten:',
					h(
						'select',
						{ className: 'bf-select', style: { width: 'auto' }, value: any ? 'any' : 'all', onChange: (e) => store(list, e.target.value === 'any') },
						h('option', { value: 'all' }, 'alle Bedingungen (und)'),
						h('option', { value: 'any' }, 'mindestens eine (oder)')
					)
				)
			: null,
		list.length < LIMITS.conditions
			? h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => store([...list, conditionOn(usable[0])]) }, 'Weitere Bedingung'))
			: null
	);
}

/** Options and rows with their own condition (set in the built-in questionnaires) are only marked. */
const conditionNote = (entry) => (entry.showIf ? h('span', { className: 'bf-small bf-muted' }, 'erscheint nur bei passender früherer Antwort') : null);

/** Answer options, or the columns of a matrix: text, code and, by type, export column and flags. */
function OptionsEditor({ question, set }) {
	const options = question.options ?? [];
	const matrix = question.type === 'matrix';
	const multi = question.type === 'multi';
	const ranking = question.type === 'ranking';
	const setOption = (option, patch) => set({ options: options.map((o) => (o.id === option.id ? { ...o, ...patch } : o)) });
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		h('span', { className: 'bf-small', style: { fontWeight: 600 } }, matrix ? 'Skala (Spalten)' : 'Antwortoptionen'),
		options.map((option, optionIndex) =>
			h(
				'div',
				{ key: option.id, className: 'bf-option' },
				h(
					'div',
					{ className: 'bf-option-row' },
					h('input', {
						className: 'bf-input',
						value: option.label,
						placeholder: `${matrix ? 'Spalte' : 'Option'} ${optionIndex + 1}`,
						maxLength: 300,
						onChange: (e) => setOption(option, { label: e.target.value })
					}),
					h('input', {
						className: 'bf-input bf-input--code',
						value: option.code ?? '',
						maxLength: 20,
						placeholder: String(optionIndex + 1),
						title: 'Code im Export',
						'aria-label': 'Code im Export',
						onChange: (e) => setOption(option, { code: e.target.value })
					}),
					h(IconButton, { iconName: 'up', label: 'Nach oben', disabled: optionIndex === 0, onClick: () => set({ options: move(options, optionIndex, -1) }) }),
					h(IconButton, { iconName: 'down', label: 'Nach unten', disabled: optionIndex === options.length - 1, onClick: () => set({ options: move(options, optionIndex, 1) }) }),
					h(IconButton, { iconName: 'delete', label: 'Option löschen', disabled: options.length <= 2, onClick: () => set({ options: options.filter((o) => o.id !== option.id) }) })
				),
				matrix
					? null
					: h(
							'div',
							{ className: 'bf-row bf-option-extra' },
							ranking
								? null
								: h(
										'label',
										{ className: 'bf-check' },
										h('input', { type: 'checkbox', checked: option.other === true, onChange: (e) => setOption(option, { other: e.target.checked || undefined }) }),
										'mit Textfeld („Sonstiges: …“)'
									),
							multi
								? h(
										'label',
										{ className: 'bf-check' },
										h('input', { type: 'checkbox', checked: option.exclusive === true, onChange: (e) => setOption(option, { exclusive: e.target.checked || undefined }) }),
										'schließt andere aus'
									)
								: null,
							conditionNote(option),
							multi || ranking || option.other
								? h('input', {
										className: 'bf-input bf-input--variable',
										value: option.variable ?? '',
										maxLength: 64,
										placeholder: multi || ranking ? 'Variable dieser Option' : 'Variable des Textfelds',
										'aria-label': multi || ranking ? 'Variablenname dieser Option im Export' : 'Variablenname des Textfelds im Export',
										onChange: (e) => setOption(option, { variable: e.target.value })
									})
								: null,
							question.prefillFrom
								? h('input', {
										className: 'bf-input',
										value: (option.sources ?? []).join(', '),
										maxLength: 600,
										placeholder: 'Quellen, z. B. thema=thema01, subcode=sub100',
										'aria-label': 'Quellen dieser Option: Frage=Option im früheren Fragebogen oder Wert der Registrierung, durch Komma getrennt',
										onChange: (e) => setOption(option, { sources: e.target.value.split(',').map((entry) => entry.trim()).filter(Boolean) })
									})
								: null
						)
			)
		),
		h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => set({ options: [...options, newOption()] }) }, matrix ? 'Spalte hinzufügen' : 'Option hinzufügen'))
	);
}

/** The statements of a matrix, each answered on the shared scale, or the rows of several numbers. */
function RowsEditor({ question, set }) {
	const rows = question.rows ?? [];
	const numbers = question.type === 'numbers';
	const bound = (row, key, label) =>
		h('input', {
			type: 'number',
			className: 'bf-input bf-input--code',
			value: row[key] ?? '',
			placeholder: label,
			'aria-label': label,
			onChange: (e) => setRow(row, { [key]: e.target.value === '' ? null : Number(e.target.value) })
		});
	const setRow = (row, patch) => set({ rows: rows.map((r) => (r.id === row.id ? { ...r, ...patch } : r)) });
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		h('span', { className: 'bf-small', style: { fontWeight: 600 } }, numbers ? 'Zeilen mit je einer Zahl' : 'Aussagen (Zeilen)'),
		rows.map((row, rowIndex) =>
			h(
				'div',
				{ key: row.id, className: 'bf-option-row' },
				h('input', { className: 'bf-input', value: row.label, placeholder: `Zeile ${rowIndex + 1}`, maxLength: 1000, onChange: (e) => setRow(row, { label: e.target.value }) }),
				conditionNote(row),
				numbers && !row.check ? bound(row, 'min', 'von') : null,
				numbers && !row.check ? bound(row, 'max', 'bis') : null,
				numbers && !row.check
					? h('input', { className: 'bf-input bf-input--code', value: row.unit ?? '', maxLength: 50, placeholder: 'Einheit', 'aria-label': 'Einheit', onChange: (e) => setRow(row, { unit: e.target.value }) })
					: null,
				numbers && question.total && !row.check ? bound(row, 'weight', 'Gewicht') : null,
				h('input', {
					className: 'bf-input bf-input--variable',
					value: row.variable ?? '',
					maxLength: 64,
					placeholder: 'Variable',
					'aria-label': 'Variablenname dieser Zeile im Export',
					onChange: (e) => setRow(row, { variable: e.target.value })
				}),
				h(IconButton, { iconName: 'up', label: 'Nach oben', disabled: rowIndex === 0, onClick: () => set({ rows: move(rows, rowIndex, -1) }) }),
				h(IconButton, { iconName: 'down', label: 'Nach unten', disabled: rowIndex === rows.length - 1, onClick: () => set({ rows: move(rows, rowIndex, 1) }) }),
				h(IconButton, { iconName: 'delete', label: 'Zeile löschen', disabled: rows.length <= 1, onClick: () => set({ rows: rows.filter((r) => r.id !== row.id) }) })
			)
		),
		h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => set({ rows: [...rows, newOption()] }) }, 'Zeile hinzufügen')),
		numbers ? h(NumbersSettings, { question, set }) : null
	);
}

const decimalsField = (question, set, hint) =>
	h(
		Field,
		{ label: 'Nachkommastellen', hint },
		h(
			'select',
			{ className: 'bf-select', value: question.decimals ?? '', onChange: (e) => set({ decimals: e.target.value === '' ? undefined : Number(e.target.value) }) },
			question.type === 'number' ? h('option', { value: '' }, 'beliebig') : null,
			[0, 1, 2, 3, 4].map((count) => h('option', { key: count, value: question.type === 'numbers' && count === 0 ? '' : count }, count === 0 ? 'keine (ganze Zahlen)' : String(count)))
		)
	);

/** Decimals of several numbers and the extra export column with their weighted sum. */
function NumbersSettings({ question, set }) {
	return h(
		'div',
		{ className: 'bf-grid' },
		decimalsField(question, set),
		h(
			'label',
			{ className: 'bf-check', style: { alignSelf: 'end', paddingBottom: '10px' }, title: 'Eine Exportspalte mit der Summe von Wert × Gewicht über die Zeilen, z. B. Gramm Reinalkohol.' },
			h('input', { type: 'checkbox', checked: Boolean(question.total), onChange: (e) => set({ total: e.target.checked ? { variable: '', label: '' } : undefined }) }),
			'Summe mit Gewichten exportieren'
		),
		question.total
			? h(Field, { label: 'Variable der Summe' }, h('input', { className: 'bf-input', value: question.total.variable ?? '', maxLength: 64, onChange: (e) => set({ total: { ...question.total, variable: e.target.value } }) }))
			: null,
		question.total
			? h(Field, { label: 'Bezeichnung der Summe', hint: 'z. B. Gramm Reinalkohol' }, h('input', { className: 'bf-input', value: question.total.label ?? '', maxLength: 300, onChange: (e) => set({ total: { ...question.total, label: e.target.value } }) }))
			: null
	);
}

/** Least and most options of a multiple choice and whether it is shown as a drop-down list. */
function MultiSettings({ question, set }) {
	const count = (key) => (e) => set({ [key]: e.target.value === '' ? undefined : Number(e.target.value) });
	return h(
		'div',
		{ className: 'bf-grid' },
		h(Field, { label: 'Mindestens (optional)', hint: 'Gilt auch, wenn die Frage keine Pflichtfrage ist. Eine ausschließende Option allein reicht.' }, h('input', { type: 'number', min: 2, className: 'bf-input', value: question.min ?? '', onChange: count('min') })),
		h(Field, { label: 'Höchstens (optional)' }, h('input', { type: 'number', min: 1, className: 'bf-input', value: question.max ?? '', onChange: count('max') })),
		h(
			'label',
			{ className: 'bf-check', style: { alignSelf: 'end', paddingBottom: '10px' } },
			h('input', { type: 'checkbox', checked: question.display === 'dropdown', onChange: (e) => set({ display: e.target.checked ? 'dropdown' : undefined }) }),
			'als aufklappbare Liste zeigen'
		)
	);
}

/** Other wordings of a question for the answers so far, e.g. for relatives. */
function VariantsEditor({ question, candidates, set }) {
	const variants = question.variants ?? [];
	const usable = candidates.filter(canBeCondition);
	if (usable.length === 0 && variants.length === 0) {
		return null;
	}
	const setVariant = (index, patch) => set({ variants: variants.map((variant, i) => (i === index ? { ...variant, ...patch } : variant)) });
	return h(
		'details',
		{ className: 'bf-details', open: variants.length > 0 || undefined },
		h('summary', null, 'Andere Formulierungen', variants.length ? h('span', { className: 'bf-small bf-muted' }, ` · ${variants.length}`) : null),
		h(
			'div',
			{ className: 'bf-stack bf-stack--tight' },
			h('p', { className: 'bf-small bf-muted' }, 'Zum Beispiel für Angehörige: Gilt die Bedingung, wird dieser Text statt des Fragetexts gezeigt. Variable und Antworten bleiben gleich, der Export nutzt den Fragetext.'),
			variants.map((variant, index) =>
				h(
					'div',
					{ key: index, className: 'bf-condition bf-stack bf-stack--tight' },
					h(ConditionEditor, { value: variant.showIf, candidates, start: 'Bedingung wählen …', lead: 'Wenn bei', onChange: (showIf) => setVariant(index, { showIf: showIf ?? undefined }) }),
					h(Field, { label: 'Fragetext' }, h('input', { className: 'bf-input', value: variant.label ?? '', maxLength: 1000, onChange: (e) => setVariant(index, { label: e.target.value }) })),
					h(
						Field,
						{ label: 'Hilfetext (optional)', hint: 'Leer: der Hilfetext der Frage' },
						h('textarea', { className: 'bf-textarea', style: { minHeight: '50px' }, value: variant.help ?? '', maxLength: 2000, onChange: (e) => setVariant(index, { help: e.target.value || undefined }) })
					),
					h('div', null, h(Button, { kind: 'text', iconName: 'delete', onClick: () => set({ variants: variants.filter((_, i) => i !== index) }) }, 'Formulierung entfernen'))
				)
			),
			variants.length < LIMITS.conditions && usable.length > 0
				? h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => set({ variants: [...variants, { showIf: conditionOn(usable[0]), label: '' }] }) }, 'Formulierung hinzufügen'))
				: null
		)
	);
}

/** Closing texts that replace the closing when their condition holds, e.g. after a consent. */
function ClosingsEditor({ definition, set }) {
	const closings = definition.closings ?? [];
	const candidates = questionsOf(definition).filter(canBeCondition);
	if (candidates.length === 0 && closings.length === 0) {
		return null;
	}
	const setClosing = (index, patch) => set({ closings: closings.map((closing, i) => (i === index ? { ...closing, ...patch } : closing)) });
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		closings.map((closing, index) =>
			h(
				'div',
				{ key: index, className: 'bf-condition bf-stack bf-stack--tight' },
				h(ConditionEditor, { value: closing.showIf, candidates, start: 'Bedingung wählen …', lead: 'Stattdessen, wenn bei', onChange: (showIf) => setClosing(index, { showIf: showIf ?? undefined }) }),
				h('textarea', { className: 'bf-textarea', style: { minHeight: '60px' }, value: closing.text ?? '', maxLength: 3000, 'aria-label': 'Abschlusstext', onChange: (e) => setClosing(index, { text: e.target.value }) }),
				h('div', null, h(Button, { kind: 'text', iconName: 'delete', onClick: () => set({ closings: closings.filter((_, i) => i !== index) }) }, 'Abschlusstext entfernen'))
			)
		),
		closings.length < LIMITS.conditions && candidates.length > 0
			? h('div', null, h(Button, { kind: 'text', iconName: 'add', onClick: () => set({ closings: [...closings, { showIf: conditionOn(candidates[0]), text: '' }] }) }, 'Abschlusstext mit Bedingung'))
			: null
	);
}

/** Range of a number, or range and end labels of a slider. */
function RangeEditor({ question, set }) {
	const slider = question.type === 'slider';
	const number = (key) => (e) => set({ [key]: e.target.value === '' ? null : Number(e.target.value) });
	return h(
		'div',
		{ className: 'bf-grid' },
		h(Field, { label: slider ? 'Kleinster Wert' : 'Kleinster Wert (optional)' }, h('input', { type: 'number', className: 'bf-input', value: question.min ?? '', onChange: number('min') })),
		h(Field, { label: slider ? 'Größter Wert' : 'Größter Wert (optional)' }, h('input', { type: 'number', className: 'bf-input', value: question.max ?? '', onChange: number('max') })),
		slider ? null : h(Field, { label: 'Einheit (optional)', hint: 'z. B. kg, Stunden' }, h('input', { className: 'bf-input', value: question.unit ?? '', maxLength: 50, onChange: (e) => set({ unit: e.target.value || undefined }) })),
		slider ? null : decimalsField(question, set),
		slider
			? h(Field, { label: 'Beschriftung links', hint: 'z. B. sehr schlecht' }, h('input', { className: 'bf-input', value: question.minLabel ?? '', maxLength: 300, onChange: (e) => set({ minLabel: e.target.value }) }))
			: null,
		slider
			? h(Field, { label: 'Beschriftung rechts', hint: 'z. B. sehr gut' }, h('input', { className: 'bf-input', value: question.maxLabel ?? '', maxLength: 300, onChange: (e) => set({ maxLabel: e.target.value }) }))
			: null
	);
}

/** Export settings of a question: variable name, missing code, codes of a multiple choice. */
function QuestionExport({ question, set }) {
	return h(
		'details',
		{ className: 'bf-details' },
		h('summary', null, 'Export', question.variable ? h('span', { className: 'bf-small bf-muted' }, ` · ${question.variable}`) : null),
		h(
			'div',
			{ className: 'bf-grid' },
			question.type === 'matrix' || question.type === 'numbers'
				? null
				: h(
						Field,
						{ label: 'Variablenname', hint: question.type === 'multi' ? 'Vorsilbe für Optionen ohne eigene Variable' : 'Leer: die interne ID' },
						h('input', { className: 'bf-input', value: question.variable ?? '', maxLength: 64, onChange: (e) => set({ variable: e.target.value }) })
					),
			h(
				Field,
				{ label: 'Code für fehlende Angabe', hint: 'Leer: der Standard des Fragebogens' },
				h('input', { className: 'bf-input', value: question.missing ?? '', maxLength: 20, onChange: (e) => set({ missing: e.target.value }) })
			),
			question.type === 'multi'
				? h(Field, { label: 'Code „ausgewählt“' }, h('input', { className: 'bf-input', value: question.selectedCode ?? '1', maxLength: 20, onChange: (e) => set({ selectedCode: e.target.value }) }))
				: null,
			question.type === 'multi'
				? h(
						Field,
						{ label: 'Code „nicht ausgewählt“' },
						h('input', { className: 'bf-input', value: question.unselectedCode ?? '0', maxLength: 20, onChange: (e) => set({ unselectedCode: e.target.value }) })
					)
				: null
		)
	);
}

function QuestionEditor({ question, index, count, candidates, onChange, onMove, onDelete, byCounsellor }) {
	const set = (patch) => onChange({ ...question, ...patch });
	const type = QUESTION_TYPES[question.type];
	const changeType = (next) => {
		set({ type: next, ...typeFields(next, question), required: QUESTION_TYPES[next].answer ? question.required : false });
	};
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
		type.answer === 'matrix' || type.answer === 'numbers' ? h(RowsEditor, { question, set }) : null,
		type.options ? h(OptionsEditor, { question, set }) : null,
		question.type === 'multi' ? h(MultiSettings, { question, set }) : null,
		byCounsellor && type.choice
			? h(
					Field,
					{ label: 'Vorausfüllen mit', hint: 'Vorausgewählt wird die Antwortoption mit demselben Text, z. B. dem Namen des Themas oder Tools. Die Beratung kann die Auswahl ändern.' },
					h(
						'select',
						{ className: 'bf-select', value: question.prefill ?? '', onChange: (e) => set({ prefill: e.target.value || undefined }) },
						h('option', { value: '' }, 'nichts'),
						Object.entries(PREFILLS)
							.filter(([key]) => question.type === 'multi' || key !== 'released-tools')
							.map(([key, label]) => h('option', { key, value: key }, label))
					)
				)
			: null,
		byCounsellor && type.choice
			? h(
					Field,
					{
						label: 'Zusätzlich vorausfüllen aus einem früheren Fragebogen (optional)',
						hint: 'ID oder Preset-Schlüssel, z. B. digisucht-einstiegsbefragung. Jede Option bekommt dann Quellen „Frage=Option“ des früheren Fragebogens; gewählt wird, was die ratsuchende Person dort angegeben hat und die Beratung sehen darf.'
					},
					h('input', { className: 'bf-input', value: question.prefillFrom ?? '', maxLength: 100, onChange: (e) => set({ prefillFrom: e.target.value.trim() || undefined }) })
				)
			: null,
		question.type === 'number' || question.type === 'slider' ? h(RangeEditor, { question, set }) : null,
		h(VariantsEditor, { question, candidates, set }),
		type.answer ? h(QuestionExport, { question, set }) : null,
		h(ConditionEditor, { value: question.showIf, candidates, onChange: (showIf) => set({ showIf: showIf ?? undefined }) })
	);
}

/** How the coded export is written: file name, separator, codes for missing answers. */
function ExportSettings({ value, onChange }) {
	const missing = value.missing ?? {};
	return h(
		'details',
		{ className: 'bf-details' },
		h('summary', null, 'Export mit Variablen und Codes'),
		h(
			'div',
			{ className: 'bf-grid' },
			h(
				Field,
				{ label: 'Dateiname', hint: 'ohne .csv; leer: befragung-<ID>-codes-<Datum>' },
				h('input', { className: 'bf-input', value: value.fileName ?? '', maxLength: 100, onChange: (e) => onChange({ ...value, fileName: e.target.value }) })
			),
			h(
				Field,
				{ label: 'Messzeitpunkt (optional)', hint: 'z. B. t0, t1; steht in jeder Zeile des Exports' },
				h('input', { className: 'bf-input', value: value.timepoint ?? '', maxLength: 20, onChange: (e) => onChange({ ...value, timepoint: e.target.value || undefined }) })
			),
			h(
				Field,
				{ label: 'Trennzeichen' },
				h(
					'select',
					{ className: 'bf-select', value: value.delimiter ?? ';', onChange: (e) => onChange({ ...value, delimiter: e.target.value }) },
					h('option', { value: ';' }, 'Semikolon (Excel)'),
					h('option', { value: ',' }, 'Komma')
				)
			),
			Object.entries(MISSING_KINDS).map(([kind, label]) =>
				h(
					Field,
					{ key: kind, label: `Fehlende Angabe: ${label}`, hint: 'Leer: leere Zelle' },
					h('input', { className: 'bf-input', value: missing[kind] ?? '', maxLength: 20, onChange: (e) => onChange({ ...value, missing: { ...missing, [kind]: e.target.value } }) })
				)
			)
		)
	);
}

/**
 * Whether the counsellor reads the answers always, or only when the client chose an option of a
 * single choice (e.g. a consent question at the end). A condition the editor cannot show (several
 * conditions) is kept as it is.
 */
function ShareSetting({ definition, onChange }) {
	const candidates = questionsOf(definition).filter((question) => (question.type === 'single' || question.type === 'dropdown') && !definition.pages[question.pageIndex]?.byCounsellor);
	const shareIf = definition.shareIf;
	const simple = !shareIf || (shareIf.question && Array.isArray(shareIf.anyOf) && !shareIf.row);
	if (!simple) {
		return h('p', { className: 'bf-small bf-muted' }, 'Die Beratung sieht die Antworten nur unter einer zusammengesetzten Bedingung (im Editor nicht änderbar).');
	}
	const question = candidates.find((candidate) => candidate.id === shareIf?.question);
	return h(
		Field,
		{ label: 'Einsicht der Beratung', hint: 'Zum Beispiel eine Einwilligungsfrage am Ende: Nur bei der gewählten Antwort sieht die Beraterin / der Berater die Antworten. Der Export enthält sie immer.' },
		h(
			'div',
			{ className: 'bf-row' },
			h(
				'select',
				{
					className: 'bf-select bf-grow',
					value: shareIf?.question ?? '',
					onChange: (e) => {
						const chosen = candidates.find((candidate) => candidate.id === e.target.value);
						onChange(chosen ? { question: chosen.id, anyOf: [chosen.options[0]?.id].filter(Boolean) } : undefined);
					}
				},
				h('option', { value: '' }, 'Immer, sobald abgeschickt'),
				candidates.map((candidate) => h('option', { key: candidate.id, value: candidate.id }, `Nur wenn: ${candidate.label || candidate.id}`))
			),
			question
				? h(
						'select',
						{ className: 'bf-select bf-grow', value: shareIf.anyOf[0] ?? '', onChange: (e) => onChange({ question: question.id, anyOf: [e.target.value] }) },
						question.options.map((option) => h('option', { key: option.id, value: option.id }, `= ${option.label || option.id}`))
					)
				: null
		)
	);
}

/**
 * The e-mail at the release and with the reminder. Empty, the client gets the platform's neutral
 * "new message" mail. The platform adds the button and the whole link under the text.
 */
function InvitationSettings({ value, onChange }) {
	const set = (patch) => {
		const next = { ...value, ...patch };
		onChange(next.subject || next.text ? next : undefined);
	};
	return h(
		'div',
		{ className: 'bf-stack' },
		h(Field, { label: 'Einladungs-E-Mail: Betreff (optional)', hint: 'Ohne Betreff und Text bekommt die ratsuchende Person die neutrale E-Mail der Plattform.' }, h('input', { className: 'bf-input', value: value.subject ?? '', maxLength: 120, onChange: (e) => set({ subject: e.target.value }) })),
		h(
			Field,
			{
				label: 'Einladungs-E-Mail: Text',
				hint: '{{username}} wird durch den Benutzernamen ersetzt. Eine Leerzeile beginnt einen Absatz. Links nur als https-Adresse. Den Button und den Link zum Fragebogen setzt die Plattform selbst unter den Text. Die Erinnerung verschickt dieselbe E-Mail noch einmal.'
			},
			h('textarea', { className: 'bf-textarea', value: value.text ?? '', maxLength: 2000, onChange: (e) => set({ text: e.target.value }) })
		)
	);
}

function DefinitionEditor({ definition, onChange, kind }) {
	const set = (patch) => onChange({ ...definition, ...patch });
	const setPage = (pageIndex, page) => set({ pages: definition.pages.map((p, i) => (i === pageIndex ? page : p)) });
	const choiceQuestions = questionsOf(definition).filter(canBeCondition);
	return h(
		'div',
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-card bf-stack' },
			h(Field, { label: 'Titel' }, h('input', { className: 'bf-input', value: definition.title, maxLength: 200, onChange: (e) => set({ title: e.target.value }) })),
			h(Field, { label: 'Kurzbeschreibung', hint: 'Steht in der Liste und auf der Startseite des Fragebogens.' }, h('textarea', { className: 'bf-textarea', style: { minHeight: '60px' }, value: definition.description, maxLength: 1000, onChange: (e) => set({ description: e.target.value }) })),
						h(Field, { label: 'Einleitung (optional)', hint: 'Längerer Text vor der ersten Frage.' }, h('textarea', { className: 'bf-textarea', value: definition.intro, maxLength: 3000, onChange: (e) => set({ intro: e.target.value }) })),
			h(
				'label',
				{ className: 'bf-check' },
				h('input', { type: 'checkbox', checked: definition.privacyLink === true, onChange: (e) => set({ privacyLink: e.target.checked || undefined }) }),
				'Link zur Datenschutzerklärung der Plattform unter der Einleitung zeigen'
			),
			h(Field, { label: 'Abschluss (optional)', hint: 'Text nach dem Absenden.' }, h('textarea', { className: 'bf-textarea', style: { minHeight: '60px' }, value: definition.outro ?? '', maxLength: 3000, onChange: (e) => set({ outro: e.target.value }) })),
			h(ClosingsEditor, { definition, set }),
			kind === 'instrument' ? h(ShareSetting, { definition, onChange: (shareIf) => set({ shareIf }) }) : null,
			kind === 'instrument' ? h(InvitationSettings, { value: definition.invitation ?? {}, onChange: (invitation) => set({ invitation }) }) : null,
			kind === 'instrument'
				? h(
						Field,
						{
							label: 'Automatisch erinnern nach … Tagen (optional)',
							hint: 'Wer den Fragebogen bis dahin nicht abgeschickt hat, wird einmal erinnert, tagsüber zwischen 8 und 20 Uhr. Leer: keine automatische Erinnerung, die Beratung kann von Hand erinnern.'
						},
						h('input', {
							className: 'bf-input',
							type: 'number',
							min: 1,
							max: 60,
							value: definition.remindAfterDays ?? '',
							onChange: (e) => set({ remindAfterDays: e.target.value === '' ? undefined : Number(e.target.value) })
						})
					)
				: null,
			h(ExportSettings, { value: definition.export ?? {}, onChange: (value) => set({ export: value }) })
		),
		definition.pages.map((page, pageIndex) => {
			const before = choiceQuestions.filter((question) => question.pageIndex < pageIndex);
			return h(
				'div',
				{ key: page.id, className: 'bf-card bf-page-card bf-stack' },
				h(
					'div',
					{ className: 'bf-q-card__head' },
					h('span', { className: 'bf-subtitle', style: { flex: '1 1 auto' } }, `Seite ${pageIndex + 1}`, page.byCounsellor ? ' · füllt die Beratung aus' : ''),
					h(IconButton, { iconName: 'up', label: 'Seite nach oben', disabled: pageIndex === 0, onClick: () => set({ pages: move(definition.pages, pageIndex, -1) }) }),
					h(IconButton, { iconName: 'down', label: 'Seite nach unten', disabled: pageIndex === definition.pages.length - 1, onClick: () => set({ pages: move(definition.pages, pageIndex, 1) }) }),
					h(IconButton, { iconName: 'delete', label: 'Seite löschen', disabled: definition.pages.length <= 1, onClick: () => set({ pages: definition.pages.filter((p) => p.id !== page.id) }) })
				),
				h(Field, { label: 'Überschrift der Seite (optional)' }, h('input', { className: 'bf-input', value: page.title, maxLength: 1000, onChange: (e) => setPage(pageIndex, { ...page, title: e.target.value }) })),
				kind === 'instrument'
					? h(
							'label',
							{ className: 'bf-check', title: 'Zum Beispiel „Beratung abgebrochen“. Solche Seiten stehen am Anfang; spätere Fragen können von ihren Antworten abhängen.' },
							h('input', { type: 'checkbox', checked: page.byCounsellor === true, onChange: (e) => setPage(pageIndex, { ...page, byCounsellor: e.target.checked || undefined }) }),
							'Füllt die Beratung bei der Freigabe aus (die ratsuchende Person sieht diese Seite nicht)'
						)
					: null,
				h(ConditionEditor, { value: page.showIf, candidates: before, onChange: (showIf) => setPage(pageIndex, { ...page, showIf: showIf ?? undefined }) }),
				page.questions.map((question, questionIndex) => {
					const candidates = [
						...before,
						...page.questions.slice(0, questionIndex).filter(canBeCondition)
					];
					return h(QuestionEditor, {
						key: question.id,
						question,
						index: questionIndex,
						count: page.questions.length,
						candidates,
						byCounsellor: page.byCounsellor === true,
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

/** `ownTenant`: the Träger an evaluation is fixed to (Träger admins, or one a Träger built). */
const numberOrUndefined = (text) => (text === '' ? undefined : Number(text));

/** One criterion: what it asks, its values or range, and whether it excludes. */
function CriterionRow({ criterion, onChange, onRemove }) {
	const field = CRITERIA[criterion.field];
	const values = criterion.values ?? [];
	const [text, setText] = useState(values.join(', '));
	const bound = (key, label) =>
		h('input', {
			type: 'number',
			min: 0,
			className: 'bf-input bf-input--short',
			value: criterion[key] ?? '',
			placeholder: label,
			'aria-label': label,
			onChange: (e) => onChange({ ...criterion, [key]: numberOrUndefined(e.target.value) })
		});
	return h(
		'div',
		{ className: 'bf-condition bf-stack bf-stack--tight' },
		h(
			'div',
			{ className: 'bf-row' },
			h(
				'select',
				{ className: 'bf-select', style: { width: 'auto' }, value: criterion.not ? 'not' : 'is', 'aria-label': 'Ein- oder Ausschluss', onChange: (e) => onChange({ ...criterion, not: e.target.value === 'not' || undefined }) },
				h('option', { value: 'is' }, 'nur wer'),
				h('option', { value: 'not' }, 'nicht wer')
			),
			h(
				'select',
				{ className: 'bf-select bf-grow', value: criterion.field, 'aria-label': 'Kriterium', onChange: (e) => onChange({ field: e.target.value, ...(criterion.not ? { not: true } : {}) }) },
				CRITERIA_GROUPS.map((group) =>
					h(
						'optgroup',
						{ key: group, label: group },
						Object.entries(CRITERIA)
							.filter(([, entry]) => entry.group === group)
							.map(([key, entry]) => h('option', { key, value: key, title: entry.hint }, criterionLabel(entry)))
					)
				)
			),
			h(InfoTip, { label: `Erklärung: ${field.label}` }, field.hint, criterion.not ? ' Mit „nicht wer“ passen alle, auf die das nicht zutrifft.' : null),
			h(IconButton, { iconName: 'close', label: 'Kriterium entfernen', onClick: onRemove })
		),
		field.kind === 'range' || field.span
			? h('div', { className: 'bf-row' }, h('span', { className: 'bf-small' }, 'von'), bound('min', 'von'), h('span', { className: 'bf-small' }, 'bis'), bound('max', 'bis'))
			: null,
		field.kind === 'values' && field.values
			? h(
					'div',
					{ className: 'bf-row' },
					Object.entries(field.values).map(([key, label]) =>
						h(
							'label',
							{ key, className: 'bf-check' },
							h('input', { type: 'checkbox', checked: values.includes(key), onChange: (e) => onChange({ ...criterion, values: e.target.checked ? [...values, key] : values.filter((v) => v !== key) }) }),
							label
						)
					)
				)
			: null,
		field.kind === 'values' && !field.values
			? h('input', {
					className: 'bf-input',
					value: text,
					placeholder: field.placeholder,
					'aria-label': 'Werte',
					onChange: (e) => {
						setText(e.target.value);
						onChange({ ...criterion, values: parseNames(e.target.value) });
					}
				})
			: null,
		field.days ? h('div', { className: 'bf-row' }, h('span', { className: 'bf-small' }, 'seit mindestens'), bound('min', 'Tage'), h('span', { className: 'bf-small' }, 'Tagen (leer: egal)')) : null
	);
}

/** A group of criteria: all must hold or one is enough; groups can hold groups. */
function CriteriaGroup({ group, onChange, onRemove, depth = 1 }) {
	const items = group.items ?? [];
	const setItems = (next) => onChange({ ...group, items: next });
	return h(
		'div',
		{ className: cx('bf-stack bf-stack--tight', depth > 1 && 'bf-criteria-group') },
		items.length > 1 || depth > 1
			? h(
					'div',
					{ className: 'bf-row bf-small' },
					depth > 1 ? 'Gruppe: es müssen gelten' : 'Es müssen gelten',
					h(
						'select',
						{ className: 'bf-select', style: { width: 'auto' }, value: group.any ? 'any' : 'all', onChange: (e) => onChange({ ...group, any: e.target.value === 'any' || undefined }) },
						h('option', { value: 'all' }, 'alle (und)'),
						h('option', { value: 'any' }, 'mindestens eins (oder)')
					),
					onRemove ? h(IconButton, { iconName: 'close', label: 'Gruppe entfernen', onClick: onRemove }) : null
				)
			: null,
		items.map((item, index) =>
			item.items
				? h(CriteriaGroup, {
						key: index,
						group: item,
						depth: depth + 1,
						onChange: (next) => setItems(items.map((entry, i) => (i === index ? next : entry))),
						onRemove: () => setItems(items.filter((_, i) => i !== index))
					})
				: h(CriterionRow, {
						key: `${index}-${item.field}`,
						criterion: item,
						onChange: (next) => setItems(items.map((entry, i) => (i === index ? next : entry))),
						onRemove: () => setItems(items.filter((_, i) => i !== index))
					})
		),
		h(
			'div',
			{ className: 'bf-row' },
			h(Button, { kind: 'text', iconName: 'add', onClick: () => setItems([...items, { field: 'age' }]) }, 'Kriterium'),
			depth < 3 ? h(Button, { kind: 'text', iconName: 'add', onClick: () => setItems([...items, { any: true, items: [{ field: 'age' }] }]) }, 'Gruppe') : null
		)
	);
}

/** Asks how many people the audience has as it stands in the editor. */
function AudienceCount({ api, id, audience }) {
	const [state, setState] = useState({});
	const current = JSON.stringify(audience);
	const count = async () => {
		setState({ busy: true });
		try {
			setState({ for: current, result: await requestJson(api, '/admin/audience/count', 'POST', { id, audience }) });
		} catch (error) {
			setState({ for: current, problems: error.body?.problems ?? [error.message] });
		}
	};
	const { result, problems } = state.for === current ? state : {};
	return h(
		'div',
		{ className: 'bf-stack bf-stack--tight' },
		h('div', null, h(Button, { kind: 'outlined', disabled: Boolean(state.busy), onClick: count }, state.busy ? 'Wird gezählt …' : 'Anzahl berechnen')),
		problems ? h(Notice, { kind: 'warning' }, problems.join(' ')) : null,
		result
			? h(
					Notice,
					{ kind: 'info' },
					`Passende Personen: ${result.matching}` +
						(Object.keys(result.byRole).length > 1 ? ` (Ratsuchende ${result.byRole.asker}, Beratende ${result.byRole.consultant})` : '') +
						`. Davon noch einzuladen: ${result.reachable}` +
						(result.invited > 0 ? `, schon eingeladen insgesamt: ${result.invited}` : '') +
						'.'
				)
			: null
	);
}

function AudienceEditor({ api, id, value, onChange, ownTenant }) {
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
			ownTenant != null
				? h(Field, { label: 'Träger', hint: 'Diese Evaluation erreicht nur Personen dieses Trägers.' }, h('input', { className: 'bf-input', value: `Träger ${ownTenant}`, disabled: true }))
				: h(Field, { label: 'Nur diese Träger (IDs)', hint: 'Mehrere mit Komma trennen. Leer: alle.' }, h('input', { className: 'bf-input', value: tenantText, onChange: (e) => { setTenantText(e.target.value); setAudience({ tenantIds: parseList(e.target.value).map(Number).filter(Number.isInteger) }); } })),
			h(Field, { label: 'Nur diese Beratungsstellen (IDs)', hint: 'Leer: alle.' }, h('input', { className: 'bf-input', value: agencyText, onChange: (e) => { setAgencyText(e.target.value); setAudience({ agencyIds: parseList(e.target.value).map(Number).filter(Number.isInteger) }); } })),
			h(Field, { label: 'Nur Postleitzahlen beginnend mit', hint: 'z. B. 80, 81. Gilt für Ratsuchende (PLZ aus der Registrierung); Beratende haben keine PLZ und werden mit diesem Filter nicht erreicht.' }, h('input', { className: 'bf-input', value: postcodeText, onChange: (e) => { setPostcodeText(e.target.value); setAudience({ postcodes: parseList(e.target.value).filter((p) => /^\d{1,5}$/.test(p)) }); } }))
		),
		h('div', { className: 'bf-overline' }, 'Weitere Kriterien (optional)'),
		h(
			'p',
			{ className: 'bf-small bf-muted' },
			'Kriterien für nur eine Rolle treffen auf die andere nie zu, auch nicht mit „nicht wer“. Der Beratungsstatus kommt aus dem Add-on Dokumentation, Tools kommen aus dem Add-on Beratungstools. Ein Bundesland speichert ORISO zur Beratungsstelle nicht, dafür gibt es ihre Postleitzahl.'
		),
		h(CriteriaGroup, { group: audience.criteria ?? { items: [] }, onChange: (criteria) => setAudience({ criteria: criteria.items.length ? criteria : undefined }) }),
		h('div', { className: 'bf-overline' }, 'Einladung'),
		h(
			'div',
			{ className: 'bf-grid' },
			h(
				Field,
				{ label: 'Stichprobe in Prozent (optional)', hint: 'Zufälliger Anteil der Passenden; dieselbe Person fällt immer gleich hinein oder heraus.' },
				h('input', { type: 'number', min: 1, max: 99, className: 'bf-input', value: audience.sample?.percent ?? '', onChange: (e) => setAudience({ sample: e.target.value === '' ? undefined : { percent: Number(e.target.value) } }) })
			),
			h(
				Field,
				{ label: 'Höchstens so viele Personen (optional)', hint: 'Eingeladen werden die ersten, die vorbeikommen.' },
				h('input', { type: 'number', min: 1, className: 'bf-input', value: audience.limit ?? '', onChange: (e) => setAudience({ limit: numberOrUndefined(e.target.value) }) })
			),
			h(
				Field,
				{ label: 'Gültig für Tage (optional)', hint: 'Ab dem Tag, an dem die Person die Evaluation zum ersten Mal sieht, z. B. 14.' },
				h('input', { type: 'number', min: 1, max: 365, className: 'bf-input', value: audience.validDays ?? '', onChange: (e) => setAudience({ validDays: numberOrUndefined(e.target.value) }) })
			)
		),
		h(
			'p',
			{ className: 'bf-small bf-muted' },
			'Eingeladen ist, wem die Evaluation zum ersten Mal angezeigt wird; ab dann behält die Person sie, auch wenn sich ihre Daten ändern. Wer weitere Befragungen abgelehnt hat, wird nicht mehr eingeladen.'
		),
		h(AudienceCount, { api, id, audience })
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
			const scope = loaded.data?.scope;
			setMeta({ kind: newKind, status: 'draft', used: false, ownerTenantId: scope?.level === 'tenant' ? scope.tenantId : null });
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
			h(PreviewRunner, { definition: draft.definition, onClose: () => setPreview(false) })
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
		kind === 'evaluation' ? h(AudienceEditor, { key: meta.id ?? 'new', api, id: meta.id, value: draft, onChange: setDraft, ownTenant: meta.ownerTenantId ?? null }) : null,
		h(DefinitionEditor, { definition: draft.definition, kind, onChange: (definition) => setDraft({ ...draft, definition }) }),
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

function Bars({ options, total }) {
	return h(
		'div',
		{ className: 'bf-bars' },
		options.map((option) => {
			const share = total ? Math.round((option.count / total) * 100) : 0;
			return h(
				'div',
				{ key: option.id, className: 'bf-bar' },
				h('span', null, option.label),
				h('span', { className: 'bf-bar__track' }, h('span', { className: 'bf-bar__fill', style: { width: `${share}%` } })),
				h('span', { className: 'bf-bar__value' }, `${option.count} (${share} %)`)
			);
		})
	);
}

/** Downloads the readable export, or with `coded` the one with variable names and codes; UTF-8 unless `encoding` says otherwise. */
const exportCsv = (api, notify, id, coded, encoding = 'utf-8') => {
	const query = new URLSearchParams({ ...(coded ? { format: 'codes' } : {}), ...(encoding !== 'utf-8' ? { encoding } : {}) }).toString();
	return download(api, `/admin/questionnaires/${id}/export${query ? `?${query}` : ''}`, coded ? 'befragung-codes.csv' : 'befragung.csv').catch((error) =>
		tell(notify, 'error', error.message)
	);
};

function Results({ api, notify, id, onClose, onEdit }) {
	const [state] = useJson(api, `/admin/questionnaires/${id}/results`);
	const [encoding, setEncoding] = useState('utf-8');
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
			h(
				'select',
				{ className: 'bf-select', style: { width: 'auto' }, 'aria-label': 'Zeichenkodierung des Exports', value: encoding, onChange: (e) => setEncoding(e.target.value) },
				h('option', { value: 'utf-8' }, 'UTF-8'),
				h('option', { value: 'windows-1252' }, 'Windows-1252 (ANSI)')
			),
			h(Button, { kind: 'outlined', iconName: 'download', disabled: data.submitted + (data.counts?.inProgress ?? 0) === 0, onClick: () => exportCsv(api, notify, id, false, encoding) }, 'CSV mit Texten'),
			h(Button, { kind: 'outlined', iconName: 'download', disabled: data.submitted + (data.counts?.inProgress ?? 0) === 0, onClick: () => exportCsv(api, notify, id, true, encoding) }, 'CSV mit Codes'),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		h(
			'div',
			{ className: 'bf-card bf-row' },
			h('span', null, h('b', null, data.submitted), ' ausgefüllt'),
			data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.inProgress), ' begonnen')) : null,
			data.kind === 'instrument' && data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.released), ' freigegeben')) : null,
			data.kind === 'evaluation' && data.counts ? h(Fragment, null, h('span', { className: 'bf-muted' }, '·'), h('span', null, h('b', null, data.counts.invited), ' eingeladen')) : null,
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
							question.options ? h(Bars, { options: question.options, total: question.answered }) : null,
							question.rows
								? question.rows.map((row) =>
										h(
											'div',
											{ key: row.id, className: 'bf-stack bf-stack--tight' },
											h('div', { className: 'bf-small', style: { fontWeight: 600 } }, row.label),
											h(Bars, { options: row.options, total: row.options.reduce((sum, option) => sum + option.count, 0) })
										)
									)
								: null,
							question.numberRows
								? h(
										'ul',
										{ className: 'bf-texts' },
										question.numberRows
											.filter((row) => row.answered > 0)
											.map((row) =>
												h('li', { key: row.id }, row.check ? `${row.label}: ${row.answered}-mal` : `${row.label}: ${row.answered} Angaben, Minimum ${row.min}, Mittelwert ${row.mean}, Maximum ${row.max} ${row.unit}`)
											)
									)
								: null,
							question.places && question.answered
								? h(
										'ul',
										{ className: 'bf-texts' },
										[...question.places]
											.sort((a, b) => (a.mean ?? Infinity) - (b.mean ?? Infinity))
											.map((place) => h('li', { key: place.id }, `${place.label}: mittlerer Platz ${place.mean}`))
									)
								: null,
							(question.type === 'number' || question.type === 'slider') && question.answered
							? h('div', { className: 'bf-row' }, `Minimum ${question.min}`, h('span', { className: 'bf-muted' }, '·'), `Mittelwert ${question.mean}`, h('span', { className: 'bf-muted' }, '·'), `Maximum ${question.max}`, question.unit ? ` ${question.unit}` : null)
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
