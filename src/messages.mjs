import { CASE_APP, PARTICIPATE_APP } from './manifest.mjs';

export const isInformal = (claims) => claims.informal === true || claims.formalLanguage === false;

/**
 * Title is shown in notifications only when the counsellor released it, never answers. The button
 * opens the questionnaire; its param is the release id, no personal data. With the definition's
 * `invitation` the e-mail carries that text instead of the platform's neutral one (a host that
 * refuses it gets the notification without, see host.mjs).
 */
export const releaseNotification = (informal, title, assignmentId, invitation = null) => ({
	recipient: 'asker',
	appId: PARTICIPATE_APP,
	important: true,
	title: { de: 'Neuer Fragebogen', en: 'New questionnaire' },
	text: {
		de: informal
			? `Deine Beratung bittet dich, den Fragebogen „${title}“ auszufüllen.`
			: `Ihre Beratung bittet Sie, den Fragebogen „${title}“ auszufüllen.`,
		en: `Your counsellor asks you to fill in the questionnaire “${title}”.`
	},
	target: { slot: 'asker.navigation' },
	actions: [
		{
			label: { de: 'Jetzt ausfüllen', en: 'Fill in now' },
			target: { appId: PARTICIPATE_APP, slot: 'asker.navigation', params: { item: `a-${assignmentId}` } }
		}
	],
	...(invitation?.subject && invitation?.text
		? { email: { subject: { de: invitation.subject }, text: { de: invitation.text }, button: { de: 'Zum Fragebogen' } } }
		: {})
});

/**
 * The one reminder of a release the client has not sent yet; the counsellor sends it. The e-mail is
 * the invitation again (delphi: the same e-mail once more).
 */
export const reminderNotification = (informal, title, assignmentId, invitation = null) => ({
	...releaseNotification(informal, title, assignmentId, invitation),
	title: { de: 'Erinnerung: Fragebogen', en: 'Reminder: questionnaire' },
	text: {
		de: informal
			? `Deine Beratung erinnert dich an den Fragebogen „${title}“. Er ist noch nicht ausgefüllt.`
			: `Ihre Beratung erinnert Sie an den Fragebogen „${title}“. Er ist noch nicht ausgefüllt.`,
		en: `Your counsellor reminds you of the questionnaire “${title}”, which is not filled in yet.`
	}
});

/**
 * The button opens the answers in the case; its param is the release id. Without `shared` (the
 * client did not agree that the counsellor reads them) there are no answers to open.
 */
export const submittedNotification = (title, assignmentId, shared = true) => ({
	recipient: 'counsellors',
	appId: CASE_APP,
	important: false,
	title: { de: 'Fragebogen ausgefüllt', en: 'Questionnaire completed' },
	text: shared
		? {
				de: `Eine ratsuchende Person hat den Fragebogen „${title}“ ausgefüllt.`,
				en: `A client completed the questionnaire “${title}”.`
			}
		: {
				de: `Eine ratsuchende Person hat den Fragebogen „${title}“ ausgefüllt. Die Antworten sind nicht für die Beratung freigegeben.`,
				en: `A client completed the questionnaire “${title}”. The answers are not shared with the counsellor.`
			},
	target: { slot: 'consultant.session' },
	...(shared
		? {
				actions: [
					{
						label: { de: 'Antworten ansehen', en: 'View answers' },
						target: { appId: CASE_APP, slot: 'consultant.session', params: { assignment: assignmentId } }
					}
				]
			}
		: {})
});

const audit = (action, appId, subject, de, en) => ({ action, appId, subject, summary: { de, en } });

export const releasedAudit = (title) =>
	audit('questionnaire.released', CASE_APP, 'asker', `Fragebogen „${title}“ freigegeben`, `Released questionnaire “${title}”`);

export const remindedAudit = (title) =>
	audit('questionnaire.reminded', CASE_APP, 'asker', `An Fragebogen „${title}“ erinnert`, `Sent a reminder of questionnaire “${title}”`);

export const revokedAudit = (title) =>
	audit('questionnaire.revoked', CASE_APP, 'asker', `Freigabe „${title}“ zurückgenommen`, `Withdrew questionnaire “${title}”`);

export const submittedAudit = (title) =>
	audit('questionnaire.submitted', PARTICIPATE_APP, 'self', `Fragebogen „${title}“ abgeschickt`, `Submitted questionnaire “${title}”`);

export const publishedAudit = (title) =>
	audit('survey.published', 'editor', 'self', `Befragung „${title}“ veröffentlicht`, `Published survey “${title}”`);

export const closedAudit = (title) =>
	audit('survey.closed', 'editor', 'self', `Befragung „${title}“ beendet`, `Closed survey “${title}”`);

export const exportedAudit = (title, count) =>
	audit(
		'survey.exported',
		'editor',
		'self',
		`Antworten „${title}“ exportiert (${count})`,
		`Exported responses of “${title}” (${count})`
	);
