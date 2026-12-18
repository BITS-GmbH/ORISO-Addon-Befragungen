// What clients (asker.navigation) and counsellors (consultant.navigation) fill in: questionnaires
// released by the counselling and evaluations addressed to them.
import { AnswerList, Runner } from './runner.js';
import { closingText } from './survey.mjs';
import {
	Button,
	Card,
	Loading,
	Notice,
	StatusChip,
	Title,
	formatDate,
	h,
	icon,
	requestJson,
	tell,
	idSegment,
	tx,
	useAppPath,
	useCallback,
	useJson,
	useState
} from './common.js';

/** An item key (`a-<release>` or `e-<evaluation>`); null for anything else. */
const itemKey = (value) => (idSegment(value) && /^[ae]-[A-Za-z0-9]+$/.test(value) ? value : null);

function ItemList({ items, informal, onOpen }) {
	const pending = items.filter((item) => item.status !== 'submitted' && item.status !== 'declined');
	const done = items.filter((item) => item.status === 'submitted' || item.status === 'declined');
	const row = (item) =>
		h(
			'li',
			{ key: item.key },
			h(
				'button',
				{ type: 'button', className: 'bf-item', onClick: () => onOpen(item) },
				h('span', { className: 'bf-item__icon' }, icon('survey')),
				h(
					'span',
					{ className: 'bf-grow bf-stack bf-stack--tight' },
					h('span', { className: 'bf-item__title' }, item.title),
					h(
						'span',
						{ className: 'bf-small bf-muted' },
						item.kind === 'evaluation' ? 'Befragung zur Evaluation' : tx(informal, 'Von Ihrer Beratung freigegeben', 'Von deiner Beratung freigegeben'),
						item.submittedAt ? ` · gesendet am ${formatDate(item.submittedAt)}` : '',
						!item.submittedAt && item.endsAt ? ` · bis ${formatDate(item.endsAt)}` : ''
					)
				),
				h(StatusChip, { status: item.status })
			)
		);
	return h(
		'div',
		{ className: 'bf-stack' },
		pending.length > 0
			? h('ul', { className: 'bf-list' }, pending.map(row))
			: h(Notice, { title: tx(informal, 'Zurzeit gibt es keine offenen Befragungen für Sie.', 'Zurzeit gibt es keine offenen Befragungen für dich.') }),
		done.length > 0 ? h('div', { className: 'bf-overline' }, 'Erledigt') : null,
		done.length > 0 ? h('ul', { className: 'bf-list' }, done.map(row)) : null
	);
}

function Item({ api, itemKey, informal, notify, onClose }) {
	const [state, , setState] = useJson(api, `/me/${itemKey}`);
	const save = useCallback(
		(answers, page) => requestJson(api, `/me/${itemKey}`, 'PUT', { answers, page }),
		[api, itemKey]
	);
	const submit = useCallback(
		async (answers) => {
			try {
				await requestJson(api, `/me/${itemKey}/submit`, 'POST', { answers });
				tell(notify, 'success', 'Antworten gesendet');
				return {};
			} catch (error) {
				if (error.status === 422 && error.body?.missing) {
					return { missing: error.body.missing };
				}
				throw error;
			}
		},
		[api, itemKey, notify]
	);
	const decline = async () => {
		try {
			await requestJson(api, `/me/${itemKey}/decline`, 'POST');
			onClose();
		} catch (error) {
			tell(notify, 'error', error.message);
		}
	};

	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h('div', { className: 'bf-stack' }, h(Notice, { kind: 'error', title: 'Der Fragebogen konnte nicht geladen werden.' }), h(Button, { kind: 'outlined', iconName: 'back', onClick: onClose }, 'Zurück'));
	}
	const data = state.data;
	if (!data.editable) {
		return h(
			Card,
			{ className: 'bf-stack' },
			h('div', { className: 'bf-row bf-row--between' }, h('div', { className: 'bf-grow' }, h(Title, null, data.definition.title)), h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')),
			data.status === 'declined'
				? h(Notice, { title: tx(informal, 'Sie haben an dieser Befragung nicht teilgenommen.', 'Du hast an dieser Befragung nicht teilgenommen.') })
				: h('p', { className: 'bf-muted' }, data.submittedAt ? `Gesendet am ${formatDate(data.submittedAt, true)}` : 'Diese Befragung ist beendet.'),
			// After sending, the closing text of the questionnaire, e.g. who to ask about it.
			data.status === 'submitted' && closingText(data.definition, data.answers) ? h(Notice, { title: 'Hinweis' }, h('span', { className: 'bf-pre' }, closingText(data.definition, data.answers))) : null,
			data.status === 'submitted' ? h(AnswerList, { definition: data.definition, answers: data.answers, client: true }) : null
		);
	}
	return h(Runner, {
		key: itemKey,
		definition: data.definition,
		initialAnswers: data.answers,
		initialPage: data.page,
		informal,
		onSave: save,
		onSubmit: (answers) =>
			submit(answers).then((result) => {
				if (!result.missing) {
					setState((previous) => ({ ...previous, data: { ...previous.data, editable: false, status: 'submitted', answers, submittedAt: new Date().toISOString() } }));
				}
				return result;
			}),
		onDecline: data.kind === 'evaluation' ? decline : null,
		onClose,
		// Begun questionnaires are part of the evaluation too (delphi), without name, user id or e-mail address.
		sharedWith: [
			data.kind !== 'instrument'
				? null
				: data.definition.shareIf
					? tx(informal, 'Ihre Beraterin / Ihr Berater sieht Ihre Antworten nur, wenn Sie am Ende zustimmen.', 'Deine Beraterin / dein Berater sieht deine Antworten nur, wenn du am Ende zustimmst.')
					: tx(informal, 'Ihre Beraterin / Ihr Berater sieht Ihre Antworten, sobald Sie sie absenden.', 'Deine Beraterin / dein Berater sieht deine Antworten, sobald du sie absendest.'),
			tx(
				informal,
				'Für die Auswertung der Plattform werden Ihre Angaben ohne Namen und E-Mail-Adresse verwendet, auch wenn Sie den Fragebogen nur teilweise ausfüllen.',
				'Für die Auswertung der Plattform werden deine Angaben ohne Namen und E-Mail-Adresse verwendet, auch wenn du den Fragebogen nur teilweise ausfüllst.'
			)
		]
			.filter(Boolean)
			.join(' ')
	});
}

