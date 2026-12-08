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
