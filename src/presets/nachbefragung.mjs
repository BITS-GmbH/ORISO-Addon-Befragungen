// The "Nachbefragung (t1)" of DigiSucht after delphi's specification of 9 December 2026, with its
// variable names and codes: right after the end of the counselling, one questionnaire for persons
// affected (section 2.2) and relatives (2.3), which share most items. Where this file had to decide
// something the specification leaves open, the comment says "Decision".
//
// The counsellor fills in the first page at the release: whether the client broke off the
// counselling, for whom it was, the problem areas (from the registration) and the tools the client
// was given (from the Beratungstools add-on). The client's questions depend on these answers. The
// counsellor reads the answers only if the client agrees in the last question (`shareIf`).

const option = (id, label, code, extra = {}) => ({ id, label, code: String(code), ...extra });
const single = (id, label, options, extra = {}) => ({ id, type: 'single', variable: id, label, help: '', required: true, options, ...extra });
/** Radio buttons as [code, text]. */
const coded = (id, label, entries, extra = {}) => single(id, label, entries.map(([code, text]) => option(`${id}_${code}`, text, code)), extra);
const yesNo = (id, label, extra = {}) => coded(id, label, [[2, 'ja'], [1, 'nein']], extra);
/** Check boxes: 2 selected, 1 not selected, 9 not shown; an unused text field stays empty. */
const multi = (id, label, options, extra = {}) => ({
	id,
	type: 'multi',
	label,
	help: '',
	required: true,
	selectedCode: '2',
	unselectedCode: '1',
	emptyText: '',
	options,
	...extra
});
const number = (id, variable, label, min, max, extra = {}) => ({ id, type: 'number', variable, label, help: '', required: true, min, max, ...extra });
const info = (id, label, help = '', extra = {}) => ({ id, type: 'info', label, help, ...extra });
// Decision: open text questions are optional; the specification makes every question required
// unless it says otherwise, but required free text mostly gives filler.
const textarea = (id, label, extra = {}) => ({ id, type: 'textarea', variable: id, label, help: '', required: false, ...extra });
const two = (value) => String(value).padStart(2, '0');
/** Several statements on one scale: `columns` as [code, text], `rows` as [variable, text, showIf]. */
const grid = (id, label, columns, rows, extra = {}) => ({
	id,
	type: 'matrix',
	label,
	help: '',
	required: true,
	rows: rows.map(([variable, text, showIf]) => ({ id: variable, variable, label: text, ...(showIf ? { showIf } : {}) })),
	options: columns.map(([code, text]) => option(`${id}_c${code}`, text, code)),
	...extra
});

// ---------------------------------------------------------------------------------------------
// The counsellor's page

const SELF = { question: 'beratung_fuer', anyOf: ['fuer_selbst'] };
const RELATIVES = { question: 'beratung_fuer', anyOf: ['fuer_angehoerige', 'fuer_eltern'] };
const BROKEN_OFF = { question: 'beratung_abgebrochen', anyOf: ['beratung_abgebrochen_2'] };

/** The topics of ORISO, in the order of the problem areas of the specification (problem_belastung_01 …). */
const TOPICS = [
	['Alkohol', 'durch den Konsum von Alkohol'],
	['Schmerzmittel (Opioide)', 'durch den Konsum von Schmerzmitteln (Opioiden)'],
	['Cannabis', 'durch den Konsum von Cannabis (Haschisch, Marihuana, Cannabinoide)'],
	['Beruhigungsmittel', 'durch den Konsum von Beruhigungsmitteln (Hypnotika / Sedativa)'],
	['Kokain', 'durch den Konsum von Kokain'],
	['Aufputschmittel / Amphetamine (Crystal)', 'durch den Konsum von Aufputschmitteln / Amphetaminen (z. B. Speed, Ecstasy, Crystal)'],
	['Halluzinogene', 'durch den Konsum von Halluzinogenen (z. B. LSD, Pilze)'],
	['Tabak', 'durch den Konsum von Tabak'],
	['flüchtige Lösungsmittel', 'durch den Konsum von flüchtigen Lösungsmitteln (z. B. Klebstoffe)'],
	['andere Substanzen / multipler Substanzkonsum', 'durch den Konsum von anderen Substanzen / multipler Substanzkonsum'],
	['Glücksspiele', 'durch Probleme mit Glücksspielen (z. B. Spielautomaten, Online-Casino, Sportwetten)'],
	['Mediennutzung', 'durch Probleme mit Mediennutzung (z. B. Videospiele, Smartphone, Computer)'],
	['Essverhalten', 'durch Probleme mit dem Essverhalten (z. B. Bulimie, Anorexie)'],
	['anderes Problem', 'durch ein anderes Problem']
].map(([label, burden], index) => ({ id: `problem${two(index + 1)}`, label, burden, slot: two(index + 1) }));
/**
 * What in the client's Einstiegsbefragung (preset `digisucht-einstiegsbefragung`) names problem area
 * n, as "question=option": the topic of the release, the substances consumed problematically
 * (`subcode`, by code) and the behaviours (`problz`).
 */
