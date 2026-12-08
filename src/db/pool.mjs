import { createPool } from 'mariadb';

/** A connection pool for `mariadb://user:password@host:port/database`. Times are UTC. */
export const openPool = (url, connectionLimit = 10) => {
	const parsed = new URL(url);
	return createPool({
		host: parsed.hostname,
		port: Number(parsed.port || 3306),
		user: decodeURIComponent(parsed.username),
		password: decodeURIComponent(parsed.password),
		database: parsed.pathname.replace(/^\//, ''),
		connectionLimit,
		timezone: 'Z',
		bigIntAsNumber: true,
		insertIdAsNumber: true,
		decimalAsNumber: true
	});
};
