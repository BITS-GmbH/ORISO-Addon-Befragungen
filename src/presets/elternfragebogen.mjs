// "Elternfragebogen" of DigiSucht (delphi, 9 Dec 2026): counsellors release it to parents who seek
// advice about their child. Variable names and codes follow the specification, so the coded export
// matches what delphi expects.

const option = (id, label, code, extra = {}) => ({ id, label, code: String(code), ...extra });

const fivePoint = (prefix, labels) => labels.map((label, index) => option(`${prefix}${index + 1}`, label, index + 1));

const rating = ['sehr schlecht', 'schlecht', 'mittelmäßig', 'eher gut', 'sehr gut'];

/** A multiple choice whose options are exported as 1 (selected) and 0 (not selected). */
const checklist = (id, label, options) => ({
	id,
	type: 'multi',
	label,
	help: '',
	required: true,
	selectedCode: '1',
	unselectedCode: '0',
	options
});

export const elternfragebogen = {
	key: 'digisucht-elternfragebogen',
	kind: 'instrument',
	definition: {
		title: 'Elternfragebogen',
		description: 'Angaben zu Ihrem Kind und Ihrer Familie, damit Ihre Beraterin / Ihr Berater Sie gut unterstützen kann.',
		intro:
			'Mithilfe der folgenden Fragen möchte sich Ihre Beraterin / Ihr Berater ein möglichst genaues Bild über Ihre aktuelle Situation machen. So können sie Sie optimal unterstützen. Ihre Angaben werden selbstverständlich streng vertraulich behandelt.',
		outro: 'Vielen Dank für Ihre Angaben! Wenden Sie sich bei Fragen gerne jederzeit an Ihre Beraterin / Ihren Berater.',
		export: { fileName: 'digisucht_elternfragebogen', delimiter: ',', missing: { choice: '', multi: '', number: '', text: '' } },
		pages: [
			{
				id: 'kind',
				title: 'Angaben zum Kind',
				questions: [
					{
						id: 'kind_info',
						type: 'info',
						label: 'Ihr Kind',
						help: 'Bitte machen Sie einige Angaben zu Ihrem Kind, auf das sich Ihr Beratungsbedarf in erster Linie bezieht.'
					},
					{ id: 'kind_name', type: 'text', variable: 'kind_name', label: 'Vorname oder Spitzname Ihres Kindes', help: '', required: true },
					{
						id: 'kind_rolle',
						type: 'dropdown',
						variable: 'kind_rolle',
						label: 'Ihr Kind ist Ihr …',
						help: '',
						required: true,
						options: [
							option('rolle1', 'Sohn', 1),
							option('rolle2', 'Tochter', 2),
							option('rolle3', 'Stiefsohn', 3),
							option('rolle4', 'Stieftochter', 4),
							option('rolle5', 'Sonstige', 5)
						]
					},
					{ id: 'kind_alter', type: 'number', variable: 'kind_alter', label: 'Alter Ihres Kindes', help: 'in Jahren', required: true, min: 0, max: 99 },
					{
						id: 'kind_gender',
						type: 'dropdown',
						variable: 'kind_gender',
						label: 'Gender Ihres Kindes',
						help: '',
						required: true,
						options: [option('gender1', 'männlich', 1), option('gender2', 'weiblich', 2), option('gender3', 'sonstiges / divers', 3)]
					},
					{
						id: 'kind_taetigkeit',
						type: 'dropdown',
						variable: 'kind_taetigkeit',
						label: 'Aktuelle Tätigkeit Ihres Kindes',
						help: '',
						required: true,
						options: [
							option('taetigkeit1', 'Schüler/-in', 1),
							option('taetigkeit2', 'in einer Berufsausbildung', 2),
							option('taetigkeit3', 'Student/-in', 3),
							option('taetigkeit4', 'berufstätig', 4),
							option('taetigkeit5', 'erwerbslos', 5),
							option('taetigkeit6', 'sonstiges', 6)
						]
					},
					{
						id: 'kind_wohnen',
						type: 'dropdown',
						variable: 'kind_wohnen',
						label: 'Wohnsituation Ihres Kindes',
						help: '',
						required: true,
						options: [
							option('wohnen1', 'im gemeinsamen Haushalt', 1),
							option('wohnen2', 'alleinlebend', 2),
							option('wohnen3', 'bei einem anderen Elternteil', 3),
							option('wohnen4', 'in einer Einrichtung / betreutes Wohnen', 4),
							option('wohnen5', 'sonstiges', 5)
						]
					},
					{
						id: 'kind_sonst_txt',
						type: 'textarea',
						variable: 'kind_sonst_txt',
						label: 'Bei Bedarf können Sie hier Informationen zu weiteren Kindern oder weiteren relevanten Personen in Ihrem familiären Umfeld eintragen.',
						help: '',
						required: false
					}
				]
			},
			{
				id: 'ereignisse',
				title: 'Besondere Ereignisse',
				questions: [
					{
						id: 'ereignis',
						type: 'single',
						variable: 'ereignis',
						label: 'Gab es besondere Ereignisse, die mit dem Auftreten des Problemverhaltens zusammenhängen könnten?',
						help: '',
						required: true,
						options: [option('ereignis_nein', 'nein', 2), option('ereignis_ja', 'ja, und zwar:', 1)]
					},
					{
						...checklist('ereignis_welche', 'Welche Ereignisse?', [
							option('tod', 'Tod eines Familienangehörigen', 1, { variable: 'ereignis_tod' }),
							option('trennung_eltern', 'Trennung der Eltern', 2, { variable: 'ereignis_trennung_eltern' }),
							option('trennung_geschwister', 'Trennung von Geschwistern', 3, { variable: 'ereignis_trennung_geschwister' }),
							option('krank_kind', 'Schwere Erkrankung des Kindes', 4, { variable: 'ereignis_krank_kind' }),
							option('krank_angeho', 'Schwere Erkrankung eines Familienmitglieds', 5, { variable: 'ereignis_krank_angeho' }),
							option('pflegefamilie', 'Aufenthalt in Pflegefamilie', 6, { variable: 'ereignis_pflegefamilie' }),
							option('wohnort', 'Wohnortwechsel', 7, { variable: 'ereignis_wohnort' }),
							option('ereignis_sonst', 'sonstige Ereignisse (bitte beschreiben)', 8, { variable: 'ereignis_sonst_txt', other: true })
						]),
						showIf: { question: 'ereignis', anyOf: ['ereignis_ja'] }
					}
				]
			},
			{
				id: 'problembereiche',
				title: 'Angaben zu Problembereichen',
				questions: [
					{
						id: 'problem',
						type: 'matrix',
						label: 'In welchem Bereich zeigt Ihr Kind hauptsächlich das problematische Verhalten? Welcher Bereich ist somit für Ihre Beratungsanfrage zentral?',
						help: 'Bitte geben Sie für jeden Bereich an, ob Probleme vorhanden sind.',
						required: true,
						rows: [
							{
								id: 'problem_verhalten',
								label: 'Mediennutzung / Verhaltenssüchte (z. B. Computernutzung, Spielekonsolen, Glücksspiel etc.)',
								variable: 'problem_verhalten'
							},
							{ id: 'problem_substanz', label: 'Substanzkonsum (z. B. Alkohol, Cannabis, sonstige Drogen etc.)', variable: 'problem_substanz' }
						],
						options: [option('problem_ja', 'ja', 1), option('problem_nein', 'nein', 2)]
					}
				]
			},
			{
				id: 'medien',
				title: 'Mediennutzung / Glücksspiele',
				questions: [
					{
						id: 'verhalten',
						type: 'matrix',
						label: 'Wie schätzen Sie das Verhalten Ihres Kindes in den folgenden Bereichen ein?',
						help:
							'Computernutzung: private Nutzung (z. B. für Internet oder Spiele), ohne Schulaufgaben o. ä. Mobile Geräte: Smartphone, Handy, Tablet. Glücksspiele: z. B. Glücksspielautomaten, Sportwetten, Onlinecasinos.',
						required: true,
						rows: [
							{ id: 'verhalten_tv', label: 'Fernsehnutzung', variable: 'verhalten_tv' },
							{ id: 'verhalten_pc', label: 'Nutzung von Computern & Spielekonsolen', variable: 'verhalten_pc' },
							{ id: 'verhalten_mobil', label: 'Nutzung von mobilen Geräten', variable: 'verhalten_mobil' },
							{ id: 'verhalten_glueck', label: 'Glücksspiele', variable: 'verhalten_glueck' }
						],
						options: fivePoint('verhalten', ['unproblematisch', 'eher unproblematisch', 'weiß ich nicht', 'eher problematisch', 'sehr problematisch'])
					},
					{
						id: 'verhalten_sonst_txt',
						type: 'textarea',
						variable: 'verhalten_sonst_txt',
						label: 'Bitte machen Sie ggf. nähere Angaben zur Mediennutzung und/oder zum Glücksspielverhalten Ihres Kindes.',
						help: 'Bitte erläutern Sie kurz in Stichpunkten das Problemverhalten. Wie äußern sich die Probleme hauptsächlich?',
						required: false
					}
				]
			},
			{
				id: 'substanzen',
				title: 'Substanzkonsum',
				questions: [
					{
						id: 'substanz',
						type: 'matrix',
						label: 'Konsumiert Ihr Kind Alkohol, Cannabis und / oder andere Drogen?',
						help: '',
						required: true,
						rows: [
							{ id: 'substanz_alk', label: 'Alkoholkonsum', variable: 'substanz_alk' },
							{ id: 'substanz_can', label: 'Cannabiskonsum', variable: 'substanz_can' },
							{ id: 'substanz_andere', label: 'Konsum anderer Substanzen', variable: 'substanz_andere' }
						],
						options: fivePoint('substanz', ['sicher nein', 'wahrscheinlich nein', 'weiß ich nicht', 'wahrscheinlich ja', 'sicher ja'])
					},
					{
						id: 'substanz_sonst_txt',
						type: 'textarea',
						variable: 'substanz_sonst_txt',
						label: 'Bitte machen Sie ggf. weitere Angaben zum Substanzkonsum.',
						help: 'Wie häufig konsumiert Ihr Kind die genannten Substanzen? Bei welchen Gelegenheiten, in welchen Situationen? (Bitte kurz in Stichpunkten)',
						required: false
					}
				]
			},
			{
				id: 'klima',
				title: 'Familienklima',
				questions: [
					{
						id: 'klima_familie',
						type: 'single',
						variable: 'klima_familie',
						label: 'Wie würden Sie allgemein das Klima innerhalb Ihrer Familie bewerten?',
						help: '',
						required: true,
						options: fivePoint('klima', rating)
					},
					{
						id: 'beziehung_kind',
						type: 'single',
						variable: 'beziehung_kind',
						label: 'Wie würden Sie insbesondere Ihre Beziehung zu Ihrem Kind bewerten, mit dem das genannte Problem vorliegt?',
						help: '',
						required: true,
						options: fivePoint('beziehung', rating)
					}
				]
			},
			{
				id: 'eltern',
				title: 'Mediennutzung / Substanzkonsum des Elternteils',
				questions: [
					{
						id: 'eltern_info',
						type: 'info',
						label: 'Ihr eigener Umgang mit Substanzen und Medien',
						help:
							'Nachdem Sie einige zentrale Angaben zur Ausgangslage und zum Problemverhalten Ihres Kindes gemacht haben, möchten wir Sie bitten, einige Angaben zu Ihrer eigenen Person zu machen.'
					},
					{
						id: 'eltern_konsum_alk',
						type: 'dropdown',
						variable: 'eltern_konsum_alk',
						label: 'Wie oft haben Sie in den letzten 7 Tagen Alkohol getrunken?',
						help: '',
						required: true,
						options: [
							option('alk0', 'an keinem Tag', 0),
							option('alk1', 'an 1 Tag', 1),
							...[2, 3, 4, 5, 6, 7].map((days) => option(`alk${days}`, `an ${days} Tagen`, days)),
							option('alk99', 'keine Angabe', 99)
						]
					},
					{
						id: 'eltern_konsum_drogen',
						type: 'single',
						variable: 'eltern_konsum_drogen',
						label: 'Haben Sie in den letzten 12 Monaten Drogen (z. B. Cannabis) konsumiert?',
						help: '',
						required: true,
						options: [option('drogen_ja', 'ja', 1), option('drogen_nein', 'nein', 2), option('drogen_ka', 'keine Angabe', 99)]
					},
					{
						id: 'eltern_konsum_drogen_sonst_txt',
						type: 'text',
						variable: 'eltern_konsum_drogen_sonst_txt',
						label: 'Wenn ja, welche, wie häufig? (freiwillige Angabe)',
						help: '',
						required: false,
						showIf: { question: 'eltern_konsum_drogen', anyOf: ['drogen_ja'] }
					},
					{
						id: 'eltern_konsum_glueck',
						type: 'single',
						variable: 'eltern_konsum_glueck',
						label: 'Haben Sie selbst in den letzten 30 Tagen an Glücksspielen (z. B. im Casino, an Geldspielautomaten) teilgenommen?',
						help: '',
						required: true,
						options: [option('glueck_ja', 'ja', 1), option('glueck_nein', 'nein', 2), option('glueck_ka', 'keine Angabe', 99)]
					}
				]
			},
			{
				id: 'unterstuetzung',
				title: 'Bisherige Unterstützung',
				questions: [
					checklist('beratung_akt', 'An wen haben Sie sich wegen der eingangs beschriebenen Probleme bereits gewendet?', [
						option('akt_keine', 'Ich habe bisher mit niemandem darüber gesprochen', 1, { variable: 'beratung_akt_keine', exclusive: true }),
						option('akt_umfeld', 'An mein persönliches Umfeld (bspw. Familie, Freunde, Bekannte)', 2, { variable: 'beratung_akt_umfeld' }),
						option('akt_erziehungbs', 'An eine Erziehungsberatungsstelle', 3, { variable: 'beratung_akt_erziehungbs' }),
						option('akt_jugendamt', 'An das Jugendamt', 4, { variable: 'beratung_akt_jugendamt' }),
						option('akt_suchtbs', 'An eine Suchtberatungsstelle', 5, { variable: 'beratung_akt_suchtbs' }),
						option('akt_psychotherapeutin', 'An eine Psychotherapeutin / einen Psychotherapeuten', 6, { variable: 'beratung_akt_psychotherapeutin' }),
						option('akt_aerztin', 'An eine Ärztin / einen Arzt', 7, { variable: 'beratung_akt_aerztin' }),
						option('akt_sonst', 'Sonstiges', 8, { variable: 'beratung_akt_sonst_txt', other: true })
					]),
					checklist(
						'beratung_frueher',
						'Wurde Ihr Kind, auf das sich Ihre Beratungsanfrage bezieht, bereits an einer anderen Stelle beraten oder behandelt?',
						[
							option('frueher_keine', 'Nein, es fand keine Beratung oder Behandlung statt', 1, { variable: 'beratung_frueher_keine', exclusive: true }),
							option('frueher_erziehungsbs', 'Ja, in einer Erziehungsberatungsstelle vor Ort', 2, { variable: 'beratung_frueher_erziehungsbs' }),
							option('frueher_suchtbs', 'Ja, in einer Suchtberatungsstelle vor Ort', 3, { variable: 'beratung_frueher_suchtbs' }),
							option('frueher_psychotherapie', 'Ja, im Rahmen einer ambulanten Behandlung / Psychotherapie', 4, { variable: 'beratung_frueher_psychotherapie' }),
							option('frueher_station', 'Ja, im Rahmen einer stationären Behandlung', 5, { variable: 'beratung_frueher_station' }),
							option('frueher_sonst', 'Sonstiges', 6, { variable: 'beratung_frueher_sonst_txt', other: true })
						]
					)
				]
			}
		]
	}
};
