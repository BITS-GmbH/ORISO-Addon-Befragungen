// The "Einstiegsbefragung" of DigiSucht after delphi's specification of 9 December 2026, with its
// variable names and codes. Delphi wants changes of names or values documented and agreed; where
// this file had to decide something the specification leaves open, the comment says "Decision".
//
// The registration steers it: for whom the counselling is, the topic and the gender. The counsellor
// confirms them at the release, filled in from the registration (`prefill`).
import { NATIONS } from './nations.mjs';

const option = (id, label, code, extra = {}) => ({ id, label, code: String(code), ...extra });
const single = (id, label, options, extra = {}) => ({ id, type: 'single', variable: id, label, help: '', required: true, options, ...extra });
/** Radio buttons as [code, text]. */
const coded = (id, label, entries, extra = {}) => single(id, label, entries.map(([code, text]) => option(`${id}_${code}`, text, code)), extra);
const yesNo = (id, label, extra = {}) => coded(id, label, [[2, 'ja'], [1, 'nein']], extra);
/** Check boxes: 2 selected, 1 not selected, 0 not shown; an unused text field stays empty. */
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
/** Check boxes without "none of these" in the specification: leaving all empty is an answer. */
const NONE = { required: false, emptyIsAnswer: true };
const number = (id, label, min, max, extra = {}) => ({ id, type: 'number', variable: id, label, help: '', required: true, min, max, ...extra });
const info = (id, label, help = '') => ({ id, type: 'info', label, help });
const textarea = (id, label, extra = {}) => ({ id, type: 'textarea', variable: id, label, help: '', required: true, ...extra });
const two = (value) => String(value).padStart(2, '0');

// ---------------------------------------------------------------------------------------------
// Registration

/** Names and identifiers (`angeho01` …) are those of the topics in ORISO. */
const TOPICS = [
	'Alkohol',
	'Schmerzmittel (Opioide)',
	'Cannabis',
	'Beruhigungsmittel',
	'Kokain',
	'Aufputschmittel / Amphetamine (Crystal)',
	'Halluzinogene',
	'Tabak',
	'flüchtige Lösungsmittel',
	'andere Substanzen / multipler Substanzkonsum',
	'Glücksspiele',
	'Mediennutzung',
	'Essverhalten',
	'anderes Problem'
].map((label, index) => ({ id: `thema${two(index + 1)}`, label, code: `angeho${two(index + 1)}`, slot: two(index + 1) }));
const topic = (...numbers) => ({ question: 'thema', anyOf: numbers.map((entry) => `thema${two(entry)}`) });

const SELF = { question: 'beratung_fuer', anyOf: ['fuer_selbst'] };
const RELATIVES = { question: 'beratung_fuer', anyOf: ['fuer_angehoerige', 'fuer_eltern'] };

// ---------------------------------------------------------------------------------------------
// Substances: [substance code (question 10), code as main substance (17), label, prescribable (3.1)]

const SUBSTANCES = [
	['Alkohol', [[100, 1, 'Alkohol']]],
	['Cannabis', [[121, 7, 'Cannabis (Haschisch, Marihuana)', true], [122, 8, 'Andere Cannabinoide (z. B. „Spice“)', true]]],
	[
		'Aufputschmittel / Stimulanzien',
		[
			[151, 15, 'Amphetamine (Speed)', true],
			[153, 17, 'MDMA, Ecstasy'],
			[152, 16, 'Methamphetamine, Crystal'],
			[154, 18, 'Synthetische Cathinone („Badesalz“)'],
			[155, 19, 'Andere Stimulanzien']
		]
	],
	['Kokain', [[141, 13, 'Kokain'], [142, 14, 'Crack']]],
	[
		'Beruhigungsmittel (Sedativa / Hypnotika)',
		[
			[132, 10, 'Benzodiazepine', true],
			[133, 11, 'GHB / GBL („Liquid Ecstasy“)'],
			[131, 9, 'Barbiturate', true],
			[134, 12, 'Andere Sedativa / Hypnotika', true]
		]
	],
	['Halluzinogene', [[161, 20, 'LSD'], [162, 21, 'Mescalin'], [163, 22, 'Ketamin'], [164, 23, 'Andere Halluzinogene']]],
	[
		'Opiate / Opioide / Schmerzmittel',
		[
			[111, 2, 'Heroin', true],
			[112, 3, 'Methadon', true],
			[113, 4, 'Buprenorphin', true],
			[114, 5, 'Fentanyl', true],
			[115, 6, 'Andere Opioide / opiathaltige Mittel (z. B. Tilidin / Tramadol)', true]
		]
	],
	[
		'Sonstiges',
		[
			[170, 24, 'Tabak / Zigaretten'],
			[180, 25, 'Flüchtige Lösungsmittel'],
			[199, 26, '„Legal Highs“ / neue psychoaktive Substanzen (NPS)'],
			[190, 27, 'Andere psychotrope Substanzen', true]
		]
	]
].flatMap(([group, entries]) => entries.map(([code, main, label, prescribable = false]) => ({ group, code, main, label, prescribable })));

const used = (code) => ({ question: 'subcode', anyOf: [`sub${code}`] });
const usedAny = (list) => ({ question: 'subcode', anyOf: list.map(({ code }) => `sub${code}`) });
const PRESCRIBABLE = SUBSTANCES.filter((substance) => substance.prescribable);
const SLOTS = 15;

/** One number per substance chosen in question 10. */
const perSubstance = (variable, label, row, extra = {}) => ({
	id: variable,
	type: 'numbers',
	label,
	help: '',
	required: true,
	need: 'all',
	slots: { of: 'subcode', variable, count: SLOTS },
	rows: SUBSTANCES.map(({ code, label: name }) => ({ id: `${variable}_${code}`, label: name, showIf: used(code), ...row })),
	...extra
});