const FROM_EINSTIEG = [
	[100],
	[111, 112, 113, 114, 115],
	[121, 122],
	[131, 132, 133, 134],
	[141, 142],
	[151, 152, 153, 154, 155],
	[161, 162, 163, 164],
	[170],
	[180],
	[199, 190],
	['problz1'],
	['problz2'],
	['problz3'],
	['problz_andere']
].map((entries, index) => [
	`thema=thema${two(index + 1)}`,
	...entries.map((entry) => (typeof entry === 'number' ? `subcode=sub${entry}` : `problz=${entry}`))
]);
const problem = (...numbers) => ({ question: 'problembereiche', anyOf: numbers.map((entry) => `problem${two(entry)}`) });
const SUBSTANCE_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The substances of the questions on consumption: [label in "An wie vielen Tagen …", label of a row]. */
const SUBSTANCES = [
	['Alkohol', 'Alkohol', 'Alkohol'],
	['Schmerzmittel (Opioide)', 'Schmerzmittel (Opioide)', 'Schmerzmitteln (Opioide)'],
	['Cannabis', 'Cannabis (Haschisch, Marihuana, Cannabinoide)', 'Cannabis (Haschisch, Marihuana, Cannabinoiden)'],
	['Beruhigungsmittel', 'Beruhigungsmittel (Hypnotika / Sedativa)', 'Beruhigungsmitteln (Hypnotika / Sedativa)'],
	['Kokain', 'Kokain', 'Kokain'],
	['Aufputschmittel', 'Aufputschmittel / Amphetamine (z. B. Speed, Ecstasy, Crystal)', 'Aufputschmitteln / Amphetaminen (z. B. Speed, Ecstasy, Crystal)'],
	['Halluzinogene', 'Halluzinogene (z. B. LSD, Pilze)', 'Halluzinogenen (z. B. LSD, Pilze)'],
	['Tabak', 'Tabak', 'Tabak'],
	['flüchtige Lösungsmittel', 'flüchtige Lösungsmittel (z. B. Klebstoffe)', 'flüchtigen Lösungsmitteln (z. B. Klebstoffe)'],
	['andere Substanzen', 'andere Substanzen / multipler Substanzkonsum', 'anderen Substanzen / multipler Substanzkonsum']
].map(([short, label, dative], index) => ({ short, label, dative, slot: two(index + 1), number: index + 1 }));
/** The client's own answer "on how many of the last 30 days" for substance `n` (1 to 10). */
const days30 = (n) => `substanz30_${two(n)}`;
const consumed = (n) => ({ question: days30(n), op: 'gt', value: 0 });

/**
 * The tools of the Beratungstools add-on in the order of the specification (nutzen_tool_1 …):
 * the counsellor's options carry the add-on's title and id, so the release form chooses the tools
 * the client was given; the client's question uses the specification's wording.
 */
const TOOLS = [
	['goals', 'Ausgangssituation und Ziele', 'Ausgangssituation und Ziele'],
	['consumption-diary', 'Konsumtagebuch', 'Konsumtagebuch'],
	['risk-situations', 'Risikosituationen und Kontrollstrategien', 'Risikosituation und Strategien'],
	['balance', 'Motivationswaage', 'Motivationswaage'],
	['emergency-kit', 'Notfallkoffer', 'Notfallkoffer'],
	['active', 'Aktiv sein', 'Aktiv sein'],
	['relatives-diary', 'Tagebuch für Angehörige', 'Tagebuch für Angehörige'],
	['traffic-light', 'Ampelmodell', 'Ampelmodell'],
	['positive-perception', 'Positives Wahrnehmen', 'Positives Wahrnehmen']
].map(([id, title, text], index) => ({ id, title, text, number: index + 1, released: { question: 'tools_frei', anyOf: [`tool_${index + 1}`] } }));
const ANY_TOOL = { question: 'tools_frei', anyOf: TOOLS.map(({ number: n }) => `tool_${n}`) };

// ---------------------------------------------------------------------------------------------
// Scales

const HELPED = [[4, 'sehr geholfen'], [3, 'ziemlich geholfen'], [2, 'mittelmäßig geholfen'], [1, 'wenig geholfen'], [0, 'gar nicht geholfen']];
const NOT_USED = [8, 'habe ich nicht genutzt'];
const AUDIT_FREQUENCY = [[0, 'nie'], [1, 'seltener als einmal im Monat'], [2, 'einmal im Monat'], [3, 'einmal in der Woche'], [4, 'täglich oder fast täglich']];
const AUDIT_EVER = [[0, 'nein'], [2, 'ja, aber nicht im letzten Jahr'], [4, 'ja, im letzten Jahr']];
const SDS_FREQUENCY = [[0, 'beinahe nie'], [1, 'manchmal'], [2, 'oft'], [3, 'immer oder fast immer']];
const LESS_MORE = [[0, 'deutlich seltener'], [1, 'etwas seltener'], [2, 'genauso oft'], [3, 'etwas häufiger'], [4, 'deutlich häufiger']];

// ---------------------------------------------------------------------------------------------
// The last seven days: day 1 is seven days ago, day 7 is yesterday

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const week = (prefix, label) => ({
	id: prefix,
	type: 'matrix',
	label,
	help: '',
	required: true,
	rows: DAYS.map((day) => ({ id: `${prefix}_${day}`, label: day === 7 ? 'gestern' : `vor ${8 - day} Tagen`, variable: `${prefix}_${day}`, daysAgo: 8 - day })),
	options: [option(`${prefix}_ja`, 'ja', 2), option(`${prefix}_nein`, 'nein', 1)]
});
/** Grams of pure alcohol in a drink of `ml` millilitres with `percent` Vol.-%. */
const grams = (ml, percent) => Math.round(ml * (percent / 100) * 0.8 * 100) / 100;
/** The amounts of each day with consumption; `rows` as [end of the variable name, text, weight]. */
const amounts = (prefix, label, help, unit, rows, total) =>
	DAYS.map((day) => ({
		id: `${prefix}_${day}_menge`,
		type: 'numbers',
		label,
		help,
		required: true,
		need: 'any',
		day: { question: prefix, daysAgo: 8 - day },
		rows: rows.map(([suffix, text, weight]) => ({
			id: `${prefix}_${day}_${suffix}`,
			variable: `${prefix}_${day}_${suffix}`,
			label: text,
			unit,
			min: 1,
			max: 98,
			...(weight ? { weight } : {})
		})),
		...(total ? { total: { variable: `${prefix}_${day}_${total}`, label: 'Gramm Reinalkohol' } } : {}),
		showIf: { question: prefix, row: `${prefix}_${day}`, anyOf: [`${prefix}_ja`] }
	}));

// ---------------------------------------------------------------------------------------------
// Games and kinds of help

