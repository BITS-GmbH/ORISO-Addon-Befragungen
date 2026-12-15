// Who an evaluation is addressed to, and what is known about a participant to decide it and to
// store with the answers. A client's own context holds the registration data of their sessions
// (`registration`, manifest `context: ["client.profile"]`); counsellors have none.

import { hasRole } from './auth.mjs';
import { newestProfile } from './profile.mjs';

export const ROLES = { asker: 'Ratsuchende', consultant: 'Beratende' };

const ids = (value) =>
	[...new Set((Array.isArray(value) ? value : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].slice(0, 500);

const prefixes = (value) =>
	[...new Set((Array.isArray(value) ? value : []).map((p) => String(p).trim()).filter((p) => /^\d{1,5}$/.test(p)))].slice(0, 500);

/** Normalises the audience of an evaluation; `problems` lists what is missing. */
export const cleanAudience = (input) => {
	const roles = (Array.isArray(input?.roles) ? input.roles : []).filter((role) => Object.hasOwn(ROLES, role));
	const audience = {
		roles: [...new Set(roles)],
		tenantIds: ids(input?.tenantIds),
		agencyIds: ids(input?.agencyIds),
		postcodes: prefixes(input?.postcodes)
	};
	return { audience, problems: audience.roles.length === 0 ? ['Wählen Sie mindestens eine Zielgruppe.'] : [] };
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
export const needsContext = (audience) => audience.agencyIds?.length > 0 || audience.postcodes?.length > 0;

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
				profile: newestProfile(registration)
			};
		}
	};
};