// ---------------------------------------------------------------------------------------------
// The last seven days: day 1 is seven days ago, day 7 is yesterday

const DAYS = [1, 2, 3, 4, 5, 6, 7];
const week = (prefix, label) => ({
	id: prefix,
	type: 'matrix',
	label,
	help: '',
	required: true,
	rows: DAYS.map((day) => ({
		id: `${prefix}${day}`,
		label: day === 7 ? 'gestern' : `vor ${8 - day} Tagen`,
		variable: `${prefix}${day}`,
		daysAgo: 8 - day
	})),
	options: [option(`${prefix}_ja`, 'ja', 2), option(`${prefix}_nein`, 'nein', 1)]
});
/**
 * The amounts of each day with consumption; `rows` as [end of the variable name, text, weight].
 * With `total` (end of a variable name) the export has one more column per day: the sum of
 * amount × weight, e.g. `alktag1gramm` with the grams of pure alcohol.
 */
/** Grams of pure alcohol in a drink of `ml` millilitres with `percent` Vol.-%. */
const grams = (ml, percent) => Math.round(ml * (percent / 100) * 0.8 * 100) / 100;

const amounts = (prefix, label, help, unit, max, rows, total) =>
	DAYS.map((day) => ({
		id: `${prefix}${day}_menge`,
		type: 'numbers',
		label,
		help,
		required: true,
		need: 'any',
		day: { question: prefix, daysAgo: 8 - day },
		rows: rows.map(([suffix, text, weight]) => ({ id: `${prefix}${day}${suffix}`, variable: `${prefix}${day}${suffix}`, label: text, unit, min: 1, max, ...(weight ? { weight } : {}) })),
		...(total ? { total: { variable: `${prefix}${day}${total}`, label: 'Gramm Reinalkohol' } } : {}),
		showIf: { question: prefix, row: `${prefix}${day}`, anyOf: [`${prefix}_ja`] }
	}));

// ---------------------------------------------------------------------------------------------
// Scales; 0 is a value here, so a question not shown is 99

const SCALE = { missing: '99' };
const scale = (id, label, texts, extra = {}) => coded(id, label, texts.map((text, code) => [code, text]), { ...SCALE, ...extra });
const matrix = (id, label, texts, statements, extra = {}) => ({
	id,
	type: 'matrix',
	label,
	help: '',
	required: true,
	...SCALE,
	rows: statements.map((text, index) => ({ id: `${id}${index + 1}`, variable: `${id}${index + 1}`, label: text })),
	options: texts.map((text, code) => option(`${id}_c${code}`, text, code)),
	...extra
});

const AUDIT_FREQUENCY = ['nie', 'seltener als einmal im Monat', 'einmal im Monat', 'einmal in der Woche', 'täglich oder fast täglich'];
const AUDIT_YEAR = [[0, 'nein'], [2, 'ja, aber nicht im letzten Jahr'], [4, 'ja, im letzten Jahr']];
const SDS_FREQUENCY = ['beinahe nie', 'manchmal', 'oft', 'immer oder fast immer'];

// ---------------------------------------------------------------------------------------------
// Games, kinds of help, durations, states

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
].map(([group, label], index) => ({ group, label, slot: two(index + 1), code: index + 1, showIf: { question: 'gslz', anyOf: [`gslz${two(index + 1)}`] } }));
const GAMBLING = { any: [topic(11), { question: 'problz', anyOf: ['problz1'] }] };

const NOTHING = 'Wenn nichts zutrifft, wählen Sie nichts aus.';
const helps = (prefix, label, { unknown = false, ...extra } = {}) =>
	multi(
		prefix,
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
			].map((text, index) => option(`${prefix}${index + 1}`, text, index + 1, { variable: `${prefix}${index + 1}` })),
			option(`${prefix}_andere`, 'Eine andere Einrichtung/Institution', 9, { variable: `${prefix}_txt`, other: true }),
			...(unknown ? [option(`${prefix}8`, 'Ich weiß es nicht.', 8, { variable: `${prefix}8`, exclusive: true })] : [])
		],
		{ ...NONE, help: NOTHING, ...extra }
	);

/** "Since when": a number in one of the units. */
const since = (prefix, label, unknown = false) => ({
	id: prefix,
	type: 'numbers',
	label,
	help: 'Eine Angabe genügt.',
	required: true,
	need: 'one',
	rows: [
		...['Jahre', 'Monate', 'Wochen', 'Tage'].map((unit, index) => ({
			id: `${prefix}${index + 1}`,
			variable: `${prefix}${index + 1}`,
			label: unit,
			min: 1,
			max: index === 0 ? 99 : 999
		})),
		...(unknown ? [{ id: `${prefix}5`, variable: `${prefix}5`, label: 'Ich weiß es nicht.', check: true }] : [])
	]
});

const nation = (id, label, extra = {}) => ({
	id,
	type: 'dropdown',
	variable: id,
	label,
	help: '',
	required: true,
	options: NATIONS.map(([name, code]) => option(`${id}_${code}`, name, code)),
	...extra
});

const IV_EVER = { question: 'ivkonsum1', anyOf: ['ivkonsum1_2', 'ivkonsum1_3', 'ivkonsum1_4'] };
const HELP_EVER = { any: [{ question: 'zuvoraj', anyOf: ['zuvoraj_2'] }, { question: 'zuvorlt', anyOf: ['zuvorlt_2'] }] };
const MIGRATION = { question: 'migrant1', anyOf: ['migrant1_2', 'migrant1_3', 'migrant1_4'] };

