// The test database: TEST_DATABASE_URL, by default the one of compose.yaml (npm run db:up).
// Migrates and empties it; every test file gets a fresh schema state.
import { migrate } from '../src/db/migrate.mjs';
import { openPool } from '../src/db/pool.mjs';

export const TEST_DATABASE_URL =
	process.env.TEST_DATABASE_URL ?? 'mariadb://befragungen:befragungen@127.0.0.1:3308/befragungen_test';

export const openTestPool = async () => {
	const pool = openPool(TEST_DATABASE_URL, 5);
	await migrate(pool, () => {});
	for (const table of ['responses', 'assignments', 'revisions', 'questionnaires', 'presets']) {
		await pool.query(`DELETE FROM ${table}`);
	}
	return pool;
};