const ON_SITE = 'Glücksspiele vor Ort';
const ONLINE = 'Online-Glücksspiele';
const GAMES = [
	[ON_SITE, 'Geldspielautomaten in Spielhallen'],
	[ON_SITE, 'Geldspielautomaten in der Gastronomie'],
	[ON_SITE, 'Kleines Spiel in der Spielbank (Glücksspielautomaten)'],
	[ON_SITE, 'Großes Spiel in der Spielbank (Roulette, Kartenspiele)'],
	[ON_SITE, 'Sportwetten'],
	[ON_SITE, 'Pferdewetten'],
	[ON_SITE, 'Lotterien (z. B. Lotto 6 aus 49, Eurojackpot)'],
	[ON_SITE, 'Andere Glücksspiele vor Ort'],
	[ONLINE, 'Automatenspiel im Online-Casino'],
	[ONLINE, 'Andere Spiele im Online-Casino (ohne Online-Poker)'],
	[ONLINE, 'Online-Poker'],
	[ONLINE, 'Online-Sportwetten'],
	[ONLINE, 'Online-Pferdewetten'],
	[ONLINE, 'Online-Lotterien'],
	[ONLINE, 'Andere Online-Glücksspiele']
];

/** Kinds of help (suchthilfe_1 … / suchthilfe_angeho_1 …); "another one" asks for its name. */
const helps = (id, prefix, label, extra = {}) =>
	multi(
		id,
		label,
		[
			...[
				'Sucht- oder Drogenberatungsstelle',
				'Psychotherapeut/-in',
				'Psychiater/-in',
				'anderer Arzt / andere Ärztin',
				'Krankenhaus / Rehabilitations-Einrichtung',
				'Jugendamt / eine Einrichtung der Jugendhilfe',
				'Selbsthilfegruppe'
			].map((text, index) => option(`${id}_${index + 1}`, text, index + 1, { variable: `${prefix}_${index + 1}` })),
			option(`${id}_andere`, 'Eine andere Einrichtung/Institution', 9, { variable: `${prefix}_txt`, other: true })
		],
		{ help: 'Mehrfachauswahl möglich.', ...extra }
	);

const INTRO =
	'Sie haben die Beratung auf der DigiSucht Plattform abgeschlossen. Wir würden gerne von Ihnen wissen, wie Sie die Beratung einschätzen und ob Ihnen die Beratung weitergeholfen hat. Die Befragung dauert circa 5-10 Minuten. Die Teilnahme ist freiwillig und Ihre Angaben werden anonym ausgewertet. Vielen Dank für Ihre Unterstützung!';

