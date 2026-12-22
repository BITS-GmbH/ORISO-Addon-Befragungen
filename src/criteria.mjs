// What the criteria of an evaluation's audience can ask, shared by the server (src/audience.mjs)
// and the editor (served as /ui/criteria.mjs). No Node APIs here.

/** Registration values of ORISO with their German names. */
export const GENDERS = { MALE: 'männlich', FEMALE: 'weiblich', DIVERSE: 'divers', OTHER: 'anderes', NOT_PROVIDED: 'keine Angabe' };
export const RELATIONS = { SELF_COUNSELLING: 'Betroffene', RELATIVE_COUNSELLING: 'Angehörige', PARENTAL_COUNSELLING: 'Eltern' };

/** The tools of the Beratungstools add-on, by id. */
export const TOOL_NAMES = {
	goals: 'Ausgangssituation und Ziele',
	'consumption-diary': 'Konsumtagebuch',
	'risk-situations': 'Risikosituationen und Kontrollstrategien',
	balance: 'Motivationswaage',
	'emergency-kit': 'Notfallkoffer',
	active: 'Aktiv sein',
	'relatives-diary': 'Tagebuch für Angehörige',
	'traffic-light': 'Ampelmodell',
	'positive-perception': 'Positives Wahrnehmen'
};

/** The status a counsellor gives a case in the documentation add-on. */
export const CASE_STATUSES = { open: 'offen', completed: 'abgeschlossen', aborted: 'abgebrochen' };

const ASKER = ['asker'];
const CONSULTANT = ['consultant'];
const BOTH = ['asker', 'consultant'];

/**
 * What a criterion of an audience can ask, by `field`; `hint` explains it in the editor. `kind` says what it holds: `range` a
 * least and/or most number (`min`, `max`), `values` a list of values (one is enough), `flag`
 * nothing more. Values can come with `days` (for at least `min` days) or `span` (`min` to `max`
 * days ago); without a fixed list they are free text, checked by `pattern`. `roles` says whom it
 * applies to; for anybody else it never holds. `source` says where the data comes from: the
 * registration, the add-on's own records of evaluations, the Beratungstools add-on, or
 * `platform`, the audience queries of the core and the other add-ons (src/platform.mjs).
 */
