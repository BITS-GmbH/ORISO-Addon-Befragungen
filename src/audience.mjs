// Who an evaluation is addressed to, and what is known about a participant to decide it and to
// store with the answers. A client's own context holds the registration data of their sessions
// (`registration`, manifest `context: ["client.profile"]`); counsellors have none.

import { hasRole } from './auth.mjs';
import { newestProfile, profileOf } from './profile.mjs';
import { CRITERIA } from './criteria.mjs';

export { CASE_STATUSES, CRITERIA, GENDERS, RELATIONS, TOOL_NAMES } from './criteria.mjs';

export const ROLES = { asker: 'Ratsuchende', consultant: 'Beratende' };

const ids = (value) =>
	[...new Set((Array.isArray(value) ? value : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].slice(0, 500);

const prefixes = (value) =>
	[...new Set((Array.isArray(value) ? value : []).map((p) => String(p).trim()).filter((p) => /^\d{1,5}$/.test(p)))].slice(0, 500);

const LIMIT = { criteria: 20, values: 50, depth: 3 };

const count = (value, max = 100000) => {
	const number = value === '' || value === null || value === undefined ? null : Number(value);
	return Number.isInteger(number) && number >= 0 && number <= max ? number : null;
};

/**
 * Normalises a group of criteria: `{ any, items }` where an item is a criterion `{ field, not,
 * min, max, values }` or another group. `any` makes one item enough instead of all; `not` on a
 * criterion excludes whom it matches.
 */
const cleanGroup = (input, problems, depth = 1, counter = { n: 0 }) => {
	const items = [];
	for (const item of Array.isArray(input?.items) ? input.items : []) {
		if (item && Array.isArray(item.items)) {
			if (depth >= LIMIT.depth) {
				problems.push('Gruppen können höchstens zweimal verschachtelt werden.');
				continue;
			}
			const group = cleanGroup(item, problems, depth + 1, counter);
			if (group.items.length > 0) {
				items.push(group);
			}
			continue;
		}
		const field = CRITERIA[item?.field];
		if (!field) {
			continue;
		}
		counter.n += 1;
		if (counter.n > LIMIT.criteria) {
			problems.push(`Höchstens ${LIMIT.criteria} Kriterien.`);
			break;
		}
		const criterion = { field: item.field, ...(item.not === true ? { not: true } : {}) };
		if (field.kind === 'range' || field.days || field.span) {
			const min = count(item.min);
			const max = field.days ? null : count(item.max);
			if (min !== null) criterion.min = min;
			if (max !== null) criterion.max = max;
			if (min !== null && max !== null && min > max) {
				problems.push(`${field.label}: Der kleinste Wert ist größer als der größte.`);
			}
			if ((field.kind === 'range' || field.span) && min === null && max === null) {
				problems.push(`${field.label}: Geben Sie mindestens einen Wert an.`);
			}
		}
		if (field.kind === 'values') {
			const allowed = field.values ? Object.keys(field.values) : null;
			const values = [...new Set((Array.isArray(item.values) ? item.values : []).map((value) => String(value).trim().slice(0, 200)).filter(Boolean))]
				.filter((value) => (allowed ? allowed.includes(value) : !field.pattern || new RegExp(field.pattern).test(value)))
				.slice(0, LIMIT.values);
			if (values.length === 0) {
				problems.push(`${field.label}: Wählen Sie mindestens einen Wert.`);
			}
			criterion.values = values;
		}
		items.push(criterion);
	}
	return { ...(input?.any === true ? { any: true } : {}), items };
};

/** Normalises the audience of an evaluation; `problems` lists what is missing. */
export const cleanAudience = (input) => {
	const roles = (Array.isArray(input?.roles) ? input.roles : []).filter((role) => Object.hasOwn(ROLES, role));
	const problems = roles.length === 0 ? ['Wählen Sie mindestens eine Zielgruppe.'] : [];
	const criteria = cleanGroup(input?.criteria, problems);
	const percent = count(input?.sample?.percent, 100);
	const limit = count(input?.limit, 1000000);
	const validDays = count(input?.validDays, 365);
	const audience = {
		roles: [...new Set(roles)],
		tenantIds: ids(input?.tenantIds),
		agencyIds: ids(input?.agencyIds),
		postcodes: prefixes(input?.postcodes),
		...(criteria.items.length > 0 ? { criteria } : {}),
		// A random share of those who match, stable per person (the same person always falls in or out).
		...(percent !== null && percent > 0 && percent < 100 ? { sample: { percent } } : {}),
		// At most this many people are invited, the first who come by.
		...(limit ? { limit } : {}),
		// An invitation can be answered for this many days from the day it was first shown.
		...(validDays ? { validDays } : {})
	};
	return { audience, problems };
};

/** All single criteria of an audience, whatever group they are in. */
export const criteriaOf = (audience) => {
	const found = [];
	const walk = (group) => {
		for (const item of group?.items ?? []) {
			if (item.items) {
				walk(item);
			} else if (CRITERIA[item.field]) {
				found.push(item);
			}
		}
	};
	walk(audience?.criteria);
	return found;
};

/** The data sources the criteria of an audience need. */
export const sourcesOf = (audience) => new Set(criteriaOf(audience).map((criterion) => CRITERIA[criterion.field].source));

const DAY = 24 * 60 * 60 * 1000;
const within = (value, { min, max }) => value !== null && value !== undefined && (min === undefined || value >= min) && (max === undefined || value <= max);
const normal = (text) => String(text ?? '').trim().toLocaleLowerCase('de');

/**
 * Whether a criterion holds for what is known of a person: true, false, or null when the data is
 * not known (a counsellor's registration, an unreachable add-on). Unknown never matches, also not
 * when negated. `person.answer` answers for the audience queries; undefined leaves it to the data here.
 */
const holds = (criterion, person, now) => {
	const answered = person.answer?.(criterion);
	if (answered !== undefined) {
		return answered;
	}
	const registrations = person.registrations;
	const { history, tools } = person;
	switch (criterion.field) {
		case 'age':
			return registrations?.length ? registrations.some((entry) => within(entry.userAge, criterion)) : null;
		case 'gender':
			return registrations?.length ? registrations.some((entry) => criterion.values.some((value) => normal(value) === normal(entry.gender))) : null;
		case 'relation':
			return registrations?.length ? registrations.some((entry) => criterion.values.some((value) => normal(value) === normal(entry.counsellingRelation))) : null;
		case 'topic':
			return registrations?.length ? registrations.some((entry) => criterion.values.some((value) => normal(value) === normal(entry.topic?.name))) : null;
		case 'invited':
			return history ? within(history.invited, criterion) : null;
		case 'submitted':
			return history ? within(history.submitted, criterion) : null;
		case 'lastSubmittedDays':
			return history ? (history.lastSubmittedAt ? within(Math.floor((now - Date.parse(history.lastSubmittedAt)) / DAY), criterion) : false) : null;
		case 'declined':
			return history ? history.declined > 0 : null;
		case 'toolReleased':
			return tools
				? tools.some(
						(tool) =>
							criterion.values.includes(tool.id) &&
							tool.releasedAt &&
							!tool.withdrawnAt &&
							(criterion.min === undefined || now - Date.parse(tool.releasedAt) >= criterion.min * DAY)
					)
				: null;
		case 'toolUsed':
			return tools ? tools.some((tool) => criterion.values.includes(tool.id) && tool.entries > 0) : null;
		default:
			return null;
	}
};

/** Whether a group of criteria holds; see `holds`. */
export const matchesCriteria = (group, person, now = Date.now()) => {
	if (!group?.items?.length) {
		return true;
	}
	const results = group.items.map((item) => {
		if (item.items) {
			return matchesCriteria(item, person, now);
		}
		const result = holds(item, person, now);
		return result === null ? false : item.not ? !result : result;
	});
	return group.any ? results.some(Boolean) : results.every(Boolean);
};

/** Whether a person falls into the random share of an evaluation (stable per person). */
export const inSample = (audience, questionnaireId, userId) => {
	if (!audience?.sample?.percent) {
		return true;
	}
	let hash = 0x811c9dc5;
	for (const char of `${questionnaireId}:${userId}`) {
		hash = Math.imul(hash ^ char.codePointAt(0), 0x01000193) >>> 0;
	}
	return hash % 100 < audience.sample.percent;
};

/** `asker` or `consultant`; null for anyone else (admins, the service). */
export const roleOf = (claims) =>
	hasRole(claims, 'consultant') ? 'consultant' : hasRole(claims, 'user') ? 'asker' : null;

/** Whether an evaluation is open now: published and within its period. */
export const isRunning = (questionnaire, now) => {
	if (questionnaire.status !== 'active') {
		return false;
	}
	const at = new Date(now).toISOString();
	return (!questionnaire.startsAt || at >= questionnaire.startsAt) && (!questionnaire.endsAt || at <= questionnaire.endsAt);
};

/** Whether a filter needs the host's context (agencies) or registration data (postcodes). */
export const needsContext = (audience) => audience.agencyIds?.length > 0 || audience.postcodes?.length > 0 || sourcesOf(audience).has('registration');

/**
 * Whether a participant belongs to the audience. Filters of one kind are alternatives, different
 * kinds must all hold. Unknown data never matches a filter.
 */
export const matchesAudience = (audience, participant) => {
	if (!audience.roles?.includes(participant.role)) {
		return false;
	}
	if (audience.tenantIds?.length > 0 && !audience.tenantIds.includes(participant.tenantId)) {
		return false;
	}
	if (audience.agencyIds?.length > 0 && !(participant.agencyIds ?? []).some((id) => audience.agencyIds.includes(id))) {
		return false;
	}
	if (
		audience.postcodes?.length > 0 &&
		!(participant.postcodes ?? []).some((postcode) => audience.postcodes.some((prefix) => postcode.startsWith(prefix)))
	) {
		return false;
	}
	return true;
};

/**
 * What the add-on knows about the caller: role and Träger from the token, agencies (and later
 * registration data) from the host, cached briefly per user.
 */
export const createParticipants = ({ host, ttlMs = 60_000, now = () => Date.now() }) => {
	const cache = new Map();

	const context = async (claims) => {
		const hit = cache.get(claims.sub);
		if (hit && now() - hit.at < ttlMs) {
			return hit.value;
		}
		const value = (await host?.context(claims)) ?? null;
		if (value) {
			cache.set(claims.sub, { at: now(), value });
		}
		return value;
	};

	return {
		/** Role and Träger only; enough unless a filter needs more. */
		basic: (claims) => ({ role: roleOf(claims), tenantId: Number(claims.tenantId) }),
		/**
		 * Including agencies, the postcodes of all of a client's sessions and, as `profile`, the
		 * registration data of the newest session, as far as the host offers them.
		 */
		async full(claims) {
			const ctx = await context(claims);
			const registration = Array.isArray(ctx?.registration) ? ctx.registration : [];
			return {
				role: roleOf(claims),
				tenantId: Number(claims.tenantId),
				agencyIds: Array.isArray(ctx?.agencyIds) ? ctx.agencyIds.map(Number) : [],
				postcodes: registration.map((entry) => entry?.postcode).filter((p) => typeof p === 'string' && p),
				profile: newestProfile(registration),
				// The registration data of every session, for the criteria of an audience.
				registrations: registration.map(profileOf).filter(Boolean)
			};
		}
	};
};
