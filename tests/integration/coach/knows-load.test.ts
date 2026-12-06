/**
 * What the coach knows, as its page loads it (src/routes/(app)/profile/coach/knows.server.ts) on
 * real Postgres (v2/20b):
 * - a fresh owner has nothing: the page's empty statement
 * - what Profile holds comes back as items in the records' own words, each saying where it came
 *   from and leading to the Profile section that changes it
 * - `?from=history` makes the back link History's; anything else, Profile's
 * - reading it changes nothing: no row of the owner's changes
 * - a read that fails is the page's failed state, recorded, and the back link survives it
 */
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { saveEquipment, saveExercisePreferences } from '../../../src/lib/server/services/profile';
import { loadKnows } from '../../../src/routes/(app)/profile/coach/knows.server';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const ROUTE = '/(app)/profile/coach';

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/profile/coach',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

const search = (query = '') => new URLSearchParams(query);

describe('loadKnows', () => {
	it('gives a fresh owner no items, with Profile as the way back', async () => {
		await withRollback(async (tx) => {
			const ownerId = await makeOwner(tx);
			expect(await loadKnows(ownerId, { search: search(), origin: origin() }, { db: tx })).toEqual({
				failed: false,
				items: [],
				back: 'profile'
			});
		});
	});

	it('lists what Profile holds in its own words, saying where each came from and where to change it', async () => {
		await withRollback(async (tx) => {
			const ownerId = await makeOwner(tx);
			await saveExercisePreferences(
				ownerId,
				{ items: [{ exercise: 'Bulgarian split squat', sentiment: 'dislike' }] },
				{ db: tx }
			);
			await saveEquipment(
				ownerId,
				{ gymType: 'commercial', equipment: ['barbell'], homeEquipment: [], notes: null },
				{ db: tx }
			);

			const data = await loadKnows(ownerId, { search: search(), origin: origin() }, { db: tx });
			expect(data.failed).toBe(false);
			if (data.failed) return;
			expect(data.items.map((item) => [item.key, item.from, item.link])).toEqual([
				['preferences', 'Exercises', { href: '/profile/exercises', words: 'Change it in Profile' }],
				['equipment', 'Equipment', { href: '/profile/equipment', words: 'Change it in Profile' }]
			]);
			expect(data.items[0]!.title).toMatch(/^Dislikes Bulgarian split squat/i);
			expect(data.items.every((item) => item.forget === null)).toBe(true);
		});
	});

	it('goes back to History when History opened it, and to Profile for anything else', async () => {
		await withRollback(async (tx) => {
			const ownerId = await makeOwner(tx);
			const back = async (query: string) =>
				(await loadKnows(ownerId, { search: search(query), origin: origin() }, { db: tx })).back;
			expect(await back('from=history')).toBe('history');
			expect(await back('')).toBe('profile');
			expect(await back('from=elsewhere')).toBe('profile');
			expect(await back('from=History')).toBe('profile');
		});
	});

	it('writes nothing: opening the page leaves every row of the owner’s as it was', async () => {
		await withRollback(async (tx) => {
			const ownerId = await makeOwner(tx);
			await saveEquipment(
				ownerId,
				{ gymType: 'commercial', equipment: ['barbell'], homeEquipment: [], notes: null },
				{ db: tx }
			);
			// Every row of the owner's, whatever the table: one checksum of each table that names an
			// owner, over its rows' whole text (so an UPDATE of a timestamp changes it, not only an
			// insert or a delete), with app_errors' rows (which a failure would add) and the
			// transaction's own count of every row inserted, updated or deleted in any table.
			const snapshot = async () => {
				const tables = (
					await tx.execute<{ name: string }>(sql`select c.table_name as name
						from information_schema.columns c
						join information_schema.tables t
							on t.table_schema = c.table_schema and t.table_name = c.table_name
						where c.table_schema = 'public' and c.column_name = 'owner_id'
							and t.table_type = 'BASE TABLE'
						order by c.table_name`)
				).rows.map((row) => row.name);
				const sums: Record<string, string> = {};
				for (const name of tables) {
					sums[name] = (
						await tx.execute<{ sum: string }>(sql`select md5(coalesce(
							string_agg(r::text, '|' order by r::text), '')) as sum
							from ${sql.identifier(name)} r where r.owner_id::text = ${ownerId}`)
					).rows[0]!.sum;
				}
				const errors = (
					await tx.execute<{ n: number }>(sql`select count(*)::int as n from app_errors`)
				).rows[0]!.n;
				const writes = (
					await tx.execute<{ n: number }>(sql`select coalesce(
						sum(n_tup_ins + n_tup_upd + n_tup_del), 0)::int as n from pg_stat_xact_user_tables`)
				).rows[0]!.n;
				return { sums, errors, writes };
			};
			const before = await snapshot();
			// The owner's tables are found, or the checksums prove nothing.
			expect(Object.keys(before.sums)).toEqual(expect.arrayContaining(['coach_threads']));
			await loadKnows(ownerId, { search: search(), origin: origin() }, { db: tx });
			expect(await snapshot()).toEqual(before);
		});
	});
});

describe('loadKnows when the database cannot be read', () => {
	it('answers with its failed state, records the failure and keeps the way back', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				const request = origin();
				expect(
					await loadKnows(
						crypto.randomUUID(),
						{ search: search('from=history'), origin: request },
						{ db: broken.db, errorsDb: tx }
					)
				).toEqual({ failed: true, back: 'history' });
				const [error] = await findErrorsByRequestId(request.requestId, { db: tx });
				expect(error).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: ROUTE,
					context: expect.objectContaining({ load: 'coach-knows' })
				});
			});
		} finally {
			await broken.close();
		}
	});
});