export const CRITERIA = {
	age: {
		label: 'Alter (Jahre)',
		hint: 'Alter aus der Registrierung. „von“ und „bis“ zählen mit, eines von beiden genügt. Bei mehreren Beratungen reicht es, wenn eine passt.',
		kind: 'range', source: 'registration', roles: ASKER, group: 'Registrierung'
	},
	gender: {
		label: 'Geschlecht',
		hint: 'Geschlecht aus der Registrierung. Bei mehreren angekreuzten Werten reicht einer.',
		kind: 'values', source: 'registration', values: GENDERS, roles: ASKER, group: 'Registrierung'
	},
	relation: {
		label: 'Beratung für',
		hint: 'Für wen die Person Beratung sucht, laut Registrierung. Bei mehreren angekreuzten Werten reicht einer.',
		kind: 'values', source: 'registration', values: RELATIONS, roles: ASKER, group: 'Registrierung'
	},
	topic: {
		label: 'Thema',
		hint: 'Thema, das bei der Registrierung gewählt wurde. Schreibweise wie in ORISO, Groß- und Kleinschreibung ist egal. Bei mehreren Themen reicht eines.',
		kind: 'values', source: 'registration', placeholder: 'Themen wie in ORISO, mit Komma getrennt, z. B. Alkohol, Glücksspiele', roles: ASKER, group: 'Registrierung'
	},
	registeredDays: {
		label: 'Registriert bzw. Account angelegt vor … Tagen',
		hint: 'Wie lange das Konto schon besteht, in ganzen Tagen. Beispiel: von 28 bis 35 trifft alle, deren Konto vor 28 bis 35 Tagen angelegt wurde.',
		kind: 'range', source: 'platform', roles: BOTH, group: 'Registrierung'
	},
	lastUsedDays: {
		label: 'Plattform zuletzt genutzt vor … Tagen',
		hint: 'Letzter Login oder letzte bewusste Nutzung (Klick oder Eingabe), in ganzen Tagen. Beispiel: von 28 trifft alle, die seit mindestens 28 Tagen nicht da waren. Weil eine Evaluation erst beim Öffnen der Plattform erscheint, erreicht sie solche Personen bisher nicht; die berechnete Anzahl stimmt trotzdem. Ältere Konten tragen bis zur nächsten Nutzung das Datum, an dem die Erfassung begann.',
		kind: 'range', source: 'platform', roles: BOTH, group: 'Nutzung'
	},
	emailGiven: {
		label: 'E-Mail-Adresse hinterlegt',
		hint: 'Im Konto ist eine E-Mail-Adresse hinterlegt. Ob die Person E-Mail-Benachrichtigungen eingeschaltet hat, wird nicht geprüft.',
		kind: 'flag', source: 'platform', roles: ASKER, group: 'Registrierung'
	},
	enquirySent: {
		label: 'Erstanfrage gestellt',
		hint: 'Die Person hat mindestens eine Erstanfrage abgeschickt, egal ob sie schon angenommen wurde. Wer über einen direkten Link oder eine Einladung gleich bei Beratenden gelandet ist, hat keine Erstanfrage und passt hier nicht.',
		kind: 'flag', source: 'platform', roles: ASKER, group: 'Beratungsverlauf'
	},
	enquiryDays: {
		label: 'Erstanfrage vor … Tagen',
		hint: 'Wann die Erstanfrage abgeschickt wurde, in ganzen Tagen. Beispiel: von 28 bis 35 trifft alle, die vor 28 bis 35 Tagen angefragt haben. Bei mehreren Anfragen reicht eine passende. Beratungen, die über einen direkten Link oder eine Einladung begonnen haben, haben keine Erstanfrage und passen nicht.',
		kind: 'range', source: 'platform', roles: ASKER, group: 'Beratungsverlauf'
	},
	accepted: {
		label: 'Erstanfrage angenommen',
		hint: 'Beratende haben mindestens eine Anfrage der Person angenommen. Auch inzwischen beendete Beratungen zählen, ebenso Beratungen, die über einen direkten Link oder eine Einladung gleich bei Beratenden begonnen haben.',
		kind: 'flag', source: 'platform', roles: ASKER, group: 'Beratungsverlauf'
	},
	caseStatus: {
		label: 'Beratungsstatus (Dokumentation)',
		hint: 'Status, den Beratende im Add-on Dokumentation setzen. „Offen“ ist auch, wessen Anfrage angenommen ist und für wen dort nichts eingetragen wurde. Mit einer Angabe bei „seit mindestens“ zählt „offen“ nur, wenn der Fall beendet und wieder aufgenommen wurde.',
		kind: 'values', days: true, source: 'platform', values: CASE_STATUSES, roles: ASKER, group: 'Beratungsverlauf'
	},
	appointments: {
		label: 'Termine (Anzahl)',
		hint: 'Anzahl der vereinbarten Termine, vergangene und kommende. Abgesagte zählen nicht. „bis 0“ trifft alle ohne Termin.',
		kind: 'range', source: 'platform', roles: BOTH, group: 'Beratungsverlauf'
	},
	groupChat: {
		label: 'Ist in einem Gruppenchat',
		hint: 'Die Person ist jetzt in einem Gruppenchat. Beendete Gruppenchats werden gelöscht und zählen deshalb nicht, Chats nur unter Beratenden auch nicht.',
		kind: 'flag', source: 'platform', roles: BOTH, group: 'Beratungsverlauf'
	},
	toolReleased: {
		label: 'Tool freigeschaltet',
		hint: 'Ein angekreuztes Tool ist für die Person freigeschaltet. Zurückgenommene Freischaltungen zählen nicht. Die Tage beziehen sich auf den Zeitpunkt der Freischaltung.',
		kind: 'values', days: true, source: 'tools', values: TOOL_NAMES, roles: ASKER, group: 'Tools'
	},
	toolUsed: {
		label: 'Tool bearbeitet',
		hint: 'Die Person hat in einem angekreuzten Tool mindestens einen Eintrag gespeichert. Nur öffnen zählt nicht.',
		kind: 'values', source: 'tools', values: TOOL_NAMES, roles: ASKER, group: 'Tools'
	},
	toolFirstUsed: {
		label: 'Tool zum ersten Mal bearbeitet vor … Tagen',
		hint: 'Wann in einem angekreuzten Tool der erste Eintrag gespeichert wurde, in ganzen Tagen. Gelöschte Einträge zählen nicht.',
		kind: 'values', span: true, source: 'platform', values: TOOL_NAMES, roles: ASKER, group: 'Tools'
	},
	toolLastUsed: {
		label: 'Tool zuletzt bearbeitet vor … Tagen',
		hint: 'Wann in einem angekreuzten Tool zuletzt etwas gespeichert oder geändert wurde, in ganzen Tagen. Beispiel: von 28 trifft alle, die es seit mindestens 28 Tagen nicht mehr bearbeitet haben.',
		kind: 'values', span: true, source: 'platform', values: TOOL_NAMES, roles: ASKER, group: 'Tools'
	},
	agencyTopic: {
		label: 'Beratungsstelle bietet Thema',
		hint: 'Die Beratungsstelle der Person bietet eines dieser Themen an. Das ist nicht unbedingt das Thema, das die Person selbst gewählt hat. Schreibweise wie in ORISO.',
		kind: 'values', source: 'platform', placeholder: 'Themen wie in ORISO, mit Komma getrennt', roles: BOTH, group: 'Beratungsstelle'
	},
	agencyRelation: {
		label: 'Zielgruppe der Beratungsstelle',
		hint: 'An wen sich die Beratungsstelle der Person laut ihren Einstellungen richtet. Bei mehreren angekreuzten Werten reicht einer.',
		kind: 'values', source: 'platform', values: RELATIONS, roles: BOTH, group: 'Beratungsstelle'
	},
	agencyPostcode: {
		label: 'Postleitzahl der Beratungsstelle beginnt mit',
		hint: 'Postleitzahl der Beratungsstelle, nicht die der Person. Beispiel: 10, 12 trifft alle Beratungsstellen, deren Postleitzahl mit 10 oder 12 beginnt.',
		kind: 'values', source: 'platform', pattern: '^\\d{1,5}$', placeholder: 'Erste Ziffern, mit Komma getrennt, z. B. 10, 12, 13', roles: BOTH, group: 'Beratungsstelle'
	},
	activeCases: {
		label: 'Aktive Fälle (Anzahl)',
		hint: 'Anzahl der angenommenen Beratungen, die noch laufen. „bis 0“ trifft Beratende ohne laufenden Fall.',
		kind: 'range', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden'
	},
	closedCases: {
		label: 'Abgeschlossene Fälle (Anzahl)',
		hint: 'Anzahl der Beratungen, die in ORISO beendet oder archiviert sind. Der Status aus dem Add-on Dokumentation zählt hier nicht.',
		kind: 'range', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden'
	},
	releasesTools: {
		label: 'Hat Tools freigeschaltet',
		hint: 'Hat mindestens einmal ein Tool für Ratsuchende freigeschaltet, auch wenn das später zurückgenommen wurde.',
		kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden'
	},
	documents: {
		label: 'Hat Dokumentationen angelegt',
		hint: 'Hat mindestens einen Eintrag im Add-on Dokumentation geschrieben.',
		kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden'
	},
	releasesSurveys: {
		label: 'Hat Fragebögen freigegeben',
		hint: 'Hat mindestens einmal einen Fragebogen für Ratsuchende freigegeben, auch wenn das später zurückgenommen wurde.',
		kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden'
	},
	invited: {
		label: 'Zu Evaluationen eingeladen (Anzahl)',
		hint: 'Wie viele Evaluationen der Person schon angezeigt wurden, egal ob sie geantwortet hat.',
		kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen'
	},
	submitted: {
		label: 'An Evaluationen teilgenommen (Anzahl)',
		hint: 'Wie viele Evaluationen die Person abgeschickt hat. Fragebögen aus der Beratung zählen nicht. „bis 0“ trifft alle, die noch nie teilgenommen haben.',
		kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen'
	},
	lastSubmittedDays: {
		label: 'Letzte Teilnahme vor … Tagen',
		hint: 'Wann die Person zuletzt eine Evaluation abgeschickt hat, in ganzen Tagen. Wer noch nie teilgenommen hat, passt hier nicht.',
		kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen'
	},
	declined: {
		label: 'Hat eine Evaluation abgelehnt',
		hint: 'Die Person hat mindestens eine Evaluation abgelehnt. Wer gar keine weiteren Befragungen möchte, wird ohnehin nie eingeladen.',
		kind: 'flag', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen'
	}
};
