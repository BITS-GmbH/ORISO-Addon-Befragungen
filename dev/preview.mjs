// Local preview without ORISO: `npm run preview`, then open http://localhost:5180.
// Runs the real backend on an in-memory database with example questionnaires. Instead of the
// AddonService's signed tokens, the preview page sends the claims of the chosen role in plain
// base64 (never do this outside the preview). React comes from esm.sh.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createApp } from '../src/app.mjs';
import { openStore } from '../src/store.mjs';
import { cleanDefinition } from '../src/survey.mjs';
import { exampleEvaluation, exampleInstrument } from './examples.mjs';

const port = Number(process.env.PORT ?? 5180);
const page = new URL('./preview.html', import.meta.url);

const store = openStore(':memory:');
const by = 'preview-admin';
const clean = (definition) => cleanDefinition(definition, () => Math.random().toString(36).slice(2, 10)).definition;
const instrument = store.createQuestionnaire({ kind: 'instrument', definition: clean(exampleInstrument), by });
store.setStatus(instrument.id, 'active');
const evaluation = store.createQuestionnaire({
	kind: 'evaluation',
	definition: clean(exampleEvaluation),
	audience: { roles: ['asker', 'consultant'], tenantIds: [], agencyIds: [], postcodes: [] },
	by
});
store.setStatus(evaluation.id, 'active');

const verify = async (authorization) => {
	const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
	try {
		return token ? { ...JSON.parse(Buffer.from(token, 'base64url').toString('utf8')), token } : null;
	} catch {
		return null;
	}
};

const app = createApp({ store, verify });

createServer(async (req, res) => {
	const path = new URL(req.url, 'http://localhost').pathname;
	if (path === '/') {
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
		return res.end(await readFile(page));
	}
	app.emit('request', req, res);
}).listen(port, () => console.log(`preview on http://localhost:${port}`));