export const nachbefragung = {
	key: 'digisucht-nachbefragung-t1',
	kind: 'instrument',
	definition: {
		title: 'Nachbefragung (t1)',
		description: 'Fragen zur Beratung direkt nach ihrem Abschluss, für Betroffene und Angehörige.',
		intro: INTRO,
		// 2.2.7: the closing text depends on the consent to the second Nachbefragung.
		outro: 'Vielen Dank für Ihre Teilnahme an der Nachbefragung. Wir wünschen Ihnen alles Gute!',
		closings: [
			{
				showIf: { question: 'einwilligung_nachbefragung', anyOf: ['einwilligung_nachbefragung_2'] },
				text: 'Vielen Dank für Ihre Bereitschaft, an der zweiten Nachbefragung teilzunehmen. Wir werden uns in 6 Monaten bei Ihnen melden. Bis dahin wünschen wir Ihnen alles Gute!'
			}
		],
		numbered: true,
		// 2.1.1, the invitation e-mail. [Benutzername] is the platform's placeholder. Decision: the
		// sentence with the link and the link itself are left out; the platform puts the button and
		// the whole link under the text, so they come before the greeting, not after it.
		invitation: {
			subject: 'Feedback zur Beratung auf der DigiSucht Plattform',
			text: [
				'Liebe/r {{username}},',
				'Sie haben die Beratung auf der DigiSucht Plattform abgeschlossen. Wir möchten gerne von Ihnen wissen, wie Sie die Beratung einschätzen und ob sie Ihnen dabei helfen konnte, Ihre Probleme zu bewältigen.',
				'Die Befragung dauert circa 5-10 Minuten. Die Teilnahme ist freiwillig und Ihre Angaben werden anonym ausgewertet. Mit Ihrer Rückmeldung helfen Sie uns, die Beratung weiterzuentwickeln und zu verbessern.',
				'Vielen Dank für Ihre Rückmeldung!',
				'Viele Grüße\nIhr DigiSucht-Team'
			].join('\n\n')
		},
		// Introduction: the same e-mail once more after 7 days without an answer, then no more.
		remindAfterDays: 7,
		// The counsellor reads the answers only with the client's consent (einwilligung_datenweitergabe = ja).
		shareIf: { question: 'einwilligung_datenweitergabe', anyOf: ['einwilligung_datenweitergabe_2'] },
		export: { fileName: 'digisucht_nachbefragung_t1', timepoint: 't1', delimiter: ',', missing: { choice: '9', multi: '9', number: '99', text: '' } },
		pages: [
			{
				id: 'freigabe',
				title: 'Angaben zur Beratung',
				byCounsellor: true,
				questions: [
					info(
						'freigabe_hinweis',
						'Zur Nachbefragung',
						'Die Nachbefragung ist für Ratsuchende, die mindestens eine Woche an der Beratung teilgenommen haben, und wird direkt nach dem Abschluss der Beratung freigegeben.'
					),
					// Decision: the specification's classification "abgebrochen" by the counsellor, as yes / no.
					yesNo('beratung_abgebrochen', 'Hat die ratsuchende Person die Beratung abgebrochen?', {
						help: 'Nur dann wird sie nach dem Grund für den Abbruch gefragt.'
					}),
					single(
						'beratung_fuer',
						'Für wen wurde Beratung gesucht?',
						[
							option('fuer_selbst', 'für sich selbst (direkt betroffen)', 1, { sources: ['SELF_COUNSELLING'] }),
							option('fuer_angehoerige', 'als Angehörige/r', 2, { sources: ['RELATIVE_COUNSELLING'] }),
							option('fuer_eltern', 'als Elternteil', 3, { sources: ['PARENTAL_COUNSELLING'] })
						],
						{ help: 'Aus der Registrierung übernommen, falls dort angegeben. Direkt Betroffene und Angehörige bekommen unterschiedliche Fragen.', prefill: 'registration-relation' }
					),
					// "Registrierung und/oder Einstiegsbefragung": the topic of the registration and the problem
					// areas of the client's newest Einstiegsbefragung are preselected; the counsellor confirms them.
					// Decision: the Einstiegsbefragung counts only once sent (and readable by the counsellor);
					// before that only its release (the topic) does. Relatives name no problem areas there.
					multi(
						'problembereiche',
						'In welchen Bereichen lagen zu Beginn der Beratung Probleme vor?',
						TOPICS.map(({ id, label, slot }, index) => option(id, label, Number(slot), { variable: `problembereich_${slot}`, sources: FROM_EINSTIEG[index] })),
						{
							help: 'Vorausgewählt aus dem Thema der Registrierung und der Einstiegsbefragung der ratsuchenden Person. Bitte prüfen und ergänzen. Danach richten sich die Fragen zur Belastung und zum Konsum.',
							prefill: 'registration-topic',
							prefillFrom: 'digisucht-einstiegsbefragung'
						}
					),
					multi(
						'tools_frei',
						'Welche Tools wurden für die ratsuchende Person freigeschaltet?',
						[
							...TOOLS.map(({ id, title, number: n }) => option(`tool_${n}`, title, id, { variable: `tool_frei_${n}` })),
							option('tool_keines', 'Keines der Tools', 0, { variable: 'tool_frei_0', exclusive: true })
						],
						{ help: 'Aus den Beratungstools übernommen. Nur diese Tools werden bewertet; ohne Tools entfallen die Fragen dazu.', prefill: 'released-tools' }
					)
				]
			},

			// 2.2.2 Breaking off the counselling (2.3.2: items 1 and 2 as well)
			{
				id: 'abbruch',
				title: 'Fragen zum Abbruch der Beratung',
				showIf: BROKEN_OFF,
				questions: [
					yesNo('abbruch_beratung', 'Haben Sie die Beratung abgebrochen?'),
					grid(
						'abbruch_grund',
						'Aus welchem Grund haben Sie die Beratung abgebrochen? Bitte bewerten Sie jede Aussage.',
						[[1, 'stimmt'], [0, 'stimmt nicht']],
						[
							'…ich meine Probleme schon bewältigt habe und keine Unterstützung mehr brauche.',
							'…ich meine Probleme momentan doch nicht angehen will.',
							'…es mich frustriert hat, dass ich meine Probleme nicht in der Weise bewältigen konnte, wie ich es mir vorgestellt hatte.',
							'…ich meine Probleme doch alleine bewältigen möchte.',
							'…ich mit der Bedienung der Beratungsapp (z. B. Navigation, unterschiedliche Funktionen) nicht zurechtgekommen bin.',
							'…mir das regelmäßige Bearbeiten der Tools zu anstrengend war.',
							'…mich der Austausch mit meiner Beraterin/meinem Berater nicht weitergebracht hat.',
							'…die Strategien, die im Laufe der Beratung erarbeitet wurden, mir nicht geholfen haben.',
							'…ich jetzt eine Beratungsstelle vor Ort aufsuche.',
							'…ich nur schauen wollte, wie die Beratung funktioniert.'
						].map((text, index) => [`abbruch_grund_${two(index + 1)}`, text]),
						{ help: 'Ich habe die Beratung abgebrochen, weil…', showIf: { question: 'abbruch_beratung', anyOf: ['abbruch_beratung_2'] } }
					),
					textarea('abbruch_grund_txt', '…anderes, und zwar:', { showIf: { question: 'abbruch_beratung', anyOf: ['abbruch_beratung_2'] } }),
					// Decision: asked of everyone the counsellor marked as broken off, also of relatives (2.3.2 names items 1 and 2 only).
					yesNo('wiederaufnahme_beratung', 'Möchten Sie die Beratung zu einem späteren Zeitpunkt wieder aufnehmen?')
				]
			},

			// 2.2.3 / 2.3.3 Rating of the programme
			{
				id: 'bewertung',
				title: 'Fragen zur Beratung',
				questions: [
					// One matrix for both groups (same variables); 2.3.3 words the question for relatives.
					grid(
						'problem_belastung',
						'Zu Beginn der Beratung haben Sie angegeben, in welchen Bereichen Probleme vorliegen. Wie hat sich die Belastung in diesen Bereichen im Laufe der Beratung verändert?',
						[[4, 'hat sich deutlich gebessert.'], [3, 'hat sich etwas gebessert.'], [2, 'ist gleich geblieben.'], [1, 'hat sich etwas verschlimmert.'], [0, 'hat sich deutlich verschlimmert.']],
						TOPICS.map(({ burden, slot }, index) => [`problem_belastung_${slot}`, burden, problem(index + 1)]),
						{
							help: 'Die Belastung…',
							variants: [
								{
									showIf: RELATIVES,
									label:
										'Zu Beginn der Beratung haben Sie angegeben, in welchen Bereichen Ihre Angehörige / Ihr Angehöriger Probleme hat. Wie hat sich die Belastung für Ihre Angehörige / Ihren Angehörigen in diesen Bereichen im Laufe der Beratung verändert?'
								}
							]
						}
					),
					coded('nutzen_beratung', 'Wie sehr hat Ihnen die Beratung auf der DigiSucht Plattform dabei geholfen, Ihre Probleme zu bewältigen?', HELPED, {
						help: 'Die Beratung auf der DigiSucht Plattform hat mir…'
					}),
					grid(
						'nutzen_austausch',
						'Auf der DigiSucht Plattform gibt es verschiedene Möglichkeiten zum Austausch mit den Beratenden. Wie sehr haben Ihnen die einzelnen Formate des Austauschs mit den Beratenden dabei geholfen, Ihre Probleme zu bewältigen?',
						[...HELPED, NOT_USED],
						[
							['nutzen_austausch_1', 'Der Austausch im Text-Chat hat mir…'],
							['nutzen_austausch_2', 'Der Austausch im Video-Chat hat mir…'],
							['nutzen_austausch_3', 'Der Austausch in der Gruppe hat mir…']
						]
					)
				]
			},
			{
				id: 'tools',
				title: 'Fragen zu den Tools',
				// Only the tools the counsellor released; without any the page is skipped.
				showIf: ANY_TOOL,
				questions: [
					info(
						'tools_intro',
						'Auf der DigiSucht Plattform gibt es verschiedene Tools, die bei einer Verhaltensänderung unterstützen sollen. Wie sehr hat Ihnen die Bearbeitung der Tools dabei geholfen, Ihre Probleme zu bewältigen?'
					),
					...TOOLS.flatMap(({ text, number: n, released }) => [
						coded(`nutzen_tool_${n}`, `Das Tool „${text}“ hat mir…`, [...HELPED, NOT_USED], { showIf: released }),
						// Decision: "warum?" only after a rating, not after "habe ich nicht genutzt".
						textarea(`nutzen_tool_${n}_txt`, 'Können Sie kurz beschreiben, warum?', {
							showIf: { question: `nutzen_tool_${n}`, anyOf: HELPED.map(([code]) => `nutzen_tool_${n}_${code}`) }
						})
					])
				]
			},
			{
				id: 'allgemein',
				title: 'Allgemeine Bewertung',
				questions: [
					coded('zufrieden_gesamt', 'Wie zufrieden sind Sie insgesamt mit der Beratung auf der DigiSucht Plattform?', [
						[4, 'sehr zufrieden'],
						[3, 'eher zufrieden'],
						[2, 'mittelmäßig zufrieden'],
						[1, 'eher nicht zufrieden'],
						[0, 'gar nicht zufrieden']
					]),
					textarea('zufrieden_gesamt_txt', 'Warum sind Sie (eher) nicht zufrieden mit der Beratung auf der DigiSucht Plattform?', {
						showIf: { question: 'zufrieden_gesamt', anyOf: ['zufrieden_gesamt_2', 'zufrieden_gesamt_1', 'zufrieden_gesamt_0'] }
					}),
					coded('empfehlung', 'Werden Sie die Beratung auf der DigiSucht Plattform weiterempfehlen?', [
						[3, 'auf jeden Fall'],
						[2, 'wahrscheinlich'],
						[1, 'wahrscheinlich nicht'],
						[0, 'auf keinen Fall'],
						[8, 'weiß ich nicht']
					]),
					textarea('empfehlung_txt', 'Warum nicht?', { showIf: { question: 'empfehlung', anyOf: ['empfehlung_1', 'empfehlung_0'] } }),
					textarea('anmerkungen_beratung_txt', 'Haben Sie noch weitere Anmerkungen zu der Beratung auf der DigiSucht Plattform?')
				]
			},

			// 2.3.4 Effects of the programme (relatives)
			{
				id: 'effekte_angeho',
				title: 'Effekte der Beratung',
				showIf: RELATIVES,
				questions: [
					textarea(
						'programm_effekt_angeho',
						'Beschreiben Sie bitte kurz, was sich für Sie durch Ihre Teilnahme an der Beratung verändert hat. Gibt es Erfahrungen, von denen Sie noch heute profitieren? Was ist Ihnen bezogen auf Ihre Teilnahme besonders in Erinnerung geblieben?'
					),
					{
						id: 'bezskala',
						type: 'slider',
						variable: 'bezskala',
						label: 'Wie würden Sie aktuell die Beziehung zu Ihrer / Ihrem Angehörigen bewerten?',
						help: '',
						required: true,
						min: 0,
						max: 100,
						minLabel: 'sehr schlecht',
						maxLabel: 'sehr gut',
						missing: '999'
					},
					number(
						'angeho_suchtprobleme',
						'30tage_angeho_suchtprobleme',
						'Bitte schätzen Sie: An wie vielen Tagen in den letzten 30 Tagen hatte Ihre Angehörige / Ihr Angehöriger Probleme mit ihrem/seinem Suchtverhalten?',
						0,
						30,
						{ help: 'Anzahl der Tage (0 bis 30).' }
					),
					yesNo('suchthilfe_angeho', 'Nimmt Ihre Angehörige / Ihr Angehöriger aktuell eine suchtbezogene Hilfe in Anspruch (bspw. Beratungsstelle, Klinik, Arzt/Ärztin, Selbsthilfegruppe)?'),
					helps('suchthilfe_angeho_art', 'suchthilfe_angeho', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung Ihre Angehörige / Ihr Angehöriger aktuell nutzt.', {
						showIf: { question: 'suchthilfe_angeho', anyOf: ['suchthilfe_angeho_2'] }
					})
				]
			},

			// 2.2.4 Consumption (affected persons): only the substances among the problem areas
			{
				id: 'konsum',
				title: 'Fragen zu Ihrem Konsum',
				showIf: { all: [SELF, problem(...SUBSTANCE_NUMBERS)] },
				questions: [
					// Decision: one number question per substance instead of one block, so that the
					// following questions can depend on "not consumed in the last 30 days" (0 days).
					...SUBSTANCES.map(({ short, slot, number: n }) =>
						number(days30(n), `30tage_substanz_${slot}`, `An wie vielen Tagen in den letzten 30 Tagen haben Sie ${short} konsumiert?`, 0, 30, {
							help: 'Wenn Sie die Substanz nicht konsumiert haben, tragen Sie bitte eine 0 ein.',
							showIf: problem(n)
						})
					),
					grid(
						'dosis_substanz',
						'Wie hat sich Ihre Dosis bzw. Konsummenge für die folgenden Substanzen im Vergleich zu der Zeit vor der Beratung verändert?',
						[[0, 'deutlich verringert'], [1, 'leicht verringert'], [2, 'nicht verändert'], [3, 'leicht gesteigert'], [4, 'deutlich gesteigert']],
						SUBSTANCES.map(({ label, slot, number: n }) => [`dosis_substanz_${slot}`, label, problem(n)]),
						{ help: 'Im Vergleich zu der Zeit vor der Beratung hat sich meine Dosis bzw. Konsummenge verändert für…' }
					),
					// Decision: one question per substance ("Ich habe den Konsum von [Substanz] eingestellt…"),
					// each only for a substance among the problem areas with 0 days in the last 30.
					...SUBSTANCES.map(({ dative, slot, number: n }) =>
						coded(
							`eingestellt_substanz_${slot}`,
							`Wann haben Sie den Konsum von ${dative} eingestellt?`,
							[[1, 'vor 1 Monat'], [2, 'vor 2 Monaten'], [3, 'vor 3 Monaten'], [4, 'vor 4 Monaten'], [5, 'vor 5 Monaten'], [6, 'vor mehr als 5 Monaten']],
							{ help: `Ich habe den Konsum von ${dative} eingestellt…`, showIf: { all: [problem(n), { question: days30(n), op: 'eq', value: 0 }] } }
						)
					)
				]
			},
			{
				id: 'alkohol_woche',
				title: 'Fragen zu Ihrem Alkoholkonsum',
				showIf: { all: [SELF, problem(1), consumed(1)] },
				questions: [
					week('alktag', 'An welchen der letzten 7 Tage haben Sie Alkohol getrunken?'),
					...amounts(
						'alktag',
						'Wie viel Alkohol haben Sie {tag} getrunken?',
						'Bei Cocktails oder Longdrinks geben Sie die ungefähre Menge der einzelnen enthaltenen Spirituosen an. Wenn Sie eines der genannten Getränke nicht getrunken haben, müssen Sie nichts eintragen.',
						'',
						// Grams of pure alcohol per drink: ml × Vol.-% × 0.8 g/ml, as in the Einstiegsbefragung.
						[
							['bier_kl', 'kleines Bier (0,2 l, ca. 4,8 Vol.-%)', grams(200, 4.8)],
							['bier_mi', 'mittelgroßes Bier (0,33 l, ca. 4,8 Vol.-%)', grams(330, 4.8)],
							['bier_gr', 'großes Bier (0,5 l, ca. 4,8 Vol.-%)', grams(500, 4.8)],
							// Decision: the specification writes "alktag_X_biermiX_"; read as alktag_X_biermix.
							['biermix', 'Biermixgetränke (0,33 l, ca. 2,5 Vol.-%)', grams(330, 2.5)],
							['wein', 'Glas Wein/Sekt (0,1 l, ca. 11 Vol.-%)', grams(100, 11)],
							['lik', 'Glas Likör (4 cl, ca. 20 Vol.-%)', grams(40, 20)],
							['hoch', 'Glas hochprozentiger Alkohol (2 cl, ca. 38 Vol.-%)', grams(20, 38)]
						],
						// Decision: grams per day as alktag_1_gramm … alktag_7_gramm, like alktag1gramm in the Einstiegsbefragung.
						'gramm'
					)
				]
			},
			{
				id: 'audit',
				title: 'Fragen zu Ihrem Alkoholkonsum: die letzten 2 Monate',
				showIf: { all: [SELF, problem(1)] },
				questions: [
					coded('alkaudit_01', 'Wie oft haben Sie in den letzten 2 Monaten alkoholische Getränke zu sich genommen?', [
						[0, 'nie'],
						[1, '1-mal im Monat oder seltener'],
						[2, '2-4-mal im Monat'],
						[3, '2-3-mal in der Woche'],
						[4, '4-mal oder mehr in der Woche']
					]),
					// Decision: as specified, also asked after "nie" in alkaudit_01.
					coded(
						'alkaudit_02',
						'Wenn Sie in den letzten 2 Monaten Alkohol getrunken haben, wie viele Gläser haben Sie dann üblicherweise an einem Tag getrunken?',
						[[0, '1 oder 2'], [1, '3 oder 4'], [2, '5 oder 6'], [3, '7 bis 9'], [4, '10 oder mehr']],
						{ help: 'Ein alkoholisches Getränk ist z. B. ein kleines Glas oder eine Flasche Bier, ein kleines Glas Wein oder Sekt, ein einfacher Schnaps oder ein Glas Likör.' }
					),
					coded('alkaudit_03', 'Wie oft haben Sie in den letzten 2 Monaten 6 oder mehr alkoholische Getränke bei einer Gelegenheit getrunken?', AUDIT_FREQUENCY),
					coded('alkaudit_04', 'Wie oft haben Sie in den letzten 2 Monaten erlebt, dass Sie nicht mehr mit dem Trinken aufhören konnten, nachdem Sie einmal begonnen hatten?', AUDIT_FREQUENCY),
					coded('alkaudit_05', 'Wie oft haben Sie in den letzten 2 Monaten im Zusammenhang mit dem Alkoholtrinken eine Aufgabe nicht erledigt, die man eigentlich von Ihnen erwartet hatte?', AUDIT_FREQUENCY),
					coded('alkaudit_06', 'Wie oft haben Sie in den letzten 2 Monaten morgens Alkohol getrunken, um in Schwung zu kommen?', AUDIT_FREQUENCY),
					coded('alkaudit_07', 'Wie oft fühlten Sie sich in den letzten 2 Monaten schuldig oder hatten ein schlechtes Gewissen aufgrund Ihres Alkoholtrinkens?', AUDIT_FREQUENCY),
					coded('alkaudit_08', 'Wie oft waren Sie in den letzten 2 Monaten aufgrund des Alkoholtrinkens nicht in der Lage, sich an Ereignisse der letzten Nacht zu erinnern?', AUDIT_FREQUENCY),
					coded('alkaudit_09', 'Haben Sie sich oder jemand anders schon einmal verletzt, weil Sie Alkohol getrunken hatten?', AUDIT_EVER),
					coded(
						'alkaudit_10',
						'Hat sich schon einmal ein Verwandter, ein Freund, ein Arzt oder jemand anders über Ihr Alkoholtrinken Sorgen gemacht oder Ihnen vorgeschlagen, weniger zu trinken?',
						AUDIT_EVER
					)
				]
			},
			{
				id: 'cannabis',
				title: 'Fragen zu Ihrem Cannabiskonsum',
				showIf: { all: [SELF, problem(3), consumed(3)] },
				questions: [
					week('canntag', 'An welchen der letzten 7 Tage haben Sie Cannabis konsumiert?'),
					...amounts(
						'canntag',
						'Wie viel Cannabis haben Sie {tag} konsumiert?',
						'Wenn Sie an dem Tag z. B. nur Joints geraucht haben, müssen Sie bei den anderen Konsumarten nichts eintragen.',
						'mal',
						[
							['jo', 'Joints'],
							['bo', 'Bongs'],
							['an', 'andere Konsumarten']
						]
					),
					coded('sds_1', 'Wie oft hatten Sie in den letzten 30 Tagen den Eindruck, dass Sie den Konsum von Cannabis nicht mehr unter Kontrolle hatten?', SDS_FREQUENCY),
					coded('sds_2', 'Wie oft waren Sie in den letzten 30 Tagen besorgt oder nervös bei der Vorstellung, kein Cannabis zu konsumieren?', SDS_FREQUENCY),
					coded('sds_3', 'Wie oft haben Sie sich in den letzten 30 Tagen wegen des Konsums von Cannabis Sorgen gemacht?', SDS_FREQUENCY),
					coded('sds_4', 'Wie oft hatten Sie in den letzten 30 Tagen den Wunsch, mit dem Konsum von Cannabis aufzuhören?', SDS_FREQUENCY),
					coded('sds_5', 'Wie schwierig fanden Sie es in den letzten 30 Tagen, auf Cannabis zu verzichten oder ganz aufzuhören?', [
						[0, 'überhaupt nicht schwierig'],
						[1, 'ein bisschen schwierig'],
						[2, 'ziemlich schwierig'],
						[3, 'sehr schwierig']
					])
				]
			},
			{
				id: 'gluecksspiel',
				title: 'Fragen zu Ihrem Glücksspielverhalten',
				showIf: { all: [SELF, problem(11)] },
				questions: [
					coded('gluecksspiel_nutzung', 'Im Vergleich zu der Zeit vor der Beratung: Wie häufig nutzen Sie momentan Glücksspiele?', LESS_MORE, {
						help: 'Im Vergleich zu der Zeit vor der Beratung nutze ich Glücksspiele momentan…'
					}),
					yesNo('30tage_gluecksspiel', 'Haben Sie in den letzten 30 Tagen Glücksspiele genutzt?'),
					{
						id: 'gluecksspiel_tage',
						type: 'numbers',
						label: 'An wie vielen Tagen in den letzten 30 Tagen haben Sie die folgenden Glücksspiele genutzt?',
						help: 'Wenn Sie das Glücksspiel nicht genutzt haben, tragen Sie bitte eine 0 ein.',
						required: true,
						need: 'all',
						rows: GAMES.map(([group, label], index) => ({
							id: `30tage_gluecksspiel_${two(index + 1)}`,
							variable: `30tage_gluecksspiel_${two(index + 1)}`,
							label,
							group,
							min: 0,
							max: 30,
							unit: 'Tage'
						})),
						showIf: { question: '30tage_gluecksspiel', anyOf: ['30tage_gluecksspiel_2'] }
					},
					grid(
						'pgsi',
						'Nun möchten wir Sie allgemein zu Ihrer Glücksspielteilnahme innerhalb der letzten 30 Tage befragen.',
						[[0, 'nie'], [1, 'manchmal'], [2, 'meistens'], [3, 'fast immer']],
						[
							'Wie oft haben Sie mehr Geld eingesetzt, als Sie es sich eigentlich leisten konnten?',
							'Wie oft mussten Sie höhere Geldbeträge setzen, um denselben Reiz beim Glücksspiel zu erleben (z. B. durch längeres oder häufigeres Spielen)?',
							'Wie oft haben Sie versucht, an einem der nächsten Tage durch erneutes Spielen Geldverluste zurückzugewinnen?',
							'Wie oft haben Sie sich Geld geliehen oder etwas verkauft, um Geld zum Spielen zu bekommen?',
							'Wie oft hatten Sie das Gefühl, dass Sie möglicherweise ein Problem mit dem Spielen haben?',
							'Wie oft haben andere Menschen Sie für Ihr Glücksspielverhalten kritisiert oder Ihnen gesagt, dass Sie ein Spielproblem hätten (unabhängig davon, ob Sie dem zustimmten oder nicht)?',
							'Wie oft haben Sie sich wegen des Spielens oder seiner Folgen schuldig gefühlt?',
							'Wie oft hatten Sie aufgrund des Spielens Gesundheitsprobleme, wie beispielsweise Stress oder Angstgefühle?',
							'Wie oft hat Ihre Glücksspielteilnahme bei Ihnen oder in Ihrem Haushalt zu finanziellen Problemen geführt?'
						].map((text, index) => [`pgsi_${index + 1}`, text]),
						{ showIf: { question: '30tage_gluecksspiel', anyOf: ['30tage_gluecksspiel_2'] } }
					)
				]
			},
			{
				id: 'medien',
				title: 'Fragen zu Ihrer Mediennutzung',
				showIf: { all: [SELF, problem(12)] },
				questions: [
					coded('mediennutzung_hauptproblem', 'Welche Art der Mediennutzung verursacht bei Ihnen momentan die meisten Probleme (körperlich, psychisch oder sozial)?', [
						[1, 'Nutzung von Computerspielen / Videospielen / Gamen'],
						[2, 'Chatten'],
						[3, 'Surfen'],
						[4, 'Sonstiges'],
						[8, 'kann ich nicht sagen / mehrere Tätigkeiten']
					]),
					coded('mediennutzung_exzessiv', 'Im Vergleich zu der Zeit vor der Beratung: Wie häufig nutzen Sie momentan exzessiv Medien?', LESS_MORE, {
						help: 'Im Vergleich zu der Zeit vor der Beratung nutze ich momentan exzessiv Medien…'
					}),
					grid(
						'cius',
						'Im Folgenden geht es um Ihre Internetnutzung, z. B. per Computer, Tablet oder Smartphone.',
						[[0, 'nie'], [1, 'selten'], [2, 'manchmal'], [3, 'häufig'], [4, 'sehr häufig']],
						[
							'Wie häufig finden Sie es schwierig, mit dem Internetgebrauch aufzuhören, wenn Sie online sind?',
							'Wie häufig sagen Ihnen andere Menschen (z. B. Partner, Kinder, Eltern, Freunde), dass Sie das Internet weniger nutzen sollten?',
							'Wie häufig schlafen Sie zu wenig wegen des Internets?',
							'Wie häufig vernachlässigen Sie Ihre Alltagsverpflichtungen, weil Sie lieber ins Internet gehen?',
							'Wie häufig gehen Sie ins Internet, wenn Sie sich niedergeschlagen fühlen?'
						].map((text, index) => [`cius_${index + 1}`, text])
					),
					grid(
						'gd',
						'Die folgenden Aussagen beziehen sich auf Ihre Nutzung digitaler Spiele (am Smartphone, Tablet, Computer, Konsole). Wenn Sie an die letzten 30 Tage denken, wie sehr stimmen Sie den folgenden Aussagen zu?',
						[[0, 'stimme überhaupt nicht zu'], [1, 'stimme eher nicht zu'], [2, 'stimme teilweise zu'], [3, 'stimme eher zu'], [4, 'stimme völlig zu']],
						[
							'Ich spiele häufig öfter und länger als ich mir vornehme.',
							'Ich kann oft nicht mit dem Spielen aufhören, obwohl ich vernünftigerweise besser aufhören sollte.',
							'Ich verfolge oft keine Interessen außerhalb der digitalen Welt, weil ich lieber spielen möchte.',
							'Ich vernachlässige alltägliche Aufgaben, weil ich lieber spielen möchte.',
							'Ich spiele meistens weiter, selbst wenn ich dadurch Stress mit anderen bekomme.',
							'Ich spiele weiter, obwohl Verpflichtungen (z. B. meine Arbeit) darunter leiden.'
						].map((text, index) => [`gd_${index + 1}`, text]),
						{ showIf: { question: 'mediennutzung_hauptproblem', anyOf: ['mediennutzung_hauptproblem_1', 'mediennutzung_hauptproblem_8'] } }
					)
				]
			},

			// 2.2.5 Help (2.3.5: the same items for relatives)
			{
				id: 'hilfen',
				title: 'Fragen zur Nutzung suchtbezogener Hilfen',
				questions: [
					yesNo('suchthilfe', 'Nehmen Sie aktuell eine suchtbezogene Hilfe in Anspruch (bspw. Beratungsstelle, Klinik, Arzt/Ärztin, Selbsthilfegruppe)?'),
					helps('suchthilfe_art', 'suchthilfe', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung Sie aktuell nutzen.', {
						showIf: { question: 'suchthilfe', anyOf: ['suchthilfe_2'] }
					})
				]
			},
			// 2.2.6 / 2.3.6
			{
				id: 'erwerb_seite',
				title: 'Frage zu Ihrer Erwerbssituation',
				questions: [
					coded('erwerb', 'Was ist Ihre aktuelle hauptsächliche Tätigkeit?', [
						[0, 'Ich bin Auszubildende/r.'],
						[1, 'Ich bin erwerbstätig (Vollzeit).'],
						[2, 'Ich bin erwerbstätig (Teilzeit).'],
						[3, 'Ich bin arbeitslos (ALG I).'],
						[4, 'Ich bin arbeitslos (ALG II).'],
						[5, 'Ich bin Schüler/in / Studierende/r.'],
						[6, 'Ich bin Hausfrau / Hausmann.'],
						[7, 'Ich bin Rentner/in / Pensionär/in.'],
						[8, 'Sonstiges']
					])
				]
			},
			// 2.2.7 (2.3.7 is empty in the specification; Decision: the same for relatives)
			{
				id: 'abschluss',
				title: 'Abschluss',
				questions: [
					info(
						'abschluss_dank',
						'Vielen Dank für Ihre Teilnahme an der Nachbefragung!',
						'Um zu sehen, wie es Ihnen in der Zwischenzeit ergangen ist, möchten wir Sie gerne in 6 Monaten nochmal kurz zu Ihrer Situation befragen. Die Befragung dauert maximal 5 Minuten. Mit Ihrer Rückmeldung helfen Sie uns, die Beratung weiterzuentwickeln und zu verbessern.'
					),
					yesNo('einwilligung_nachbefragung', 'Sind Sie damit einverstanden, dass wir Sie in 6 Monaten zur letzten Nachbefragung einladen?'),
					yesNo('einwilligung_datenweitergabe', 'Sind Sie damit einverstanden, dass Ihre Beraterin/Ihr Berater Einblick in Ihre Nachbefragung erhält?')
				]
			}
		]
	}
};
