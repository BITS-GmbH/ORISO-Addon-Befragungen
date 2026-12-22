// Counsellors in a case (consultant.session, consultant.asker-profile): release one of the
// questionnaires the global admins provide (with what the counsellor fills in at the release),
// follow its state, remind the client once, read the submitted answers.
import { AnswerList, PreviewRunner, QuestionForm } from './runner.js';
import { Button, Card, Loading, Notice, StatusChip, Title, formatDate, h, idSegment, requestJson, tell, tx, useAppPath, useJson, useState } from './common.js';

/** The view at a path: '' (overview), `answers/<release>`, `preview/<q>` or `release/<q>`. */
const viewOf = (path) => {
	const [type, id, ...rest] = path.split('/');
	return ['answers', 'preview', 'release'].includes(type) && idSegment(id) && rest.length === 0 ? { type, id } : null;
};

/** What the registration says the counselling is for, as ORISO stores it. */
const RELATION_LABEL = {
	SELF_COUNSELLING: 'für sich selbst (Betroffene)',
	RELATIVE_COUNSELLING: 'als Angehörige',
	PARENTAL_COUNSELLING: 'als Eltern'
};

const relationOf = (profile) => (profile?.counsellingRelation ? (RELATION_LABEL[profile.counsellingRelation] ?? profile.counsellingRelation) : null);

/** The counsellor's part of a release: their questions, the registration as a hint, then release. */
function ReleaseForm({ api, id, informal, onClose, onReleased }) {
	const [state] = useJson(api, `/case/release/${id}`);
	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h(Notice, { kind: 'error', title: 'Die Freigabe konnte nicht geladen werden.' });
	}
	return h(ReleaseAnswers, { api, id, informal, data: state.data, onClose, onReleased });
}

/** The form itself, started with what could be filled in before (e.g. the tools a client had). */
function ReleaseAnswers({ api, id, informal, data, onClose, onReleased }) {
	const [answers, setAnswers] = useState(data.answers ?? {});
	const [missing, setMissing] = useState(new Set());
	const [sending, setSending] = useState(false);
	const [error, setError] = useState(null);
	const { title, definition, profile, releasedTools, earlierFrom } = data;
	const relation = relationOf(profile);
	const change = (key, value) => {
		setAnswers((previous) => {
			const next = { ...previous };
			if (value === undefined) {
				delete next[key];
			} else {
				next[key] = value;
			}
			return next;
		});
		setMissing((previous) => {
			const next = new Set(previous);
			next.delete(key);
			return next;
		});
	};
	const release = async () => {
		setSending(true);
		setError(null);
		try {
			const data = await requestJson(api, '/case/assignments', 'POST', { questionnaireId: id, answers });
			onReleased(data);
		} catch (problem) {
			if (problem.body?.missing) {
				setMissing(new Set(problem.body.missing));
				setError(tx(informal, 'Bitte beantworten Sie alle Pflichtfragen der Freigabe.', 'Bitte beantworte alle Pflichtfragen der Freigabe.'));
			} else {
				setError(problem.message);
			}
		} finally {
			setSending(false);
		}
	};
	return h(
		Card,
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', { className: 'bf-grow' }, h(Title, null, title), h('p', { className: 'bf-small bf-muted' }, `${tx(informal, 'Diese Angaben machen Sie bei der Freigabe.', 'Diese Angaben machst du bei der Freigabe.')} Die ratsuchende Person sieht sie nicht; sie steuern, welche Fragen sie bekommt.`)),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		relation ? h(Notice, { title: 'Aus der Registrierung' }, `Die Person sucht Beratung ${relation}.`) : null,
		releasedTools?.length
			? h(
					Notice,
					{ title: 'Im Add-on Beratungstools bekommen' },
					`${releasedTools.map((tool) => (tool.withdrawnAt ? `${tool.title} (zurückgenommen)` : tool.title)).join(', ')}. Passende Antworten sind vorausgewählt.`
				)
			: null,
		earlierFrom?.length
			? h(Notice, { title: 'Aus früheren Fragebögen' }, `Passende Antworten aus ${earlierFrom.map((name) => `„${name}“`).join(', ')} sind vorausgewählt. Bitte prüfen und ergänzen.`)
			: null,
		h(QuestionForm, { definition, answers, onChange: change, missing, disabled: sending }),
		error ? h(Notice, { kind: 'error', title: error }) : null,
		h('div', { className: 'bf-row' }, h(Button, { iconName: 'send', disabled: sending, onClick: release }, 'Freigeben'), h(Button, { kind: 'text', onClick: onClose }, 'Abbrechen'))
	);
}

