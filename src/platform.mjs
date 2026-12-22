// The audience queries of the core (AddonService `GET /host/audience`) and of the add-ons
// Beratungstools and Dokumentation (`GET /internal/audience`): criteria in, user ids out, with this
// add-on's own token and so always for one Träger. They answer the criteria nobody's own request
// can (course of the counselling, agencies, the work of counsellors) and the preview of how many
// people an audience has. Groups, exclusion, history and the sample are put together here.

import { CRITERIA, inSample, matchesCriteria } from './audience.mjs';

const DAY = 24 * 60 * 60 * 1000;
const PAGE = 1000;
/** Stops a source that never ends; far above any Träger. */
const MAX_PAGES = 500;
/** The core takes a parameter this often in one query. */
const MAX_VALUES = 200;

/** Stands for "nobody can answer this": the query failed or the source is not configured. */
export class Unavailable extends Error {}

/** `min` to `max` days ago as a time from (inclusive) until (exclusive). */
const daysAgo = (now, { min, max }, name) => ({
	...(max === undefined ? {} : { [`${name}From`]: new Date(now - (max + 1) * DAY + 1).toISOString() }),
	...(min === undefined ? {} : { [`${name}Until`]: new Date(now - min * DAY + 1).toISOString() })
});

const range = ({ min, max }, name) => ({
	...(min === undefined ? {} : { [`${name}Min`]: min }),
	...(max === undefined ? {} : { [`${name}Max`]: max })
});

const union = (...sets) => new Set(sets.flatMap((set) => [...set]));
const without = (set, other) => new Set([...set].filter((id) => !other.has(id)));

/**
 * @param serviceToken the add-on's own token for a Träger (`host.serviceToken`)
 * @param urls the audience routes of `core`, `tools` and `docs`; a missing one leaves its criteria unknown
 * @param ttlMs how long an answer is used again: an evaluation asks the same for everybody who comes by
 */
