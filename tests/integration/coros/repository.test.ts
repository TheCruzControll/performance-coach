/**
 * COROS persistence on real Postgres (plan/coros-fitness-sync.md, S2): one connection per owner,
 * the sync lease, a snapshot per day, and activities upserted by COROS's id.
 */
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createCorosRepository, SYNC_LEASE_MS } from '../../../src/lib/server/db';
import { withRollback } from '../helpers';
import { makeOwner, makeSecondOwner } from '../profile/fixtures';

const NOW = new Date('2026-12-07T09:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);

const SIGN_IN = {
	mcpUrl: 'https://mcpus.coros.com/mcp',
	clientId: 'client-1',
	accessTokenSealed: 'v1.k.a.b.c',
	accessExpiresAt: later(30 * 86_400_000),
	refreshTokenSealed: 'v1.k.d.e.f'
};

const snapshot = (takenOn: string, restingHr: number) => ({
	takenOn,
	takenAt: NOW,
	restingHr,
	raw: { restingHr: `${takenOn}: ${restingHr} bpm` }
});

const activity = (labelId: string, startedAt: Date, sport: 'run' | 'strength' = 'run') => ({
	labelId,
	sportType: sport === 'run' ? 100 : 402,
	sport,
	startedAt,
	distanceMetres: 5000,
	durationSeconds: 1500,
	raw: { detail: 'Distance: 5.00 km' },
	importedAt: NOW
});

describe('the COROS connection', () => {
	it('keeps one row per owner; a new sign-in replaces it', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.connect(owner, SIGN_IN, NOW);
			await repo.finishSync(owner, { status: 'reauth_needed', error: 'invalid_grant' }, NOW);
			const again = await repo.connect(owner, { ...SIGN_IN, clientId: 'client-2' }, later(1000));
			expect(again).toMatchObject({
				clientId: 'client-2',
				lastSyncStatus: null,
				lastSyncError: null
			});
			const { rows } = await db.execute(sql`select count(*)::int as n from coros_connections`);
			expect(rows[0]).toEqual({ n: 1 });
		});
	});

	it('replaces both tokens after a refresh', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.connect(owner, SIGN_IN, NOW);
			const tokens = {
				accessTokenSealed: 'new-a',
				accessExpiresAt: later(1),
				refreshTokenSealed: 'new-r'
			};
			await repo.saveTokens(owner, tokens, NOW);
			expect(await repo.connection(owner)).toMatchObject(tokens);
		});
	});

	it('refuses an error that is not a short code', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.connect(owner, SIGN_IN, NOW);
			await expect(
				repo.finishSync(owner, { status: 'failed', error: 'Bearer eyJhbGciOi leaked' }, NOW)
			).rejects.toThrow();
		});
	});
});

describe('the sync lease', () => {
	it('lets one sync in, until it finishes or its lease runs out', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			expect(await repo.claimSync(owner, NOW)).toBe(false);
			await repo.connect(owner, SIGN_IN, NOW);
			expect(await repo.claimSync(owner, NOW)).toBe(true);
			expect(await repo.claimSync(owner, later(1000))).toBe(false);
			expect(await repo.claimSync(owner, later(SYNC_LEASE_MS + 1))).toBe(true);
			await repo.finishSync(
				owner,
				{ status: 'ok', error: null, activitiesSyncedTo: '2026-12-07' },
				later(SYNC_LEASE_MS + 2)
			);
			expect(await repo.connection(owner)).toMatchObject({
				syncStartedAt: null,
				lastSyncStatus: 'ok',
				activitiesSyncedTo: '2026-12-07'
			});
			expect(await repo.claimSync(owner, later(SYNC_LEASE_MS + 3))).toBe(true);
		});
	});
});

describe('snapshots', () => {
	it('keeps one per day, the latest sync winning', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertSnapshot(owner, snapshot('2026-12-06', 54), NOW);
			await repo.upsertSnapshot(owner, snapshot('2026-12-07', 53), NOW);
			await repo.upsertSnapshot(owner, snapshot('2026-12-07', 52), later(1000));
			const all = await repo.snapshotsSince(owner, '2026-12-01');
			expect(all.map((s) => [s.takenOn, s.restingHr])).toEqual([
				['2026-12-06', 54],
				['2026-12-07', 52]
			]);
			expect((await repo.latestSnapshot(owner))?.restingHr).toBe(52);
		});
	});

	it('is scoped to its owner', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const other = await makeSecondOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertSnapshot(other, snapshot('2026-12-07', 60), NOW);
			expect(await repo.latestSnapshot(owner)).toBeNull();
		});
	});
});

describe('activities', () => {
	it('upserts by COROS id and lists runs still to import, oldest first', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			const first = await repo.upsertActivity(owner, activity('a1', later(-2 * 86_400_000)), NOW);
			await repo.upsertActivity(owner, activity('a2', later(-86_400_000)), NOW);
			await repo.upsertActivity(owner, activity('s1', later(-86_400_000), 'strength'), NOW);
			await repo.upsertActivity(
				owner,
				{ ...activity('a1', first.startedAt), durationSeconds: 1490 },
				NOW
			);

			expect(await repo.knownLabels(owner, ['a1', 'zz'])).toEqual(new Set(['a1']));
			const runs = await repo.runsToImport(owner, NOW);
			expect(runs.map((r) => [r.labelId, r.durationSeconds])).toEqual([
				['a1', 1490],
				['a2', 1500]
			]);
			const between = await repo.activitiesBetween(owner, later(-3 * 86_400_000), NOW);
			expect(between).toHaveLength(3);
			expect(between.every((row) => row.workoutClientId === null)).toBe(true);
		});
	});
});
