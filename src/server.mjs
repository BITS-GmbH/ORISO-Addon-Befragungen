import { createApp } from './app.mjs';
import { createVerifier } from './auth.mjs';
import { migrate } from './db/migrate.mjs';
import { openPool } from './db/pool.mjs';
import { createHost } from './host.mjs';
import { createTools } from './tools.mjs';
import { NAME } from './manifest.mjs';
import { seedPresets } from './presets/index.mjs';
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

const verify = createVerifier({
	jwksUrl: `${ADDONSERVICE}/addons/.well-known/jwks.json`,
	issuer: process.env.ADDONSERVICE_ISSUER ?? 'oriso-addonservice',
	audience: NAME
});

const server = createApp({
	store,
	verify,
	host: createHost({ url: `${ADDONSERVICE}/addons/host` }),
	// Optional: the Beratungstools add-on in the cluster, to prefill the tools a client was given.
	tools: process.env.BERATUNGSTOOLS_URL ? createTools({ url: process.env.BERATUNGSTOOLS_URL }) : null,
	globalTenantId: Number(process.env.GLOBAL_TENANT_ID ?? 0)
});

server.listen(port, () => console.log(`${NAME} on :${port}, AddonService ${ADDONSERVICE}`));

const stop = () =>
	server.close(async () => {
		await store.close();
		process.exit(0);
	});
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
