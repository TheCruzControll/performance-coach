import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createDatabase, createPool, readsTogether } from './client.ts';
import * as schema from './schema';

/** Nothing listens here, and nothing below connects. */
const NOWHERE = 'postgres://localhost:1/nowhere';

describe('readsTogether', () => {
	it('lets reads run together on a pool, the app database included', async () => {
		const pool = createPool(NOWHERE);
		try {
			expect(readsTogether(createDatabase(pool))).toBe(true);
			expect(readsTogether()).toBe(true);
		} finally {
			await pool.end();
		}
	});

	it('keeps them in turn on one client, which runs one statement at a time', () => {
		const client = new pg.Client({ connectionString: NOWHERE });
		expect(readsTogether(drizzle({ client, schema }))).toBe(false);
	});
});
