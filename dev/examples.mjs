// Example questionnaires for the local preview. Placeholders: delphi provides the real ones.

export const exampleInstrument = {
	title: 'Beispiel: Kurzfragebogen zum Konsum',
	description: 'Platzhalter, bis delphi die drei Fragebögen für die Beratung liefert.',
	intro: 'Die folgenden Fragen helfen Ihrer Beraterin / Ihrem Berater, Ihre Situation besser einzuschätzen. Die Beantwortung dauert etwa fünf Minuten.',
	pages: [
		{
			id: 'p-topic',
			title: 'Worum geht es?',
			questions: [
				{
					id: 'topic',
					type: 'single',
					label: 'Um welches Verhalten geht es Ihnen vor allem?',
					required: true,
					options: [
						{ id: 'alcohol', label: 'Alkohol' },
						{ id: 'cannabis', label: 'Cannabis' },
						{ id: 'gambling', label: 'Glücksspiel' },
						{ id: 'media', label: 'Medienkonsum' },
						{ id: 'other', label: 'Etwas anderes' }
					]
				},
				{ id: 'topic-other', type: 'text', label: 'Was genau?', showIf: { question: 'topic', anyOf: ['other'] } },
				{ id: 'since', type: 'dropdown', label: 'Seit wann beschäftigt Sie das?', options: [
					{ id: 'm6', label: 'Weniger als 6 Monate' },
					{ id: 'y1', label: '6 bis 12 Monate' },
					{ id: 'y5', label: '1 bis 5 Jahre' },
					{ id: 'more', label: 'Länger als 5 Jahre' }
				] }
			]
		},
		{
			id: 'p-alcohol',
			title: 'Alkohol',
			showIf: { question: 'topic', anyOf: ['alcohol'] },
			questions: [
				{ id: 'days', type: 'number', label: 'An wie vielen Tagen der letzten Woche haben Sie getrunken?', required: true, min: 0, max: 7 },
				{ id: 'situations', type: 'multi', label: 'In welchen Situationen trinken Sie vor allem?', options: [
					{ id: 'alone', label: 'Allein zu Hause' },
					{ id: 'friends', label: 'Mit Freund:innen' },
					{ id: 'stress', label: 'Bei Stress oder Ärger' },
					{ id: 'work', label: 'Nach der Arbeit' }
				] }
			]
		},
		{
			id: 'p-goal',
			title: 'Ihr Anliegen',
			questions: [
				{ id: 'goal', type: 'textarea', label: 'Was möchten Sie mit der Beratung erreichen?', help: 'Beschreiben Sie es in Ihren eigenen Worten.' }
			]
		}
	]
};

export const exampleEvaluation = {
	title: 'Beispiel: Zufriedenheit mit der Online-Beratung',
	description: 'Eine kurze, anonyme Befragung zur Verbesserung von DigiSucht.',
	intro: '',
	pages: [
		{
			id: 'p-1',
			title: '',
			questions: [
				{ id: 'satisfied', type: 'single', label: 'Wie zufrieden sind Sie insgesamt mit der Beratung?', required: true, options: [
					{ id: '5', label: 'Sehr zufrieden' },
					{ id: '4', label: 'Zufrieden' },
					{ id: '3', label: 'Teils, teils' },
					{ id: '2', label: 'Unzufrieden' },
					{ id: '1', label: 'Sehr unzufrieden' }
				] },
				{ id: 'why', type: 'textarea', label: 'Was hat Ihnen gefehlt?', showIf: { question: 'satisfied', anyOf: ['1', '2', '3'] } },
				{ id: 'recommend', type: 'single', label: 'Würden Sie DigiSucht weiterempfehlen?', options: [
					{ id: 'yes', label: 'Ja' },
					{ id: 'no', label: 'Nein' },
					{ id: 'unsure', label: 'Weiß nicht' }
				] }
			]
		}
	]
};