/** No invitations to further evaluations, or again; questionnaires of the counselling stay. */
function OptOut({ api, informal, optedOut, onChanged }) {
	const [busy, setBusy] = useState(false);
	const change = async (next) => {
		setBusy(true);
		try {
			await requestJson(api, '/me/opt-out', 'PUT', { optedOut: next });
			onChanged();
		} finally {
			setBusy(false);
		}
	};
	return h(
		'div',
		{ className: 'bf-row bf-small bf-muted' },
		optedOut
			? tx(informal, 'Sie bekommen keine Einladungen zu weiteren Befragungen der Plattform.', 'Du bekommst keine Einladungen zu weiteren Befragungen der Plattform.')
			: tx(informal, 'Möchten Sie nicht mehr zu Befragungen der Plattform eingeladen werden?', 'Möchtest du nicht mehr zu Befragungen der Plattform eingeladen werden?'),
		h(
			Button,
			{ kind: 'text', disabled: busy, onClick: () => change(!optedOut) },
			optedOut ? 'Wieder einladen' : 'Keine weiteren Befragungen'
		)
	);
}

function Overview({ api, informal, onOpen }) {
	const [list, reload] = useJson(api, '/me');
	return h(
		'div',
		{ className: 'bf-stack' },
		h('div', null, h(Title, null, 'Befragungen'), h('p', { className: 'bf-muted' }, tx(
			informal,
			'Hier finden Sie Fragebögen Ihrer Beratung und Befragungen zur Verbesserung des Angebots.',
			'Hier findest du Fragebögen deiner Beratung und Befragungen zur Verbesserung des Angebots.'
		))),
		list.loading ? h(Loading) : list.error ? h(Notice, { kind: 'error', title: 'Die Befragungen konnten nicht geladen werden.' }) : h(ItemList, { items: list.data.items, informal, onOpen: (item) => onOpen(item.key) }),
		list.data ? h(OptOut, { api, informal, optedOut: list.data.optedOut === true, onChanged: reload }) : null
	);
}

/**
 * The list, or one questionnaire at the path `<item key>`: back and forward move between them, and
 * the button of a release notification (param `item`) opens it directly.
 */
export function ParticipantView(props) {
	const { api, informal, notify } = props;
	const [path, go] = useAppPath(props, (params) => itemKey(params.item));
	const open = itemKey(path);
	if (open) {
		return h(Item, { key: open, api, itemKey: open, informal, notify, onClose: () => go('') });
	}
	return h(Overview, { api, informal, onOpen: (key) => go(key) });
}
