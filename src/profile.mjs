// The registration data of a client, as the counsellor's client profile in ORISO shows it for a
// session (host context `clientProfile`, manifest `context: ["client.profile"]`). Only what an
// evaluation needs is kept: no username, no display name.

const text = (value, max) => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null);
const code = (value) => (typeof value === 'number' && Number.isFinite(value) ? String(value) : text(value, 20));
const id = (value) => (Number.isInteger(Number(value)) && value !== null && value !== '' ? Number(value) : null);

/**
 * `consultingType`, `topic` ({ id, name }), `postcode`, and the registration codes `age` and
 * `state`; read the codes with `consultingType` as ORISO does (0: addiction age groups, otherwise
 * U25 ages and German states). Null when nothing is known.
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
		state: code(raw.state)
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
	{ label: 'Bundesland (Code)', name: 'state_code', value: (p) => p?.state ?? '' }
];
