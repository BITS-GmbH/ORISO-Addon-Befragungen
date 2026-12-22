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
 * What a criterion of an audience can ask, by `field`. `kind` says what it holds: `range` a
 * least and/or most number (`min`, `max`), `values` a list of values (one is enough), `flag`
 * nothing more. Values can come with `days` (for at least `min` days) or `span` (`min` to `max`
 * days ago); without a fixed list they are free text, checked by `pattern`. `roles` says whom it
 * applies to; for anybody else it never holds. `source` says where the data comes from: the
 * registration, the add-on's own records of evaluations, the Beratungstools add-on, or
 * `platform`, the audience queries of the core and the other add-ons (src/platform.mjs).
 */
export const CRITERIA = {
	age: { label: 'Alter (Jahre)', kind: 'range', source: 'registration', roles: ASKER, group: 'Registrierung' },
	gender: { label: 'Geschlecht', kind: 'values', source: 'registration', values: GENDERS, roles: ASKER, group: 'Registrierung' },
	relation: { label: 'Beratung für', kind: 'values', source: 'registration', values: RELATIONS, roles: ASKER, group: 'Registrierung' },
	topic: { label: 'Thema', kind: 'values', source: 'registration', placeholder: 'Themen wie in ORISO, mit Komma getrennt, z. B. Alkohol, Glücksspiele', roles: ASKER, group: 'Registrierung' },
	registeredDays: { label: 'Registriert bzw. Account angelegt vor … Tagen', kind: 'range', source: 'platform', roles: BOTH, group: 'Registrierung' },
	emailGiven: { label: 'E-Mail-Adresse hinterlegt', kind: 'flag', source: 'platform', roles: ASKER, group: 'Registrierung' },
	enquirySent: { label: 'Erstanfrage gestellt', kind: 'flag', source: 'platform', roles: ASKER, group: 'Beratungsverlauf' },
	enquiryDays: { label: 'Erstanfrage vor … Tagen', kind: 'range', source: 'platform', roles: ASKER, group: 'Beratungsverlauf' },
	accepted: { label: 'Erstanfrage angenommen', kind: 'flag', source: 'platform', roles: ASKER, group: 'Beratungsverlauf' },
	caseStatus: { label: 'Beratungsstatus (Dokumentation)', kind: 'values', days: true, source: 'platform', values: CASE_STATUSES, roles: ASKER, group: 'Beratungsverlauf' },
	appointments: { label: 'Termine (Anzahl)', kind: 'range', source: 'platform', roles: BOTH, group: 'Beratungsverlauf' },
	groupChat: { label: 'Ist in einem Gruppenchat', kind: 'flag', source: 'platform', roles: BOTH, group: 'Beratungsverlauf' },
	toolReleased: { label: 'Tool freigeschaltet', kind: 'values', days: true, source: 'tools', values: TOOL_NAMES, roles: ASKER, group: 'Tools' },
	toolUsed: { label: 'Tool bearbeitet', kind: 'values', source: 'tools', values: TOOL_NAMES, roles: ASKER, group: 'Tools' },
	toolFirstUsed: { label: 'Tool zum ersten Mal bearbeitet vor … Tagen', kind: 'values', span: true, source: 'platform', values: TOOL_NAMES, roles: ASKER, group: 'Tools' },
	toolLastUsed: { label: 'Tool zuletzt bearbeitet vor … Tagen', kind: 'values', span: true, source: 'platform', values: TOOL_NAMES, roles: ASKER, group: 'Tools' },
	agencyTopic: { label: 'Beratungsstelle bietet Thema', kind: 'values', source: 'platform', placeholder: 'Themen wie in ORISO, mit Komma getrennt', roles: BOTH, group: 'Beratungsstelle' },
	agencyRelation: { label: 'Zielgruppe der Beratungsstelle', kind: 'values', source: 'platform', values: RELATIONS, roles: BOTH, group: 'Beratungsstelle' },
	agencyPostcode: { label: 'Postleitzahl der Beratungsstelle beginnt mit', kind: 'values', source: 'platform', pattern: '^\\d{1,5}$', placeholder: 'Erste Ziffern, mit Komma getrennt, z. B. 10, 12, 13', roles: BOTH, group: 'Beratungsstelle' },
	activeCases: { label: 'Aktive Fälle (Anzahl)', kind: 'range', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden' },
	closedCases: { label: 'Abgeschlossene Fälle (Anzahl)', kind: 'range', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden' },
	releasesTools: { label: 'Hat Tools freigeschaltet', kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden' },
	documents: { label: 'Hat Dokumentationen angelegt', kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden' },
	releasesSurveys: { label: 'Hat Fragebögen freigegeben', kind: 'flag', source: 'platform', roles: CONSULTANT, group: 'Arbeit der Beratenden' },
	invited: { label: 'Zu Evaluationen eingeladen (Anzahl)', kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen' },
	submitted: { label: 'An Evaluationen teilgenommen (Anzahl)', kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen' },
	lastSubmittedDays: { label: 'Letzte Teilnahme vor … Tagen', kind: 'range', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen' },
	declined: { label: 'Hat eine Evaluation abgelehnt', kind: 'flag', source: 'history', roles: BOTH, group: 'Bisherige Evaluationen' }
};
