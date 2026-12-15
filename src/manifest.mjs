export const NAME = 'befragungen';

/** Clients and counsellors fill in what is released or addressed to them. */
export const PARTICIPATE_APP = 'participate';
/** Counsellors release questionnaires to a client and read the answers. */
export const CASE_APP = 'case';
/** Global admins build questionnaires and evaluations, see results and export them. */
export const EDITOR_APP = 'editor';
/** Träger admins build evaluations for their own Träger, see results and export them. */
export const TENANT_EDITOR_APP = 'tenant-editor';

/**
 * The build of this image (`0.1.0-<commit>`, set by the image build). It is the manifest version and
 * part of every UI path: a CDN in front of ORISO may keep UI files for hours whatever the add-on
 * says, and the modules `entry.js` imports carry no version of their own, so each build gets URLs
 * of its own instead.
 */
export const BUILD = (process.env.ADDON_VERSION || '0.1.0-dev').replace(/[^A-Za-z0-9._-]/g, '') || '0.1.0-dev';

export const manifest = {
	name: NAME,
	version: BUILD,
	contract: 'oriso-addon/v1',
	readme: 'https://raw.githubusercontent.com/BITS-GmbH/ORISO-Addon-Befragungen/main/docs/README.md',
	react: '^19',
	ui: `/ui/${BUILD}/entry.js`,
	events: ['user.deleted'],
	// Registration data of the client in a counsellor's case, kept with a release for the export.
	context: ['client.profile'],
	stats: [
		{ id: 'released', label: { de: 'Fragebögen freigegeben', en: 'Questionnaires released' }, type: 'count' },
		{ id: 'submitted', label: { de: 'Fragebögen ausgefüllt', en: 'Questionnaires completed' }, type: 'count' },
		{ id: 'evaluations', label: { de: 'Teilnahmen an Evaluationen', en: 'Evaluation responses' }, type: 'count' }
	],
	apps: [
		{
			id: PARTICIPATE_APP,
			title: { de: 'Befragungen', en: 'Surveys' },
			description: {
				de: 'Fragebögen, die die Beratung freigegeben hat, und Befragungen zur Evaluation ausfüllen.',
				en: 'Fill in questionnaires released by the counsellor and evaluation surveys.'
			},
			slots: ['asker.navigation', 'consultant.navigation'],
			visibility: 'dynamic'
		},
		{
			id: CASE_APP,
			title: { de: 'Befragungen', en: 'Surveys' },
			description: {
				de: 'Beratende geben Ratsuchenden einen Fragebogen frei und sehen die Antworten.',
				en: 'Counsellors release a questionnaire to a client and read the answers.'
			},
			slots: ['consultant.session', 'consultant.asker-profile'],
			visibility: 'dynamic'
		},
		{
			id: EDITOR_APP,
			title: { de: 'Befragungen', en: 'Surveys' },
			description: {
				de: 'Fragebögen und Evaluationen erstellen, Ergebnisse ansehen und exportieren (globale Admins).',
				en: 'Build questionnaires and evaluations, see and export results (global admins).'
			},
			// Its own entry in ORISO-Admin's navigation; ORISO-Admin without that slot shows the tab.
			slots: ['admin.navigation', 'admin.page'],
			admin: 'platform',
			icon: `/ui/${BUILD}/icons/editor.svg`,
			visibility: 'dynamic'
		},
		{
			id: TENANT_EDITOR_APP,
			title: { de: 'Befragungen', en: 'Surveys' },
			description: {
				de: 'Evaluationen für den eigenen Träger erstellen, Ergebnisse ansehen und exportieren (Träger-Admins).',
				en: 'Build evaluations for the own Träger, see and export results (Träger admins).'
			},
			slots: ['admin.navigation', 'admin.page'],
			admin: 'tenant',
			icon: `/ui/${BUILD}/icons/editor.svg`,
			visibility: 'dynamic'
		}
	],
	health: '/health'
};
