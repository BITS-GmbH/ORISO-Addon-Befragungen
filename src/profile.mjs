// The registration data of a client for one session: in a counsellor's case the host context's
// `clientProfile`, in the client's own context an entry of `registration` (manifest
// `context: ["client.profile"]`). Only what an evaluation needs is kept: no username, no display
// name.

const text = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
const code = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value, 20));
const id = (value) => (Number.isInteger(Number(value)) && value !== null && value !== '' ? Number(value) : null);

/**
 * `consultingType`, `topic` ({ id, name }), `postcode`, the registration codes `age` and `state`
 * (read them with `consultingType` as ORISO does: 0 addiction age groups, otherwise U25 ages and
 * German states), and what the registration asked for: `userAge` in years, `gender` and
 * `counsellingRelation`. Null when nothing is known.
 */
export const profileOf = (raw) => {
	if (!raw || typeof raw !== 'object') {
		return null;
	}
	const topicId = id(raw.topic?.id);
	const profile = {
		consultingType: id(raw.consultingType),
		topic: topicId === null && !text(raw.topic?.name, 200) ? null : { id: topicId, name: text(raw.topic?.name, 200) },
		postcode: text(raw.postcode, 10),
		age: code(raw.age),
		state: code(raw.state),
		userAge: Number.isInteger(raw.userAge) && raw.userAge >= 0 && raw.userAge < 150 ? raw.userAge : null,
		gender: text(raw.gender, 50),
		counsellingRelation: text(raw.counsellingRelation, 50)
	};
	return Object.values(profile).some((value) => value !== null) ? profile : null;
};

/** The columns of the profile in the exports: readable header, coded header, value. */
export const PROFILE_COLUMNS = [
	{ label: 'Beratungstyp', name: 'consulting_type', value: (p) => p?.consultingType ?? '' },
	{ label: 'Thema', name: 'topic', value: (p) => p?.topic?.name ?? '' },
	{ label: 'Themen-ID', name: 'topic_id', value: (p) => p?.topic?.id ?? '' },
	{ label: 'PLZ', name: 'postcode', value: (p) => p?.postcode ?? '' },
	{ label: 'Alter (Code)', name: 'age_code', value: (p) => p?.age ?? '' },
	{ label: 'Bundesland (Code)', name: 'state_code', value: (p) => p?.state ?? '' },
	{ label: 'Alter (Jahre)', name: 'age_years', value: (p) => p?.userAge ?? '' },
	{ label: 'Geschlecht', name: 'gender', value: (p) => p?.gender ?? '' },
	{ label: 'Beratung für', name: 'counselling_relation', value: (p) => p?.counsellingRelation ?? '' }
];

/** The newest of a client's registrations (highest session id), as a profile; null without any. */
export const newestProfile = (registrations) => {
	const sorted = [...(Array.isArray(registrations) ? registrations : [])]
		.filter((entry) => entry && typeof entry === 'object')
		.sort((a, b) => Number(b.sessionId ?? 0) - Number(a.sessionId ?? 0));
	return sorted.length > 0 ? profileOf(sorted[0]) : null;
};
