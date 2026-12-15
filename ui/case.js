// Counsellors in a case (consultant.session, consultant.asker-profile): release one of the
// questionnaires the global admins provide, follow its state, read the submitted answers.
import { AnswerList, Runner } from './runner.js';
import { Button, Loading, Notice, StatusChip, formatDate, h, idSegment, requestJson, tell, useAppPath, useJson, useState } from './common.js';

/** The view at a path: '' (overview), `answers/<release>` or `preview/<questionnaire>`. */
const viewOf = (path) => {
	const [type, id, ...rest] = path.split('/');
	return (type === 'answers' || type === 'preview') && idSegment(id) && rest.length === 0 ? { type, id } : null;
};

function Answers({ api, id, onClose }) {
	const [state] = useJson(api, `/case/assignments/${id}`);
	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h(Notice, { kind: 'error' }, 'Die Antworten konnten nicht geladen werden.');
	}
	const data = state.data;
	return h(
		'div',
		{ className: 'bf-card bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', { className: 'bf-grow' }, h('h2', { className: 'bf-title' }, data.title), h('p', { className: 'bf-small bf-muted' }, `Freigegeben am ${formatDate(data.releasedAt)}`, data.submittedAt ? ` · ausgefüllt am ${formatDate(data.submittedAt, true)}` : '')),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		data.answers
			? h(AnswerList, { definition: data.definition, answers: data.answers })
			: h(Notice, null, 'Die Antworten sind sichtbar, sobald die ratsuchende Person den Fragebogen abgeschickt hat.')
	);
}

function Preview({ api, id, onClose }) {
	const [state] = useJson(api, `/case/preview/${id}`);
	const [run, setRun] = useState(0);
	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h(Notice, { kind: 'error' }, 'Die Vorschau konnte nicht geladen werden.');
	}
	return h(
		'div',
		{ className: 'bf-demo' },
		h(
			'div',
			{ className: 'bf-demo__label' },
			h('span', null, 'Vorschau – so sieht die ratsuchende Person den Fragebogen. Es wird nichts gespeichert.'),
			h('span', { className: 'bf-row' }, h(Button, { kind: 'text', iconName: 'back', onClick: () => setRun(run + 1) }, 'Neu starten'), h(Button, { kind: 'outlined', onClick: onClose }, 'Vorschau schließen'))
		),
		h(Runner, { key: run, definition: state.data.definition, onSubmit: async () => ({}), onClose })
	);
}

/**
 * In the side panel of a case the view is a path (back and forward work); the button of a
 * "questionnaire completed" notification (param `assignment`) opens the answers.
 */
export function CaseView(props) {
	const { api, notify, slot } = props;
	const [path, go] = useAppPath(props, (params) => (idSegment(params.assignment) ? `answers/${params.assignment}` : null));
	const view = viewOf(path);
	const setView = (next) => go(next ? `${next.type}/${next.id}` : '');
	const [state, reload, setState] = useJson(api, '/case');
	const [busy, setBusy] = useState(null);
	const compact = slot === 'consultant.asker-profile';

	const act = async (key, work, success) => {
		setBusy(key);
		try {
			const data = await work();
			setState({ loading: false, data, error: null });
			tell(notify, 'success', success);
		} catch (error) {
			tell(notify, 'error', error.message);
			reload();
		} finally {
			setBusy(null);
		}
	};

	if (view?.type === 'answers') {
		return h('div', { className: 'bf-stack' }, h(Answers, { api, id: view.id, onClose: () => setView(null) }));
	}
	if (view?.type === 'preview') {
		return h(Preview, { api, id: view.id, onClose: () => setView(null) });
	}
	if (state.loading) {
		return h(Loading);
	}
	if (!state.data) {
		return h(Notice, { kind: 'error' }, 'Die Befragungen konnten nicht geladen werden.');
	}
	const { instruments, assignments } = state.data;
	const open = new Set(assignments.filter((a) => a.status !== 'submitted' && !a.revokedAt).map((a) => a.questionnaireId));

	const assignmentList =
		assignments.length === 0
			? h('p', { className: 'bf-muted' }, 'Noch kein Fragebogen freigegeben.')
			: h(
					'ul',
					{ className: 'bf-list' },
					assignments.map((assignment) =>
						h(
							'li',
							{ key: assignment.id, className: 'bf-item' },
							h(
								'div',
								{ className: 'bf-grow bf-stack bf-stack--tight' },
								h('span', { className: 'bf-item__title' }, assignment.title),
								h(
									'span',
									{ className: 'bf-small bf-muted' },
									`Freigegeben am ${formatDate(assignment.releasedAt)}`,
									assignment.submittedAt ? ` · ausgefüllt am ${formatDate(assignment.submittedAt)}` : ''
								)
							),
							h(StatusChip, { status: assignment.status }),
							assignment.status === 'submitted'
								? h(Button, { kind: 'outlined', iconName: 'eye', onClick: () => setView({ type: 'answers', id: assignment.id }) }, 'Antworten')
								: compact
									? null
									: h(
											Button,
											{
												kind: 'text',
												disabled: busy === assignment.id,
												onClick: () =>
													act(assignment.id, () => requestJson(api, `/case/assignments/${assignment.id}`, 'DELETE'), 'Freigabe zurückgenommen')
											},
											'Zurücknehmen'
										)
						)
					)
				);

	if (compact) {
		return h('div', { className: 'bf-stack' }, h('div', { className: 'bf-subtitle' }, 'Befragungen'), assignmentList);
	}

	return h(
		'div',
		{ className: 'bf-stack' },
		h('div', null, h('h2', { className: 'bf-title' }, 'Befragungen'), h('p', { className: 'bf-muted' }, 'Geben Sie der ratsuchenden Person einen Fragebogen frei. Sie sehen die Antworten, sobald sie abgeschickt sind.')),
		h('section', { className: 'bf-stack bf-stack--tight' }, h('div', { className: 'bf-overline' }, 'Freigegeben'), assignmentList),
		h(
			'section',
			{ className: 'bf-stack bf-stack--tight' },
			h('div', { className: 'bf-overline' }, 'Fragebogen freigeben'),
			instruments.length === 0
				? h(Notice, null, 'Es sind noch keine Fragebögen eingerichtet.')
				: instruments.map((instrument) =>
						h(
							'div',
							{ key: instrument.id, className: 'bf-card bf-card--compact bf-stack bf-stack--tight' },
							h('div', { className: 'bf-item__title' }, instrument.title),
							instrument.description ? h('p', { className: 'bf-small bf-muted' }, instrument.description) : null,
							h(
								'div',
								{ className: 'bf-row' },
								open.has(instrument.id)
									? h('span', { className: 'bf-small bf-muted' }, 'Bereits freigegeben, noch nicht ausgefüllt')
									: h(
											Button,
											{
												iconName: 'send',
												disabled: busy === instrument.id,
												onClick: () =>
													act(
														instrument.id,
														() => requestJson(api, '/case/assignments', 'POST', { questionnaireId: instrument.id }),
														'Fragebogen freigegeben'
													)
											},
											'Freigeben'
										),
								h(Button, { kind: 'text', iconName: 'eye', onClick: () => setView({ type: 'preview', id: instrument.id }) }, 'Vorschau')
							)
						)
					)
		)
	);
}
