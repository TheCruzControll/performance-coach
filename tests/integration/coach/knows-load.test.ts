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
			// The coach's own tables, which a read of the memory must not touch.
			const counts = async () =>
				(
					await tx.execute<{ n: number }>(sql`select (
						(select count(*) from coach_threads where owner_id = ${ownerId}) +
						(select count(*) from coach_messages where owner_id = ${ownerId}) +
						(select count(*) from coach_notes where owner_id = ${ownerId}) +
						(select count(*) from coach_proposals where owner_id = ${ownerId}) +
						(select count(*) from agent_runs where owner_id = ${ownerId})
					)::int as n`)
				).rows[0]!.n;
			const before = await counts();
			await loadKnows(ownerId, { search: search(), origin: origin() }, { db: tx });
			expect(await counts()).toBe(before);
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
