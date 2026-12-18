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

/**
 * What a criterion of an audience can ask, by `field`. `kind` says what it holds: `range` a
 * least and/or most number (`min`, `max`), `values` a list of values (one is enough), `flag`
 * nothing more. `source` says where the data comes from: the registration (clients only), the
 * add-on's own records of evaluations, or the Beratungstools add-on (clients only).
 */
export const CRITERIA = {
	age: { label: 'Alter (Jahre, Registrierung)', kind: 'range', source: 'registration' },
	gender: { label: 'Geschlecht (Registrierung)', kind: 'values', source: 'registration', values: GENDERS },
	relation: { label: 'Beratung für (Registrierung)', kind: 'values', source: 'registration', values: RELATIONS },
	topic: { label: 'Thema (Registrierung)', kind: 'values', source: 'registration' },
	invited: { label: 'Zu Evaluationen eingeladen (Anzahl)', kind: 'range', source: 'history' },
	submitted: { label: 'An Evaluationen teilgenommen (Anzahl)', kind: 'range', source: 'history' },
	lastSubmittedDays: { label: 'Letzte Teilnahme vor … Tagen', kind: 'range', source: 'history' },
	declined: { label: 'Hat eine Evaluation abgelehnt', kind: 'flag', source: 'history' },
	toolReleased: { label: 'Tool freigeschaltet (seit mindestens … Tagen)', kind: 'values', days: true, source: 'tools', values: TOOL_NAMES },
	toolUsed: { label: 'Tool bearbeitet', kind: 'values', source: 'tools', values: TOOL_NAMES }
};
