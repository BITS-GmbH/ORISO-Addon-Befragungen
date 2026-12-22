/**
 * Calls to the AddonService host API, made with the add-on token of the request being handled, or
 * for work on the add-on's own schedule with a token of its own (`notifyUser`).
 *
 * @param serviceTokenUrl `POST /addons/service-token` of the AddonService
 * @param credential what proves the add-on's identity there: its Kubernetes service account token
 *   (read anew each time, the kubelet renews it) or, outside the cluster, a configured secret
 */
export const createHost = ({ url, serviceTokenUrl = null, credential = async () => null, fetchImpl = fetch, timeoutMs = 2000 }) => {
	const request = (path, claims, init = {}) =>
		fetchImpl(`${url}${path}`, {
			...init,
			headers: { Authorization: `Bearer ${claims.token}`, ...init.headers },
			signal: AbortSignal.timeout(timeoutMs)
		});

	/** The status of the answer, or 0 when the host could not be reached. */
	const post = async (path, claims, body) => {
		try {
			const response = await request(path, claims, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!response.ok) {
				console.warn(`host ${path} answered ${response.status}`);
			}
			return response.status;
		} catch (error) {
			console.warn(`host ${path} failed: ${error.message}`);
			return 0;
		}
	};

	const ok = (status) => status >= 200 && status < 300;

	/**
	 * Sends a notification. A host that finds the add-on's own e-mail unfit refuses it with 400; the
	 * notification then goes out again without it, with the platform's neutral mail (a host before
	 * own e-mails ignores the field). A host before notification actions refuses `actions` with 400; the
	 * notification then goes out again without them, with the app's default button.
	 */
	const notify = async (claims, notification) => {
		const status = await post('/notifications', claims, notification);
		if (status === 400 && notification.email) {
			const { email, ...withoutEmail } = notification;
			return notify(claims, withoutEmail);
		}
		if (status === 400 && notification.actions) {
			const { actions, ...plain } = notification;
			return ok(await post('/notifications', claims, plain));
		}
		return ok(status);
	};

	/** The add-on's own tokens per Träger, kept until shortly before they expire. */
	const ownTokens = new Map();

	const ownToken = async (tenantId) => {
		const cached = ownTokens.get(tenantId);
		if (cached && cached.until > Date.now()) {
			return cached.token;
		}
		const secret = serviceTokenUrl ? await credential() : null;
		if (!secret) {
			console.warn('no credential for a token of the add-on itself');
			return null;
		}
		try {
			const response = await fetchImpl(serviceTokenUrl, {
				method: 'POST',
				headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
				body: JSON.stringify({ tenantId }),
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (!response.ok) {
				console.warn(`service token for Träger ${tenantId}: ${response.status}`);
				return null;
			}
			const { token, expiresIn } = await response.json();
			ownTokens.set(tenantId, { token, until: Date.now() + Math.max(0, Number(expiresIn) - 30) * 1000 });
			return token;
		} catch (error) {
			console.warn(`service token for Träger ${tenantId} failed: ${error.message}`);
			return null;
		}
	};

	const getJson = async (path, claims) => {
		try {
			const response = await request(path, claims);
			return response.ok ? await response.json() : null;
		} catch {
			return null;
		}
	};

	return {
		/** Core gates of the Träger, e.g. `{ dpa: { newCounsellingAllowed } }`; null if the host cannot tell. */
		gates: (claims) => getJson('/gates', claims),
		/** Sessions, agencies and counsellors of the token's user (ADR-034 section 6); null if unknown. */
		context: (claims) => getJson('/context', claims),
		/**
		 * The registration data of the client in a counsellor's case (manifest `context:
		 * ["client.profile"]`); null outside a case or when the host does not offer it.
		 */
		clientProfile: async (claims) => {
			const context = await getJson('/context?subject=asker', claims);
			return context?.clientProfile && typeof context.clientProfile === 'object' ? context.clientProfile : null;
		},
		notify,
		/**
		 * Notifies a user by id with the add-on's own token, for work on its own schedule (no request
		 * of the user behind it). Navigation slots only. False if no token or not delivered.
		 */
		notifyUser: async (tenantId, userId, notification) => {
			const token = await ownToken(tenantId);
			if (!token) {
				return false;
			}
			const { recipient, ...rest } = notification;
			return notify({ token }, { ...rest, recipient: 'user', userId });
		},
		/** The add-on's own token for a Träger, or null; for the audience queries (src/platform.mjs). */
		serviceToken: ownToken,
		audit: async (claims, entry) => ok(await post('/audit', claims, entry))
	};
};
