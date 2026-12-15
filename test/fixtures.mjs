/** A small questionnaire with a condition on a question and on a page. */
export const sample = () => ({
	title: 'Erstgespräch',
	description: 'Kurz',
	pages: [
		{
			id: 'p1',
			title: 'Konsum',
			questions: [
				{
					id: 'substance',
					type: 'single',
					label: 'Worum geht es?',
					required: true,
					options: [
						{ id: 'alc', label: 'Alkohol' },
						{ id: 'gam', label: 'Glücksspiel' }
					]
				},
				{ id: 'drinks', type: 'number', label: 'Getränke pro Woche', min: 0, max: 200, showIf: { question: 'substance', anyOf: ['alc'] } },
				{ id: 'note', type: 'textarea', label: 'Anmerkungen' }
			]
		},
		{
			id: 'p2',
			title: 'Glücksspiel',
			showIf: { question: 'substance', anyOf: ['gam'] },
			questions: [
				{
					id: 'games',
					type: 'multi',
					label: 'Welche Spiele?',
					required: true,
					options: [
						{ id: 'slots', label: 'Automaten' },
						{ id: 'sport', label: 'Sportwetten' },
						{ id: 'poker', label: 'Poker' }
					]
				}
			]
		}
	]
});

/**
 * A follow-up questionnaire: the counsellor says at the release whether the client ended the
 * counselling early and for whom it was; the client's questions depend on that.
 */
export const followUp = () => ({
	title: 'Nachbefragung',
	description: 'Nach der Beratung',
	pages: [
		{
			id: 'release',
			title: 'Angaben der Beratung',
			byCounsellor: true,
			questions: [
				{
					id: 'dropout',
					type: 'single',
					label: 'Hat die Person die Beratung abgebrochen?',
					required: true,
					options: [
						{ id: 'yes', label: 'ja', code: '2' },
						{ id: 'no', label: 'nein', code: '1' }
					]
				},
				{
					id: 'tools',
					type: 'multi',
					label: 'Welche Tools hat die Person bekommen?',
					prefill: 'released-tools',
					options: [
						{ id: 'balance', label: 'Motivationswaage' },
						{ id: 'goals', label: 'Ziele', code: 'goals' },
						{ id: 'none', label: 'keine', exclusive: true }
					]
				},
				{
					id: 'relation',
					type: 'single',
					label: 'Beratung für',
					required: true,
					options: [
						{ id: 'self', label: 'Betroffene' },
						{ id: 'relative', label: 'Angehörige' }
					]
				}
			]
		},
		{
			id: 'rating',
			questions: [
				{
					id: 'grade',
					type: 'single',
					label: 'Wie fanden Sie die Beratung?',
					required: true,
					options: [
						{ id: 'good', label: 'gut' },
						{ id: 'bad', label: 'schlecht' }
					]
				}
			]
		},
		{
			id: 'why',
			showIf: { question: 'dropout', anyOf: ['yes'] },
			questions: [{ id: 'reason', type: 'textarea', label: 'Warum haben Sie abgebrochen?', required: true }]
		},
		{
			id: 'relatives',
			showIf: { question: 'relation', anyOf: ['relative'] },
			questions: [{ id: 'effects', type: 'textarea', label: 'Was hat sich für Sie verändert?' }]
		}
	]
});
