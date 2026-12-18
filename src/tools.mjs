// Reads from the Beratungstools add-on inside the cluster, past the AddonService (ADR-034 has no
// add-on to add-on route yet), the way its `dokumentation` reader does: our add-on token of the
// counsellor's request goes to its `/internal/**` routes, which accept it when `befragungen` is in
// its TRUSTED_READERS and check the case themselves. The NetworkPolicy allows this one connection.

/** The tools released to the case's client, also withdrawn ones; null when not known. */
export const createTools = ({ url, fetchImpl = fetch, timeoutMs = 2000 }) => ({
	/**
	 * The tools a client was given, with their client's own token (criteria of an evaluation):
	 * id, release dates and whether the client has entries; never the entries. Null when not known.
	 */
	async myTools(claims) {
		try {
			const response = await fetchImpl(`${url}/internal/me/tools`, {
				headers: { Authorization: `Bearer ${claims.token}` },
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (!response.ok) {
				console.warn(`beratungstools me/tools answered ${response.status}`);
				return null;
			}
			const body = await response.json();
			return Array.isArray(body?.tools)
				? body.tools
						.filter((tool) => tool && typeof tool.id === 'string')
						.map((tool) => ({
							id: tool.id.slice(0, 64),
							releasedAt: typeof tool.releasedAt === 'string' ? tool.releasedAt : null,
							withdrawnAt: typeof tool.withdrawnAt === 'string' ? tool.withdrawnAt : null,
							entries: Number.isInteger(tool.entries) ? tool.entries : 0,
							lastChangedAt: typeof tool.lastChangedAt === 'string' ? tool.lastChangedAt : null
						}))
				: null;
		} catch (error) {
			console.warn(`beratungstools me/tools failed: ${error.message}`);
			return null;
		}
	},
	async releasedTools(claims) {
		try {
			const response = await fetchImpl(`${url}/internal/case/released-tools?lang=de`, {
				headers: { Authorization: `Bearer ${claims.token}` },
				signal: AbortSignal.timeout(timeoutMs)
			});
			if (!response.ok) {
				console.warn(`beratungstools released-tools answered ${response.status}`);
				return null;
			}
			const body = await response.json();
			return Array.isArray(body?.tools)
				? body.tools
						.filter((tool) => tool && typeof tool.id === 'string')
						.map((tool) => ({
							id: tool.id.slice(0, 64),
							title: typeof tool.title === 'string' ? tool.title.slice(0, 200) : tool.id,
							releasedAt: typeof tool.releasedAt === 'string' ? tool.releasedAt : null,
							withdrawnAt: typeof tool.withdrawnAt === 'string' ? tool.withdrawnAt : null
						}))
				: null;
		} catch (error) {
			console.warn(`beratungstools released-tools failed: ${error.message}`);
			return null;
		}
	}
});