function Answers({ api, id, onClose }) {
	const [state] = useJson(api, `/case/assignments/${id}`);
	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h(Notice, { kind: 'error', title: 'Die Antworten konnten nicht geladen werden.' });
	}
	const data = state.data;
	return h(
		Card,
		{ className: 'bf-stack' },
		h(
			'div',
			{ className: 'bf-row bf-row--between' },
			h('div', { className: 'bf-grow' }, h(Title, null, data.title), h('p', { className: 'bf-small bf-muted' }, `Freigegeben am ${formatDate(data.releasedAt)}`, data.submittedAt ? ` · ausgefüllt am ${formatDate(data.submittedAt, true)}` : '')),
			h(Button, { kind: 'text', iconName: 'back', onClick: onClose }, 'Übersicht')
		),
		data.answers
			? h(AnswerList, { definition: data.definition, answers: data.answers })
			: data.shared === false
				? h(Notice, { title: 'Keine Einsicht' }, 'Die ratsuchende Person hat den Fragebogen abgeschickt, die Antworten aber nicht für die Beratung freigegeben.')
				: h(Notice, { title: 'Noch nicht abgeschickt' }, 'Die Antworten sind sichtbar, sobald die ratsuchende Person den Fragebogen abgeschickt hat.')
	);
}

function Preview({ api, id, informal, onClose }) {
	const [state] = useJson(api, `/case/preview/${id}`);
	const [run, setRun] = useState(0);
	if (state.loading) {
		return h(Loading);
	}
	if (state.error || !state.data) {
		return h(Notice, { kind: 'error', title: 'Die Vorschau konnte nicht geladen werden.' });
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
		h(PreviewRunner, { key: run, definition: state.data.definition, informal, onClose })
	);
}

/**
 * In the side panel of a case the view is a path (back and forward work); the button of a
 * "questionnaire completed" notification (param `assignment`) opens the answers.
 */
export function CaseView(props) {
	const { api, informal, notify, slot } = props;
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
		return h(Preview, { api, id: view.id, informal, onClose: () => setView(null) });
	}
	if (view?.type === 'release') {
		return h(ReleaseForm, {
			api,
			id: view.id,
			informal,
			onClose: () => setView(null),
			onReleased: (data) => {
				setState({ loading: false, data, error: null });
				tell(notify, 'success', 'Fragebogen freigegeben');
				setView(null);
			}
		});
	}
	if (state.loading) {
		return h(Loading);
	}
	if (!state.data) {
		return h(Notice, { kind: 'error', title: 'Die Befragungen konnten nicht geladen werden.' });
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
									assignment.remindedAt ? ` · erinnert am ${formatDate(assignment.remindedAt)}` : '',
									assignment.autoReminderAt && Date.parse(assignment.autoReminderAt) > Date.now()
										? ` · automatische Erinnerung am ${formatDate(assignment.autoReminderAt)}`
										: '',
									assignment.submittedAt ? ` · ausgefüllt am ${formatDate(assignment.submittedAt)}` : ''
								)
							),
							!compact && assignment.remindableFrom && Date.parse(assignment.remindableFrom) <= Date.now()
								? h(
										Button,
										{
											kind: 'outlined',
											compact: true,
											disabled: busy === `remind-${assignment.id}`,
											onClick: () =>
												act(`remind-${assignment.id}`, () => requestJson(api, `/case/assignments/${assignment.id}/remind`, 'POST'), 'Erinnerung verschickt')
										},
										'Erinnern'
									)
								: null,
							h(StatusChip, { status: assignment.status }),
							assignment.status === 'submitted' && assignment.shared === false
								? h('span', { className: 'bf-small bf-muted' }, 'Keine Einsicht freigegeben')
								: assignment.status === 'submitted'
								? h(Button, { kind: 'outlined', compact: true, iconName: 'eye', onClick: () => setView({ type: 'answers', id: assignment.id }) }, 'Antworten')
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
		h('div', null, h(Title, null, 'Befragungen'), h('p', { className: 'bf-muted' }, tx(
			informal,
			'Geben Sie der ratsuchenden Person einen Fragebogen frei. Sie sehen die Antworten, sobald sie abgeschickt sind. Ist er nach 7 Tagen noch nicht ausgefüllt, können Sie einmal erinnern.',
			'Gib der ratsuchenden Person einen Fragebogen frei. Du siehst die Antworten, sobald sie abgeschickt sind. Ist er nach 7 Tagen noch nicht ausgefüllt, kannst du einmal erinnern.'
		))),
		h('section', { className: 'bf-stack bf-stack--tight' }, h('div', { className: 'bf-overline' }, 'Freigegeben'), assignmentList),
		h(
			'section',
			{ className: 'bf-stack bf-stack--tight' },
			h('div', { className: 'bf-overline' }, 'Fragebogen freigeben'),
			instruments.length === 0
				? h(Notice, { title: 'Es sind noch keine Fragebögen eingerichtet.' })
				: instruments.map((instrument) =>
						h(
							Card,
							{ key: instrument.id, className: 'bf-card--compact bf-stack bf-stack--tight' },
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
													instrument.releaseForm
														? setView({ type: 'release', id: instrument.id })
														: act(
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