export const createPlatform = ({
	serviceToken,
	urls,
	store,
	fetchImpl = fetch,
	now = () => Date.now(),
	ttlMs = 15 * 60_000,
	failedTtlMs = 30_000,
	timeoutMs = 10_000,
	log = console
}) => {
	const page = async (source, tenantId, params, after) => {
		const token = await serviceToken(tenantId);
		if (!token) {
			throw new Unavailable('no own token');
		}
		const query = new URLSearchParams();
		for (const [name, value] of Object.entries({ ...params, limit: PAGE, ...(after ? { after } : {}) })) {
			for (const single of Array.isArray(value) ? value : [value]) {
				query.append(name, String(single));
			}
		}
		const response = await fetchImpl(`${urls[source]}?${query}`, {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(timeoutMs)
		});
		if (!response.ok) {
			throw new Unavailable(`answered ${response.status}`);
		}
		return response.json();
	};

	const ask = async (source, tenantId, params) => {
		if (!urls[source]) {
			throw new Unavailable(`no address for ${source}`);
		}
		const ids = new Set();
		let after = null;
		for (let count = 0; count < MAX_PAGES; count += 1) {
			const { userIds, next } = await page(source, tenantId, params, after);
			if (!Array.isArray(userIds)) {
				throw new Unavailable('answered without ids');
			}
			userIds.forEach((id) => ids.add(String(id)));
			if (!next) {
				return ids;
			}
			after = next;
		}
		throw new Unavailable('too many pages');
	};

	/** Any of many values, in as many queries as the core needs for them. */
	const askAny = async (tenantId, role, name, values) => {
		const parts = [];
		for (let from = 0; from < values.length; from += MAX_VALUES) {
			parts.push(await ask('core', tenantId, { role, [name]: values.slice(from, from + MAX_VALUES) }));
		}
		return union(...parts);
	};

	/**
	 * Clients by the status of a case. A case the documentation does not know is open once the
	 * enquiry is accepted; since when is only known for one that was ended and resumed.
	 */
	const byCaseStatus = async (tenantId, { values, min }) => {
		const until = min === undefined ? {} : { until: new Date(now() - min * DAY + 1).toISOString() };
		const having = (status, period = {}) => ask('docs', tenantId, { role: 'asker', status, ...period });
		const ended = values.filter((value) => value !== 'open');
		const parts = [];
		if (ended.length > 0) {
			parts.push(await having(ended, until));
		}
		if (values.includes('open')) {
			const open = await having(['open'], until);
			parts.push(open);
			if (min === undefined) {
				const [accepted, over] = await Promise.all([
					ask('core', tenantId, { role: 'asker', accepted: true }),
					having(['completed', 'aborted'])
				]);
				parts.push(without(accepted, over));
			}
		}
		return union(...parts);
	};

	/** The ids a criterion holds for, without regard to `not`. */
	const query = async (tenantId, role, criterion) => {
		const { field, values, min } = criterion;
		const core = (params) => ask('core', tenantId, { role, ...params });
		const tools = (params) => ask('tools', tenantId, { role, ...params });
		switch (field) {
			case 'age':
				return core({ ...(min === undefined ? {} : { ageFrom: min }), ...(criterion.max === undefined ? {} : { ageTo: criterion.max }) });
			case 'gender':
			case 'relation':
			case 'topic':
			case 'agencyTopic':
			case 'agencyRelation':
			case 'agencyPostcode':
				return core({ [field]: values });
			case 'registeredDays':
				return core(daysAgo(now(), criterion, 'registered'));
			case 'lastUsedDays':
				return core(daysAgo(now(), criterion, 'lastUsed'));
			case 'enquiryDays':
				return core(daysAgo(now(), criterion, 'enquiry'));
			case 'emailGiven':
				return core({ email: true });
			case 'enquirySent':
				return core({ enquiry: true });
			case 'accepted':
				return core({ accepted: true });
			case 'groupChat':
				return core({ groupChat: true });
			case 'appointments':
			case 'activeCases':
			case 'closedCases':
				return core(range(criterion, field));
			case 'caseStatus':
				return byCaseStatus(tenantId, criterion);
			case 'toolReleased':
				return tools({ tool: values, released: true, ...daysAgo(now(), { min }, 'released') });
			case 'toolUsed':
				return tools({ tool: values, used: true });
			case 'toolFirstUsed':
				return tools({ tool: values, ...daysAgo(now(), criterion, 'firstUsed') });
			case 'toolLastUsed':
				return tools({ tool: values, ...daysAgo(now(), criterion, 'lastUsed') });
			case 'releasesTools':
				return tools({});
			case 'documents':
				return ask('docs', tenantId, { role });
			case 'releasesSurveys':
				return new Set(await store.releasingCounsellors(tenantId));
			default:
				throw new Unavailable(`no query for ${field}`);
		}
	};

	const cache = new Map();

	const keep = (key, load) => {
		const known = cache.get(key);
		if (known && known.until > now()) {
			return known.ids;
		}
		for (const [other, entry] of cache) {
			if (entry.until <= now()) {
				cache.delete(other);
			}
		}
		const entry = { until: now() + ttlMs };
		entry.ids = load().catch((error) => {
			log.warn(`audience query ${key} failed: ${error.message}`);
			// Asked again soon, but not by every request while the source is down.
			entry.until = now() + failedTtlMs;
			return null;
		});
		cache.set(key, entry);
		return entry.ids;
	};

	const keyOf = ({ field, values, min, max }) => JSON.stringify([field, values, min, max]);

	/** The ids a criterion holds for, null when nobody can tell. */
	const idsOf = (tenantId, role, criterion) =>
		keep(`${tenantId} ${role} ${keyOf(criterion)}`, () => query(tenantId, role, criterion));

	/** Answers `criterion` for a person as `matchesCriteria` wants it. */
	const answerer = (role, sets) => (criterion, userId) => {
		if (!CRITERIA[criterion.field].roles.includes(role)) {
			return null;
		}
		return sets.has(keyOf(criterion)) ? (sets.get(keyOf(criterion))?.has(userId) ?? null) : undefined;
	};

	const setsFor = async (tenantId, role, criteria) =>
		new Map(
			await Promise.all(
				criteria
					.filter((criterion) => CRITERIA[criterion.field].roles.includes(role))
					.map(async (criterion) => [keyOf(criterion), await idsOf(tenantId, role, criterion)])
			)
		);

	return {
		/**
		 * What the queries say about one person who is here now. The person does not wait longer than
		 * `waitMs`: what is not known by then counts as unknown, and is known at the next visit.
		 */
		async personAnswers(tenantId, role, userId, criteria, waitMs = 1500) {
			let timer;
			const late = new Promise((resolve) => {
				timer = setTimeout(resolve, waitMs, null);
			});
			const asked = criteria.filter((criterion) => CRITERIA[criterion.field].source === 'platform');
			const sets = new Map(
				await Promise.all(
					asked
						.filter((criterion) => CRITERIA[criterion.field].roles.includes(role))
						.map(async (criterion) => [keyOf(criterion), await Promise.race([idsOf(tenantId, role, criterion), late])])
				)
			);
			clearTimeout(timer);
			const answer = answerer(role, sets);
			return (criterion) => answer(criterion, userId);
		},

		/**
		 * How many people of these Träger an audience has now: `matching` fulfil the criteria,
		 * `reachable` of them would be invited (not opted out, not invited before, in the sample,
		 * within the limit). Throws `Unavailable` rather than count with a criterion missing.
		 */
		async count({ audience, criteria, tenantIds, questionnaireId = null }) {
			const [optedOut, invited, histories] = await Promise.all([
				store.optedOutUsers(),
				questionnaireId ? store.invitedUsers(questionnaireId) : new Set(),
				store.evaluationHistories()
			]);
			const nothing = { invited: 0, submitted: 0, declined: 0, lastSubmittedAt: null };
			const asked = criteria.filter((criterion) => CRITERIA[criterion.field].source !== 'history');
			const byRole = {};
			let reachable = 0;
			for (const role of audience.roles) {
				byRole[role] = 0;
				for (const tenantId of tenantIds) {
					const base = [keep(`${tenantId} ${role}`, () => ask('core', tenantId, { role }))];
					if (audience.agencyIds?.length > 0) {
						base.push(keep(`${tenantId} ${role} agencies ${audience.agencyIds}`, () => askAny(tenantId, role, 'agencyId', audience.agencyIds)));
					}
					if (audience.postcodes?.length > 0) {
						base.push(
							role === 'asker'
								? keep(`${tenantId} ${role} postcodes ${audience.postcodes}`, () => askAny(tenantId, role, 'postcode', audience.postcodes))
								: new Set()
						);
					}
					const [all, ...filters] = await Promise.all(base);
					const sets = await setsFor(tenantId, role, asked);
					if (!all || filters.includes(null)) {
						throw new Unavailable(`Träger ${tenantId}`);
					}
					const failed = asked.find((criterion) => sets.get(keyOf(criterion)) === null);
					if (failed) {
						throw new Unavailable(CRITERIA[failed.field].label);
					}
					const answer = answerer(role, sets);
					for (const userId of all) {
						const person = { history: histories.get(userId) ?? nothing, answer: (criterion) => answer(criterion, userId) };
						if (!filters.every((ids) => ids.has(userId)) || !matchesCriteria(audience.criteria, person, now())) {
							continue;
						}
						byRole[role] += 1;
						if (!optedOut.has(userId) && !invited.has(userId) && (!questionnaireId || inSample(audience, questionnaireId, userId))) {
							reachable += 1;
						}
					}
				}
			}
			if (!questionnaireId && audience.sample?.percent) {
				// Who falls into the sample depends on the id the evaluation gets when it is saved.
				reachable = Math.round((reachable * audience.sample.percent) / 100);
			}
			if (audience.limit) {
				reachable = Math.min(reachable, Math.max(0, audience.limit - invited.size));
			}
			return { matching: Object.values(byRole).reduce((sum, count) => sum + count, 0), byRole, invited: invited.size, reachable };
		}
	};
};