export const einstiegsbefragung = {
	key: 'digisucht-einstiegsbefragung',
	kind: 'instrument',
	definition: {
		title: 'Einstiegsbefragung',
		description: 'Fragen zur aktuellen Situation zu Beginn der Beratung, für Betroffene und Angehörige.',
		intro:
			'Mit den folgenden Fragen möchten wir uns ein Bild über Ihre aktuelle Situation machen. Für eine individuelle Beratung sind diese Informationen sehr hilfreich. Ihr/e Berater/in kann Sie am besten unterstützen, wenn sie/er weiß, wie es Ihnen in unterschiedlichen Bereichen geht. Ihre Daten werden selbstverständlich vertraulich behandelt.',
		outro: '',
		// Agreed 2026-12-17: the specification's "[Link zur Datenschutzerklärung]" is the platform's privacy policy.
		privacyLink: true,
		numbered: true,
		// Decision: measurement point t0, before the Nachbefragung t1 and t2.
		export: { fileName: 'digisucht_einstiegsbefragung', timepoint: 't0', delimiter: ',', missing: { choice: '0', multi: '0', number: '0', text: '' } },
		pages: [
			{
				id: 'freigabe',
				title: 'Angaben aus der Registrierung',
				byCounsellor: true,
				questions: [
					single(
						'beratung_fuer',
						'Für wen wird Beratung gesucht?',
						[
							option('fuer_selbst', 'für sich selbst (direkt betroffen)', 1, { sources: ['SELF_COUNSELLING'] }),
							option('fuer_angehoerige', 'als Angehörige/r', 2, { sources: ['RELATIVE_COUNSELLING'] }),
							option('fuer_eltern', 'als Elternteil', 3, { sources: ['PARENTAL_COUNSELLING'] })
						],
						{ help: 'Aus der Registrierung übernommen, falls dort angegeben. Direkt Betroffene und Angehörige bekommen unterschiedliche Fragen.', prefill: 'registration-relation' }
					),
					// Decision: ORISO registers one topic, so it is both "question 4" and the main topic.
					{
						id: 'thema',
						type: 'dropdown',
						variable: 'thema',
						label: 'Vorrangiges Thema der Beratung',
						help: 'Aus der Registrierung übernommen, falls dort angegeben.',
						required: true,
						prefill: 'registration-topic',
						options: TOPICS.map(({ id, label, code }) => option(id, label, code)),
						showIf: SELF
					},
					single(
						'geschl',
						'Geschlecht',
						[
							option('geschl_m', 'männlich', 1, { sources: ['MALE'] }),
							option('geschl_w', 'weiblich', 2, { sources: ['FEMALE'] }),
							option('geschl_d', 'divers / anderes', 4, { sources: ['DIVERSE', 'OTHER'] }),
							option('geschl_ka', 'nicht bekannt', 99, { sources: ['NOT_PROVIDED'] })
						],
						{ help: 'Aus der Registrierung übernommen, falls dort angegeben. Nur bei „weiblich“ wird nach einer Schwangerschaft gefragt.', prefill: 'registration-gender' }
					)
				]
			},

			// 2.1.1.1 Substance use
			{
				id: 'substanzen',
				title: 'Substanzkonsum',
				showIf: SELF,
				questions: [
					// Decision: no "none" in the specification, but clients with a behavioural addiction need one.
					multi(
						'subcode',
						'Welche der folgenden Substanzen haben Sie jemals im Leben problematisch konsumiert?',
						SUBSTANCES.map(({ code, label, group }) => option(`sub${code}`, label, code, { group })),
						{
							...NONE,
							help: `Was ist problematischer Konsum? Konsum ist problematisch, wenn er für Sie negative Folgen hat oder hatte. Ihr Konsum kann sich negativ auswirken auf: Ihre Gesundheit, Ihr Wohlbefinden, Ihre Arbeit, Ihre Beziehungen oder andere Aspekte Ihres Alltags.\n\n${NOTHING}`,
							max: SLOTS,
							slots: { variable: 'subcode', count: SLOTS }
						}
					)
				]
			},
			{
				id: 'substanzen_details',
				title: 'Substanzkonsum: Häufigkeit und Beginn',
				showIf: usedAny(SUBSTANCES),
				questions: [
					perSubstance(
						'ktbegsu',
						'An wie vielen Tagen haben Sie die genannte(n) Substanz(en) in den letzten 30 Tagen konsumiert?',
						{ min: 0, max: 30, unit: 'Tage' },
						{ help: 'Wenn Sie die Substanz nicht konsumiert haben, tragen Sie bitte eine 0 ein.', missing: '99' }
					),
					multi(
						'konavsu',
						'Nehmen Sie eine der genannten Substanzen aufgrund einer ärztlichen Verordnung ein?',
						PRESCRIBABLE.map(({ code, label }) => option(`konavsu_${code}`, label, code, { showIf: used(code) })),
						{
							...NONE,
							help: `Ich habe eine ärztliche Verordnung / ein Rezept für … ${NOTHING}`,
							slots: { of: 'subcode', variable: 'konavsu', count: SLOTS },
							showIf: usedAny(PRESCRIBABLE)
						}
					),
					perSubstance('alteksu', 'In welchem Alter haben Sie die genannten Substanzen zum ersten Mal konsumiert?', { min: 1, max: 99, unit: 'Jahre' })
				]
			},
			{
				id: 'konsumform',
				title: 'Konsumform',
				showIf: SELF,
				questions: [
					coded('ivkonsum1', 'Haben Sie irgendeine Substanz jemals intravenös konsumiert (d. h. gespritzt, injiziert)?', [
						[1, 'Nein, nie'],
						[2, 'Ja, aber nicht in den letzten 12 Monaten.'],
						[3, 'Ja, in den letzten 12 Monaten, aber nicht in den letzten 30 Tagen.'],
						[4, 'Ja, (auch) in den letzten 30 Tagen.']
					]),
					number('ivkonsum2', 'In welchem Alter haben Sie das erste Mal intravenös konsumiert?', 1, 99, { showIf: IV_EVER }),
					coded(
						'ivkonsum3',
						'Haben Sie jemals Spritzen gemeinsam mit anderen Personen benutzt („needle sharing“)?',
						[
							[1, 'Nein, nie.'],
							[2, 'Ja, aber nicht in den letzten 12 Monaten.'],
							[3, 'Ja, in den letzten 12 Monaten, aber nicht in den letzten 30 Tagen.'],
							[4, 'Ja, (auch) in den letzten 30 Tagen.']
						],
						{ showIf: IV_EVER }
					)
				]
			},
			{
				id: 'problemsubstanz',
				title: 'Schwerpunktmäßige Problemsubstanz',
				showIf: { all: [topic(1, 2, 3, 4, 5, 6, 7, 8, 9, 10), usedAny(SUBSTANCES)] },
				questions: [
					single('mainsub1', 'Welche der folgenden Substanzen verursacht bei Ihnen momentan am meisten Probleme (körperlich, psychisch oder sozial)?', [
						...SUBSTANCES.map(({ code, main, label, group }) => option(`main${code}`, label, main, { group, showIf: used(code) })),
						option('main_mehrere', 'Kann ich nicht sagen / Mehrere Substanzen verursachen Probleme', 99)
					]),
					// Decision: asks about "this substance", so only when one was named.
					coded(
						'mainsub2',
						'In welcher Form haben Sie diese Substanz in den letzten 30 Tagen überwiegend konsumiert?',
						[
							[1, 'Injektion'],
							[2, 'Rauchen / Inhalieren / Schnüffeln'],
							[3, 'Essen / Trinken'],
							[4, 'Schnupfen / Schniefen'],
							[5, 'Andere Arten']
						],
						{ showIf: { question: 'mainsub1', anyOf: SUBSTANCES.map(({ code }) => `main${code}`) } }
					)
				]
			},

			// 2.1.1.2 Alcohol
			{
				id: 'alkohol_woche',
				title: 'Alkohol: die letzten 7 Tage',
				showIf: { any: [topic(1), used(100)] },
				questions: [
					week('alktag', 'An welchen der letzten 7 Tage haben Sie Alkohol getrunken?'),
					...amounts(
						'alktag',
						'Wie viel Alkohol haben Sie {tag} getrunken?',
						'Bei Cocktails oder Longdrinks geben Sie die ungefähre Menge der einzelnen enthaltenen Spirituosen an. Wenn Sie eines der genannten Getränke nicht getrunken haben, müssen Sie nichts eintragen.',
						'',
						99,
						// Grams of pure alcohol per drink: ml × Vol.-% × 0.8 g/ml (density of ethanol, rounded as usual).
						[
							['bier_kl', 'kleines Bier (0,2 l, ca. 4,8 Vol.-%)', grams(200, 4.8)],
							['bier_mi', 'mittelgroßes Bier (0,33 l, ca. 4,8 Vol.-%)', grams(330, 4.8)],
							['bier_gr', 'großes Bier (0,5 l, ca. 4,8 Vol.-%)', grams(500, 4.8)],
							['biermix', 'Biermixgetränke (0,33 l, ca. 2,5 Vol.-%)', grams(330, 2.5)],
							['wein', 'Glas Wein/Sekt (0,1 l, ca. 11 Vol.-%)', grams(100, 11)],
							['lik', 'Glas Likör (4 cl, ca. 20 Vol.-%)', grams(40, 20)],
							['hoch', 'Glas hochprozentiger Alkohol (2 cl, ca. 38 Vol.-%)', grams(20, 38)]
						],
						// Decision (agreed 2026-12-17, still to confirm with delphi): the specification asks for grams per day but names no variable; alktag1gramm … alktag7gramm.
						'gramm'
					)
				]
			},
			{
				id: 'audit',
				title: 'Alkohol: Trinkverhalten',
				showIf: { any: [topic(1), used(100)] },
				questions: [
					scale('alkaudit01', 'Wie oft nehmen Sie alkoholische Getränke zu sich?', ['nie', '1-mal im Monat oder seltener', '2-4-mal im Monat', '2-3-mal in der Woche', '4-mal oder mehr in der Woche']),
					scale('alkaudit02', 'Wenn Sie Alkohol trinken, wie viele Gläser trinken Sie dann üblicherweise an einem Tag?', ['1 oder 2', '3 oder 4', '5 oder 6', '7 bis 9', '10 oder mehr'], {
						help: 'Ein alkoholisches Getränk ist z. B. ein kleines Glas oder eine Flasche Bier, ein kleines Glas Wein oder Sekt, ein einfacher Schnaps oder ein Glas Likör.'
					}),
					scale('alkaudit03', 'Wie oft trinken Sie 6 oder mehr alkoholische Getränke bei einer Gelegenheit?', AUDIT_FREQUENCY),
					scale('alkaudit04', 'Wie oft haben Sie im letzten Jahr erlebt, dass Sie nicht mehr mit dem Trinken aufhören konnten, nachdem Sie einmal begonnen hatten?', AUDIT_FREQUENCY),
					scale('alkaudit05', 'Wie oft haben Sie im letzten Jahr im Zusammenhang mit dem Alkoholtrinken eine Aufgabe nicht erledigt, die man eigentlich von Ihnen erwartet hatte?', AUDIT_FREQUENCY),
					scale('alkaudit06', 'Wie oft haben Sie im letzten Jahr morgens Alkohol getrunken, um in Schwung zu kommen?', AUDIT_FREQUENCY),
					scale('alkaudit07', 'Wie oft fühlten Sie sich im letzten Jahr schuldig oder hatten ein schlechtes Gewissen aufgrund Ihres Alkoholtrinkens?', AUDIT_FREQUENCY),
					scale('alkaudit08', 'Wie oft im letzten Jahr waren Sie aufgrund des Alkoholtrinkens nicht in der Lage, sich an Ereignisse der letzten Nacht zu erinnern?', AUDIT_FREQUENCY),
					coded('alkaudit09', 'Haben Sie sich oder jemand anders schon einmal verletzt, weil Sie Alkohol getrunken hatten?', AUDIT_YEAR, SCALE),
					coded(
						'alkaudit10',
						'Hat sich schon einmal ein Verwandter, ein Freund, ein Arzt oder jemand anders über Ihr Alkoholtrinken Sorgen gemacht oder Ihnen vorgeschlagen, weniger zu trinken?',
						AUDIT_YEAR,
						SCALE
					)
				]
			},

			// 2.1.1.3 Cannabis
			{
				id: 'cannabis_woche',
				title: 'Cannabis: die letzten 7 Tage',
				showIf: { any: [topic(3), used(121)] },
				questions: [
					week('canntag', 'An welchen der letzten 7 Tage haben Sie Cannabis konsumiert?'),
					...amounts(
						'canntag',
						'Wie viel Cannabis haben Sie {tag} konsumiert?',
						'Wenn Sie an dem Tag z. B. nur Joints geraucht haben, müssen Sie bei den anderen Konsumarten nichts eintragen.',
						'mal',
						98,
						[
							['jo', 'Joints'],
							['bo', 'Bongs'],
							['an', 'andere Konsumarten']
						]
					)
				]
			},
			{
				id: 'sds',
				title: 'Cannabis: die letzten 12 Monate',
				showIf: { any: [topic(3), used(121)] },
				questions: [
					info('sds_info', 'In den folgenden Fragen geht es um Ihren Cannabiskonsum in den letzten 12 Monaten.'),
					scale('sds1', 'Wie oft hatten Sie den Eindruck, dass Sie den Konsum von Cannabis nicht mehr unter Kontrolle hatten?', SDS_FREQUENCY),
					scale('sds2', 'Wie oft waren Sie besorgt oder nervös bei der Vorstellung, kein Cannabis zu konsumieren?', SDS_FREQUENCY),
					scale('sds3', 'Wie oft haben Sie sich wegen des Konsums von Cannabis Sorgen gemacht?', SDS_FREQUENCY),
					scale('sds4', 'Wie oft hatten Sie den Wunsch, mit dem Konsum von Cannabis aufzuhören?', SDS_FREQUENCY),
					scale('sds5', 'Wie schwierig fanden Sie es, in den letzten 12 Monaten auf Cannabis zu verzichten oder ganz aufzuhören?', [
						'überhaupt nicht schwierig',
						'ein bisschen schwierig',
						'ziemlich schwierig',
						'sehr schwierig'
					])
				]
			},

			// 2.1.2 Behavioural addictions
			{
				id: 'verhalten',
				title: 'Verhaltensweisen',
				showIf: SELF,
				questions: [
					multi('problz', 'Mit welchen der folgenden Verhaltensweisen hatten Sie jemals in Ihrem Leben Probleme?', [
						option('problz1', 'Mit der Teilnahme an Glücksspielen (z. B. Spielautomaten, Online-Casino, Sportwetten)', 1, { variable: 'problz1' }),
						option('problz2', 'Mit der Mediennutzung (z. B. Videospiele, Smartphone, Computer)', 2, { variable: 'problz2' }),
						option('problz3', 'Mit dem Essverhalten (z. B. Bulimie, Anorexie)', 3, { variable: 'problz3' }),
						option('problz_andere', 'Probleme mit einem anderen Verhalten', 5, { variable: 'problz_txt', other: true }),
						option('problz4', 'Mit keiner der genannten Verhaltensweisen', 4, { variable: 'problz4', exclusive: true })
					])
				]
			},
			{
				id: 'gluecksspiel',
				title: 'Glücksspielverhalten',
				showIf: GAMBLING,
				questions: [
					multi(
						'gslz',
						'Mit welchen der folgenden Glücksspielformen hatten Sie jemals in Ihrem Leben Probleme?',
						GAMES.map(({ group, label, slot, code }) => option(`gslz${slot}`, label, code, { group, variable: `gslz${slot}` }))
					),
					// Only the games chosen in gslz are listed (row conditions). ktbegpg07 belongs to gslz07, as both have the same 15 fixed games.
					{
						id: 'ktbegpg',
						type: 'numbers',
						label: 'An wie vielen Tagen in den letzten 30 Tagen haben Sie die genannten Glücksspiele genutzt?',
						help: 'Wenn Sie das Glücksspiel nicht genutzt haben, tragen Sie bitte eine 0 ein.',
						required: true,
						need: 'all',
						missing: '99',
						rows: GAMES.map(({ group, label, slot, showIf }) => ({ id: `ktbegpg${slot}`, variable: `ktbegpg${slot}`, label, group, showIf, min: 0, max: 30, unit: 'Tage' })),
						showIf: { question: 'gslz', anyOf: GAMES.map(({ slot }) => `gslz${slot}`) }
					},
					yesNo('sperre', 'Haben Sie sich schon einmal bei einem Glücksspielanbieter sperren lassen?')
				]
			},
			{
				id: 'gluecksspiel_jahr',
				title: 'Glücksspiel: die letzten 12 Monate',
				showIf: GAMBLING,
				questions: [
					matrix(
						'pgsi',
						'Nun möchten wir Sie allgemein zu Ihrer Glücksspielteilnahme innerhalb der letzten 12 Monate befragen.',
						['nie', 'manchmal', 'meistens', 'fast immer'],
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
						]
					),
					single('maingsv', 'Welche Glücksspielform verursacht bei Ihnen momentan die meisten Probleme?', [
						...GAMES.map(({ group, label, slot, code, showIf }) => option(`maingsv${slot}`, label, code, { group, showIf })),
						option('maingsv_mehrere', 'Kann ich nicht sagen. / Mehrere Glücksspiele verursachen Probleme.', 99)
					])
				]
			},
			{
				id: 'medien',
				title: 'Mediennutzung',
				showIf: { any: [topic(12), { question: 'problz', anyOf: ['problz2'] }] },
				questions: [
					coded('mainmed1', 'Welche Art der Mediennutzung verursacht bei Ihnen momentan die meisten Probleme (körperlich, psychisch oder sozial)?', [
						[1, 'Nutzung von Computerspielen / Videospielen / Gamen'],
						[2, 'Chatten'],
						[3, 'Surfen'],
						[4, 'Sonstiges'],
						[99, 'kann ich nicht sagen / mehrere Tätigkeiten']
					]),
					matrix(
						'cius',
						'Im Folgenden geht es um Ihre Internetnutzung, z. B. per Computer, Tablet oder Smartphone.',
						['nie', 'selten', 'manchmal', 'häufig', 'sehr häufig'],
						[
							'Wie häufig finden Sie es schwierig, mit dem Internetgebrauch aufzuhören, wenn Sie online sind?',
							'Wie häufig sagen Ihnen andere Menschen (z. B. Partner, Kinder, Eltern, Freunde), dass Sie das Internet weniger nutzen sollten?',
							'Wie häufig schlafen Sie zu wenig wegen des Internets?',
							'Wie häufig vernachlässigen Sie Ihre Alltagsverpflichtungen, weil Sie lieber ins Internet gehen?',
							'Wie häufig gehen Sie ins Internet, wenn Sie sich niedergeschlagen fühlen?'
						]
					),
					matrix(
						'gd',
						'Die folgenden Aussagen beziehen sich auf Ihre Nutzung digitaler Spiele (am Smartphone, Tablet, Computer, Konsole). Wenn Sie an die letzten 12 Monate denken, wie sehr stimmen Sie den folgenden Aussagen zu?',
						['stimme überhaupt nicht zu', 'stimme eher nicht zu', 'stimme teilweise zu', 'stimme eher zu', 'stimme völlig zu'],
						[
							'Ich spiele häufig öfter und länger als ich mir vornehme.',
							'Ich kann oft nicht mit dem Spielen aufhören, obwohl ich vernünftigerweise besser aufhören sollte.',
							'Ich verfolge oft keine Interessen außerhalb der digitalen Welt, weil ich lieber spielen möchte.',
							'Ich vernachlässige alltägliche Aufgaben, weil ich lieber spielen möchte.',
							'Ich spiele meistens weiter, selbst wenn ich dadurch Stress mit anderen bekomme.',
							'Ich spiele weiter, obwohl Verpflichtungen (z. B. meine Arbeit) darunter leiden.'
						],
						{ showIf: { question: 'mainmed1', anyOf: ['mainmed1_1', 'mainmed1_99'] } }
					)
				]
			},

			// 2.1.3 Use of help
			{
				id: 'hilfen',
				title: 'Nutzung von Hilfen',
				showIf: SELF,
				questions: [
					// Agreed 2026-12-17: the general missing code 99 is a possible duration here (8 years, 3 months), so 9999.
					{
						id: 'dauer_angeho',
						type: 'numbers',
						label: 'Seit wann ungefähr bestehen die von Ihnen genannten Probleme?',
						help: '',
						required: true,
						need: 'all',
						inMonths: true,
						missing: '9999',
						rows: TOPICS.map(({ id, label, slot }) => ({ id: `dauer${slot}`, variable: `dauer_angeho${slot}`, label, min: 0, max: 98 * 12 + 11, showIf: { question: 'thema', anyOf: [id] } }))
					},
					yesNo('zuvoraj', 'Sind Sie in diesem Jahr bereits in einer Suchthilfeeinrichtung (Beratungsstelle, Klinik, Rehabilitations-Einrichtung) vorstellig geworden?'),
					yesNo('zuvorlt', 'Haben Sie jemals zuvor eine suchtbezogene Hilfe beansprucht? (bspw. Beratungsstelle, Klinik, Arzt/Ärztin, Selbsthilfegruppe)'),
					helps('zuvor', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung Sie früher genutzt haben.', { showIf: HELP_EVER }),
					helps('aktuell', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung Sie aktuell noch nutzen.', { showIf: HELP_EVER }),
					multi('motiv', 'Warum möchten Sie die digitale Suchtberatung nutzen?', [
						option('motiv1', 'Weil ich selbst etwas an meinem Verhalten ändern möchte.', 1, { variable: 'motiv1' }),
						option('motiv2', 'Weil eine nahestehende Person mich darum bittet / dazu auffordert (z. B. Partner/-in; Eltern).', 2, { variable: 'motiv2' }),
						option('motiv3', 'Weil ich von einer offiziellen Stelle verpflichtet wurde, an einer Suchtberatung teilzunehmen („Auflage“)', 3, { variable: 'motiv3' }),
						option('motiv_andere', 'Aus einem anderen Grund', 4, { variable: 'motiv_txt', other: true })
					])
				]
			},

			// 2.1.4 Mental illness
			{
				id: 'psyche',
				title: 'Psychische Erkrankungen',
				showIf: SELF,
				questions: [
					yesNo('psychdiag', 'Wurde bei Ihnen jemals eine psychische Erkrankung diagnostiziert?'),
					multi(
						'psychdiag_welche',
						'Welche psychische(n) Erkrankung(en) wurde(n) diagnostiziert?',
						[
							option('psychdiag1', 'Schizophrenie / psychotische Störungen (z. B. durch Drogenkonsum hervorgerufen)', 1, { variable: 'psychdiag1' }),
							option('psychdiag2', 'Depressive Störung', 2, { variable: 'psychdiag2' }),
							option('psychdiag3', 'Angststörung', 3, { variable: 'psychdiag3' }),
							option('psychdiag4', 'Bipolare Störung', 4, { variable: 'psychdiag4' }),
							option('psychdiag5', 'Borderline-Störung', 5, { variable: 'psychdiag5' }),
							option('psychdiag_andere', 'eine andere psychische Erkrankung, und zwar', 6, { variable: 'psychdiag_txt', other: true })
						],
						{ showIf: { question: 'psychdiag', anyOf: ['psychdiag_2'] } }
					),
					// Agreed 2026-12-17: only stored for now; a notice or a notification may follow later.
					yesNo('suizid', 'Haben Sie momentan Gedanken daran, sich das Leben zu nehmen?')
				]
			},

			// 2.2 Relatives
			{
				id: 'angehoerige',
				title: 'Ihre Angehörige / Ihr Angehöriger',
				showIf: RELATIVES,
				questions: [
					coded('angeho', 'In welcher Beziehung stehen Sie zu der Person, die von Suchtproblemen betroffen ist?', [
						[1, 'Ich bin die Partnerin / der Partner der betroffenen Person.'],
						[2, 'Ich bin das Kind der betroffenen Person.'],
						[3, 'Ich bin Schwester / Bruder der betroffenen Person.'],
						[4, 'Ich bin Mutter / Vater der betroffenen Person.'],
						[5, 'Ich stehe in einer anderen Beziehung zu der betroffenen Person.']
					]),
					info('angeho_info', 'Zunächst möchten wir mehr über Ihre Angehörige / Ihren Angehörigen erfahren, um die / den es in Ihrer Beratungsanfrage geht.'),
					number('alter_betr', 'Wie alt ist diese Person?', 1, 99),
					coded('geschl_betr', 'Welches Geschlecht hat diese Person?', [[1, 'männlich'], [2, 'weiblich'], [4, 'divers / anderes']])
				]
			},
			{
				id: 'angehoerige_probleme',
				title: 'Die Suchtproblematik',
				showIf: RELATIVES,
				questions: [
					since('pwbetr', 'Für Ihre Beratung sind Informationen zur Suchtproblematik Ihrer / Ihres Angehörigen sehr hilfreich. Seit wann wissen Sie von diesen Problemen?'),
					since('pbetr', 'Bitte schätzen Sie: Wie lange hat sie / er bereits diese Probleme?', true),
					number('angeho_suchtprobleme_30tage', 'Bitte schätzen Sie: An wie vielen Tagen in den letzten 30 Tagen hatte Ihre Angehörige / Ihr Angehöriger Probleme mit ihrem/seinem Suchtverhalten?', 0, 30, {
						missing: '99'
					}),
					coded('angeho_bewaeltigung', 'Hat Ihre Angehörige / Ihr Angehöriger schon einmal versucht, ihre/seine Suchtprobleme zu bewältigen?', [
						[1, 'ja, früher'],
						[2, 'ja, momentan'],
						[3, 'nein']
					]),
					helps('untf', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung sie / er früher genutzt hat.', { unknown: true }),
					helps('unta', 'Bitte geben Sie an, welche Hilfsangebote / Unterstützung sie / er aktuell noch nutzt.', { unknown: true })
				]
			},
			{
				id: 'angehoerige_situation',
				title: 'Ihre Situation',
				showIf: RELATIVES,
				questions: [
					textarea('probltxt1', 'Wie haben Sie erfahren, dass sie / er die genannten Probleme hat?'),
					textarea('probltxt2', 'Beschreiben Sie kurz die Suchtproblematik Ihrer / Ihres Angehörigen und welche Auswirkungen diese auf Sie und andere Angehörige hat.'),
					textarea('probltxt3', 'Haben Sie bereits mit ihr / ihm darüber gesprochen? Wie hat sie / er reagiert? Was ist der jetzige Stand der Dinge? Wie bewerten Sie diese Gespräche?'),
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
					}
				]
			},

			// 2.3 Everybody
			{
				id: 'person',
				title: 'Angaben zu Ihrer Person',
				questions: [
					yesNo('partner', 'Sind Sie aktuell in einer Partnerschaft?'),
					yesNo('lebensit', 'Wohnen Sie aktuell alleine?'),
					multi(
						'lebensit_mit',
						'Mit wem wohnen Sie aktuell zusammen?',
						[
							'Ich wohne mit meiner Partnerin / meinem Partner zusammen.',
							'Ich wohne mit Kind(ern) zusammen.',
							'Ich wohne mit meinen Eltern / einem Elternteil zusammen.',
							'Ich wohne mit anderen Bezugsperson/en zusammen.',
							'Ich wohne mit anderen Personen zusammen.'
						].map((text, index) => option(`lebensit${index + 1}`, text, index + 1, { variable: `lebensit${index + 1}` })),
						{ showIf: { question: 'lebensit', anyOf: ['lebensit_1'] } }
					),
					yesNo('schwanger', 'Sind Sie aktuell schwanger?', { showIf: { question: 'geschl', anyOf: ['geschl_w'] } }),
					yesNo('kinder', 'Leben in Ihrem Haushalt Kinder, für die Sie die Verantwortung tragen?')
				]
			},
			{
				id: 'herkunft',
				title: 'Staatsangehörigkeit und Herkunft',
				questions: [
					nation('nation1', 'Bitte geben Sie Ihre aktuelle Staatsangehörigkeit an.'),
					// Decision: most people have no second one, so the second lists are optional.
					nation('nation2', '2. Staatsangehörigkeit (falls vorhanden)', { required: false }),
					coded('migrant1', 'Liegt in Ihrer Familie ein Migrationshintergrund vor?', [
						[1, 'nein'],
						[2, 'Ja, ich bin selbst migriert.'],
						[3, 'Ja, meine Eltern / ein Elternteil ist migriert.'],
						[4, 'Ja, meine Großeltern / ein Großelternteil ist migriert.']
					]),
					nation('migrant2', 'Auf welches Herkunftsland bezieht sich der Migrationshintergrund?', { showIf: MIGRATION }),
					nation('migrant3', '2. Herkunftsland (falls vorhanden)', { required: false, showIf: MIGRATION })
				]
			},
			{
				id: 'lebenslage',
				title: 'Ausbildung, Arbeit und Wohnen',
				questions: [
					coded('schule', 'Bitte geben Sie Ihren höchsten, bisher erreichten allgemeinbildenden Schulabschluss an:', [
						[1, 'Ich bin derzeit in Schulausbildung.'],
						[2, 'Ich bin ohne Schulabschluss abgegangen.'],
						[3, 'Ich habe einen Hauptschul-/Volksschulabschluss.'],
						[4, 'Ich habe einen Realschulabschluss / Abschluss der polytechnischen Oberschule.'],
						[5, 'Ich habe (Fach-)Hochschulreife / Abitur.'],
						[6, 'Ich habe einen anderen Schulabschluss.']
					]),
					coded('ausbild', 'Bitte geben Sie Ihren höchsten Ausbildungsabschluss an:', [
						[1, 'Ich habe (noch) keine berufliche oder akademische Ausbildung begonnen.'],
						[2, 'Ich bin derzeit in beruflicher oder akademischer Ausbildung.'],
						[3, 'Ich habe keine berufliche oder akademische Ausbildung abgeschlossen.'],
						[4, 'Ich habe eine betriebliche Berufsausbildung abgeschlossen.'],
						[5, 'Ich habe einen Abschluss als Meister/in / Techniker/in bzw. an Berufs- oder Fachakademie.'],
						[6, 'Ich habe einen akademischen Abschluss (Universität, (Fach-)Hochschule).'],
						[7, 'Ich habe einen anderen Ausbildungsabschluss.']
					]),
					coded('wohnung1', 'Wie ist Ihre aktuelle Wohnsituation?', [
						[1, 'Selbstständiges Wohnen (eigene(s) / gemietete(s) Zimmer / Wohnung / Haus; ggf. der Eltern)'],
						[2, 'Ich wohne bei anderen Personen (z. B. Freunde/Bekannte).'],
						[3, 'Ambulant Betreutes Wohnen'],
						[4, '(Fach-)Klinik, stationäre Rehabilitationseinrichtung'],
						[5, 'Wohnheim / Übergangswohnheim'],
						[6, 'JVA, Maßregelvollzug, Sicherheitsverwahrung'],
						[7, 'Notunterkunft, Übernachtungsstelle'],
						[8, 'Ohne Wohnung'],
						[9, 'Sonstiges']
					]),
					coded('erwerb', 'Was ist Ihre aktuelle hauptsächliche Tätigkeit?', [
						[1, 'Ich bin Auszubildende/r.'],
						[2, 'Ich bin erwerbstätig (Vollzeit).'],
						[3, 'Ich bin erwerbstätig (Teilzeit).'],
						[4, 'Ich bin arbeitslos (ALG I).'],
						[5, 'Ich bin arbeitslos (ALG II).'],
						[6, 'Ich bin Schüler/in / Studierende/r.'],
						[7, 'Ich bin Hausfrau / Hausmann.'],
						[8, 'Ich bin Rentner/in / Pensionär/in.'],
						[9, 'Sonstiges']
					]),
					coded('schulden', 'Haben Sie aktuell Schulden, die aus Ihrer Sicht problematisch sind?', [
						[1, 'nein'],
						[2, 'ja, bis zu 10.000 Euro'],
						[3, 'ja, bis zu 25.000 Euro'],
						[4, 'ja, bis zu 50.000 Euro'],
						[5, 'ja, mehr als 50.000 Euro']
					])
				]
			},
			{
				id: 'abschluss',
				title: 'Ergänzende Fragen',
				questions: [
					info('digiberat_info', 'Folgende Fragen helfen uns, das Angebot der digitalen Suchtberatung weiterzuentwickeln.'),
					yesNo('digiberat1', 'Haben Sie schon einmal digitale Suchtberatung genutzt?'),
					coded('digiberat2', 'Wie sind Sie auf die digitale Suchtberatung aufmerksam geworden?', [
						[1, 'Hinweis in Suchthilfeeinrichtung vor Ort (in Präsenz)'],
						[2, 'im Internet'],
						[3, 'auf einem anderen Weg']
					]),
					// The specification says "question 79", which is the education; digiberat2 is meant.
					{
						id: 'digiberat_txt',
						type: 'text',
						variable: 'digiberat_txt',
						label: 'Wie sind Sie auf die digitale Suchtberatung aufmerksam geworden?',
						help: 'Bitte beschreiben Sie den anderen Weg.',
						required: true,
						showIf: { question: 'digiberat2', anyOf: ['digiberat2_3'] }
					},
					textarea('sonstiges', 'Gibt es noch etwas, das wir über Sie wissen sollten, damit wir Sie möglichst gut unterstützen können?', { required: false })
				]
			}
		]
	}
};
