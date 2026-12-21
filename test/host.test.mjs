import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createHost } from '../src/host.mjs';

const answer = (status, body = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

const fakeFetch = (replies) => {
	const calls = [];
	const fetchImpl = async (url, init) => {
		calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
		const reply = replies[url];
		return typeof reply === 'function' ? reply(calls.at(-1)) : reply;
	};
	return { calls, fetchImpl };
};

const NOTE = { recipient: 'asker', appId: 'fragebogen', important: true, title: { de: 'T' }, text: { de: 'X' }, target: { slot: 'asker.navigation' } };

describe('host: notifying a user with the add-on’s own token', () => {
	it('exchanges the credential once per Träger and sends to the user by id', async () => {
		const { calls, fetchImpl } = fakeFetch({
			'http://as/addons/service-token': answer(200, { token: 'own-1', expiresIn: 300 }),
			'http://as/addons/host/notifications': answer(202, { id: 'n-1' })
		});
		const host = createHost({ url: 'http://as/addons/host', serviceTokenUrl: 'http://as/addons/service-token', credential: async () => 'sa-token', fetchImpl });

		assert.equal(await host.notifyUser(4, 'user-9', NOTE), true);
		assert.equal(await host.notifyUser(4, 'user-10', NOTE), true);

		const exchanges = calls.filter((call) => call.url.endsWith('/service-token'));
		assert.equal(exchanges.length, 1);
		assert.equal(exchanges[0].init.headers.Authorization, 'Bearer sa-token');
		assert.deepEqual(exchanges[0].body, { tenantId: 4 });
		const sent = calls.filter((call) => call.url.endsWith('/notifications'));
		assert.equal(sent[0].init.headers.Authorization, 'Bearer own-1');
		assert.equal(sent[0].body.recipient, 'user');
		assert.equal(sent[0].body.userId, 'user-9');
		assert.equal(sent[1].body.userId, 'user-10');
	});

	it('sends nothing without a credential or when the exchange is refused', async () => {
		const refused = fakeFetch({ 'http://as/addons/service-token': answer(403) });
		const host = createHost({ url: 'http://as/addons/host', serviceTokenUrl: 'http://as/addons/service-token', credential: async () => 'sa-token', fetchImpl: refused.fetchImpl });
		assert.equal(await host.notifyUser(4, 'user-9', NOTE), false);
		assert.equal(refused.calls.filter((call) => call.url.endsWith('/notifications')).length, 0);

		const none = fakeFetch({});
		const without = createHost({ url: 'http://as/addons/host', serviceTokenUrl: 'http://as/addons/service-token', fetchImpl: none.fetchImpl });
		assert.equal(await without.notifyUser(4, 'user-9', NOTE), false);
		assert.equal(none.calls.length, 0);
	});
});
