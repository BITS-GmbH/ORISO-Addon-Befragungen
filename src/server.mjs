import { readFile } from 'node:fs/promises';
import { createApp } from './app.mjs';
import { createVerifier } from './auth.mjs';
import { migrate } from './db/migrate.mjs';
import { openPool } from './db/pool.mjs';
import { createHost } from './host.mjs';
import { createTools } from './tools.mjs';
import { NAME } from './manifest.mjs';
import { seedPresets } from './presets/index.mjs';
import { createPlatform } from './platform.mjs';
import { createSchedule } from './schedule.mjs';
import { createStore } from './store.mjs';

const ADDONSERVICE = process.env.ADDONSERVICE_URL ?? 'http://addonservice:8090';
const port = Number(process.env.PORT ?? 8080);

if (!process.env.DATABASE_URL) {
	console.error('DATABASE_URL is missing (mariadb://user:password@host:3306/befragungen)');
	process.exit(1);
}
const pool = openPool(process.env.DATABASE_URL);
await migrate(pool);
const store = createStore(pool);
await seedPresets(store);

/**
 * Proves to the AddonService that this is the add-on, for a token of its own: the projected service
 * account token in the cluster, or ADDON_SERVICE_SECRET outside it.
 */
const SERVICE_TOKEN_FILE = process.env.SERVICE_TOKEN_FILE ?? '/var/run/secrets/oriso/addonservice/token';
const serviceCredential = async () => {
	try {
		return (await readFile(SERVICE_TOKEN_FILE, 'utf8')).trim() || null;
	} catch {
		return process.env.ADDON_SERVICE_SECRET || null;
	}
};

const verify = createVerifier({
	jwksUrl: `${ADDONSERVICE}/addons/.well-known/jwks.json`,
	issuer: process.env.ADDONSERVICE_ISSUER ?? 'oriso-addonservice',
	audience: NAME
});

const host = createHost({
	url: `${ADDONSERVICE}/addons/host`,
	serviceTokenUrl: `${ADDONSERVICE}/addons/service-token`,
	credential: serviceCredential
});

const server = createApp({
	store,
	verify,
	host,
	// Optional: the Beratungstools add-on in the cluster, to prefill the tools a client was given.
	tools: process.env.BERATUNGSTOOLS_URL ? createTools({ url: process.env.BERATUNGSTOOLS_URL }) : null,
	platform: createPlatform({
		store,
		serviceToken: host.serviceToken,
		urls: {
			core: `${ADDONSERVICE}/addons/host/audience`,
			tools: process.env.BERATUNGSTOOLS_URL ? `${process.env.BERATUNGSTOOLS_URL}/internal/audience` : null,
			// Optional: the Dokumentation add-on in the cluster, for the status of a case.
			docs: process.env.DOKUMENTATION_URL ? `${process.env.DOKUMENTATION_URL}/internal/audience` : null
		}
	}),
	globalTenantId: Number(process.env.GLOBAL_TENANT_ID ?? 0),
	// Off unless switched on: only global admins manage surveys.
	tenantAdmins: process.env.TENANT_ADMINS === 'true'
});

server.listen(port, () => console.log(`${NAME} on :${port}, AddonService ${ADDONSERVICE}`));

const schedule = createSchedule({ store, host });
schedule.start();

const stop = () =>
	server.close(async () => {
		await schedule.stop();
		await store.close();
		process.exit(0);
	});
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
