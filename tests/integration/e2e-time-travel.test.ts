/**
 * e2e/time-travel.ts shiftSchema on real Postgres, in a schema of its own on the test database,
 * inside a transaction that is rolled back: a row's JSON columns all move, though the first
 * update gives the row a new ctid, along with its date and timestamp columns.
 */
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectionConfig } from '../../src/lib/server/db/connection';
import { LOCAL_DATABASE_URLS } from '../../src/lib/server/db/migrate';
import { shiftSchema } from '../../e2e/time-travel';

const SCHEMA = 'travel_rows';
let client: pg.Client;

beforeAll(async () => {
	client = new pg.Client(
		connectionConfig(process.env.TEST_DATABASE_URL || LOCAL_DATABASE_URLS.test)
	);
	await client.connect();
});

afterAll(async () => {
	await client?.end();
});

describe('shiftSchema', () => {
	it('moves every JSON column of a row, its dates and its timestamps, a week back', async () => {
		await client.query('begin');
		try {
			await client.query(`set local time zone 'UTC'`);
			await client.query(`create schema ${SCHEMA}`);
			await client.query(
				`create table ${SCHEMA}.snapshots (
					id int primary key, plan jsonb, notes json, at timestamptz, on_day date
				)`
			);
			await client.query(
				`insert into ${SCHEMA}.snapshots values
					(1, '{"week": "2026-12-07", "days": {"2026-12-08": 1}}',
						'{"at": "2026-12-07T18:30:00.000Z"}', '2026-12-07 18:30:00+00', '2026-12-07'),
					(2, '{"label": "Back squat"}', '["2026-12-09"]', null, null),
					(3, null, null, null, null)`
			);
			const moved = await shiftSchema(client, 7, SCHEMA);
			const { rows } = await client.query(
				`select id, plan, notes, to_char(at, 'YYYY-MM-DD"T"HH24:MI') as at, on_day::text as on_day
				   from ${SCHEMA}.snapshots order by id`
			);
			expect(rows).toEqual([
				{
					id: 1,
					plan: { week: '2026-11-30', days: { '2026-12-01': 1 } },
					notes: { at: '2026-11-30T18:30:00.000Z' },
					at: '2026-11-30T18:30',
					on_day: '2026-11-30'
				},
				{ id: 2, plan: { label: 'Back squat' }, notes: ['2026-12-02'], at: null, on_day: null },
				{ id: 3, plan: null, notes: null, at: null, on_day: null }
			]);
			expect(moved).toMatchObject({ tables: 1, columns: 2, rows: 3, jsonValues: 4 });
		} finally {
			await client.query('rollback');
		}
	});
});
