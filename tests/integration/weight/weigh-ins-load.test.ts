/**
 * Weigh-ins' load (src/routes/(app)/progress/weight/weigh-ins.server.ts) on real Postgres: the
 * owner's weigh-ins of the last months by month in words, on the owner's day, in their unit; Show
 * older once an older one exists; a read that fails (the database gone, or the test cookie's
 * forced failure) is recorded as `weighIns` and gives the page that says it did not load.
 */
import { describe, expect, it } from 'vitest';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { saveBasics } from '../../../src/lib/server/services/profile';
import { logWeight } from '../../../src/lib/server/services/weight';
import { loadWeighIns } from '../../../src/routes/(app)/progress/weight/weigh-ins.server';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const NOW = new Date('2026-11-22T12:00:00Z');
const ROUTE = '/(app)/progress/weight';
const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/progress/weight',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

describe('Weigh-ins, loaded', () => {
	it('lists the last three months by month, newest first, with Show older and the back link', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			for (const [measuredOn, value] of [
				['2026-08-31', 85],
				['2026-09-01', 84.5],
				['2026-10-12', 82.5],
				['2026-11-22', 81]
			] as const) {
				await logWeight(owner, { value, unit: 'kg', measuredOn }, { db, now: () => NOW });
			}
			const data = await loadWeighIns(owner, { months: 3, period: '4w', origin: origin() }, NOW, {
				db
			});
			expect(data).toMatchObject({ failed: false, back: '/progress?view=weight&period=4w' });
			expect(
				data.groups.map((g) => [g.label, g.rows.map((r) => r.kind === 'entry' && r.name)])
			).toEqual([
				['November', ['Sunday 22']],
				['October', ['Monday 12']],
				['September', ['Tuesday 1']]
			]);
			expect(data.older).toMatchObject({
				key: 'older',
				href: '/progress/weight?months=6&period=4w',
				quiet: true
			});
			expect(data.weight).toMatchObject({ unit: 'kg', today: '2026-11-22' });
			// Six months reach the first weigh-in: nothing is older.
			const six = await loadWeighIns(owner, { months: 6, period: '12w', origin: origin() }, NOW, {
				db
			});
			expect(six.older).toBeNull();
			expect(six.groups.map((g) => g.month)).toEqual(['2026-11', '2026-10', '2026-09', '2026-08']);
		});
	});

	it('says the weights in the owner’s unit, and reads the owner’s own day', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			// 23:30 on the 21st in UTC is already the 22nd in Auckland: the day the months run to.
			await saveBasics(
				owner,
				{ name: 'Niko', weightUnit: 'lb', distanceUnit: 'km', timeZone: 'Pacific/Auckland' },
				{ db }
			);
			await logWeight(
				owner,
				{ value: 176, unit: 'lb', measuredOn: '2026-11-22' },
				{ db, now: () => new Date('2026-11-21T23:30:00Z') }
			);
			const data = await loadWeighIns(
				owner,
				{ months: 3, period: '12w', origin: origin() },
				new Date('2026-11-21T23:30:00Z'),
				{ db }
			);
			expect(data.weight).toMatchObject({ unit: 'lb', today: '2026-11-22', range: [55, 770] });
			expect(data.groups[0]!.rows[0]).toMatchObject({ name: 'Sunday 22' });
			expect(data.groups[0]!.rows[0]).toMatchObject({
				value: expect.stringMatching(/^176\.0\s?lb$/)
			});
		});
	});

	it('is empty with no weigh-in, and not failed', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const data = await loadWeighIns(owner, { months: 3, period: '12w', origin: origin() }, NOW, {
				db
			});
			expect(data).toMatchObject({ failed: false, groups: [], older: null });
		});
	});
});

describe('Weigh-ins, when the read fails', () => {
	it('records a forced failure and says it did not load, the way back kept', async () => {
		await withRollback(async (db) => {
			const request = origin();
			const data = await loadWeighIns(
				crypto.randomUUID(),
				{ months: 3, period: '26w', fail: true, origin: request },
				NOW,
				{ db, errorsDb: db }
			);
			expect(data).toEqual({
				failed: true,
				back: '/progress?view=weight&period=26w',
				groups: [],
				older: null,
				weight: null
			});
			const recorded = await findErrorsByRequestId(request.requestId, { db });
			expect(recorded).toHaveLength(1);
			expect(recorded[0]).toMatchObject({
				kind: 'load',
				status: 500,
				routeId: ROUTE,
				context: expect.objectContaining({ load: 'weighIns' })
			});
		});
	});

	it('fails soft when the database cannot be reached', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				const request = origin();
				const data = await loadWeighIns(
					crypto.randomUUID(),
					{ months: 3, period: '12w', origin: request },
					NOW,
					{ db: broken.db, errorsDb: tx }
				);
				expect(data.failed).toBe(true);
				expect(await findErrorsByRequestId(request.requestId, { db: tx })).toHaveLength(1);
			});
		} finally {
			await broken.close();
		}
	});
});
