export const NAME = 'befragungen';

/** Clients and counsellors fill in what is released or addressed to them. */
export const PARTICIPATE_APP = 'participate';
/** Counsellors release questionnaires to a client and read the answers. */
export const CASE_APP = 'case';
/** Global admins build questionnaires and evaluations, see results and export them. */
export const EDITOR_APP = 'editor';

export const manifest = {
	name: NAME,
	version: '0.1.0',
	contract: 'oriso-addon/v1',
	readme: 'https://raw.githubusercontent.com/BITS-GmbH/ORISO-Addon-Befragungen/main/docs/README.md',
	react: '^19',
	ui: '/ui/entry.js',
	events: ['user.deleted'],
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
			icon: '/ui/icons/editor.svg',
			visibility: 'dynamic'
		}
	],
	health: '/health'
};
