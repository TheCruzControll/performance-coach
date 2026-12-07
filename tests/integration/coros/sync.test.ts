/**
 * The COROS sync on real Postgres with the mock gateway (plan/coros-fitness-sync.md, S4): a
 * snapshot a day, refresh and rotation stored before anything else, reauth, partial answers, and
 * the lease.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BackupKey } from '../../../src/lib/server/backup/key';
import { openToken, sealToken, type CorosRuntime } from '../../../src/lib/server/coros';
import {
	CorosAuthError,
	CorosError,
	type CorosGateway
} from '../../../src/lib/server/coros/gateway';
import { createMockGateway } from '../../../src/lib/server/coros/mock';
import { createCorosRepository, type Executor } from '../../../src/lib/server/db';
import { syncConnectedOwners, syncCoros } from '../../../src/lib/server/services/coros';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const key = new BackupKey(createHash('sha256').update('coros-sync-test').digest());
const NOW = new Date('2026-12-07T17:00:00Z');
const DAY = 86_400_000;

function runtime(overrides: Partial<CorosGateway> = {}): CorosRuntime {
	return {
		mode: 'mock',
		mcpUrl: 'https://mcpus.coros.com/mcp',
		key,
		gateway: { ...createMockGateway(), ...overrides }
	};
}

/** A connected owner whose access token expires in `days`. */
async function connected(db: Executor, days = 20) {
	const owner = await makeOwner(db);
	await createCorosRepository(db).connect(
		owner,
		{
			mcpUrl: 'https://mcpus.coros.com/mcp',
			clientId: 'mock-client',
			accessTokenSealed: sealToken(key, 'access', 'old-access'),
			accessExpiresAt: new Date(NOW.getTime() + days * DAY),
			refreshTokenSealed: sealToken(key, 'refresh', 'old-refresh')
		},
		new Date(NOW.getTime() - DAY)
	);
	return owner;
}

describe('syncing COROS', () => {
	it('stores the day’s snapshot, and a second sync replaces it', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			const deps = { db, runtime: runtime(), now: () => NOW };
			const first = await syncCoros(owner, 'button', deps);
			expect(first).toMatchObject({ outcome: 'synced', status: 'ok', warnings: [] });
			await syncCoros(owner, 'cron', deps);

			const repo = createCorosRepository(db);
			const snapshots = await repo.snapshotsSince(owner, '2026-01-01');
			expect(snapshots).toHaveLength(1);
			expect(snapshots[0]).toMatchObject({
				vo2max: 51,
				thresholdPaceSecondsPerKm: 292,
				restingHr: 55,
				hrvMs: 68,
				sleepScore: 79,
				recoveryPct: 64,
				racePredictions: { '5k': 1300 }
			});
			expect(Object.keys(snapshots[0]!.raw)).toHaveLength(7);
			expect(await repo.connection(owner)).toMatchObject({
				lastSyncStatus: 'ok',
				lastSyncError: null,
				syncStartedAt: null
			});
		});
	});

	it('refreshes a token close to expiry and stores the rotated pair first', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db, 0.5);
			const repo = createCorosRepository(db);
			const gateway = createMockGateway();
			// What was stored when the first tool was called: read once, since the tools are asked
			// together and the test's transaction is one connection.
			let stored: Promise<string> | undefined;
			const rt = runtime({
				callTool: async (token, name, args) => {
					stored ??= repo
						.connection(owner)
						.then((row) => openToken(key, 'refresh', row!.refreshTokenSealed));
					await stored;
					return gateway.callTool(token, name, args);
				}
			});
			await syncCoros(owner, 'cron', { db, runtime: rt, now: () => NOW });
			expect(await stored).toBe('mock-refresh-2');
			const row = await repo.connection(owner);
			expect(row!.accessExpiresAt.getTime()).toBeGreaterThan(NOW.getTime() + 20 * DAY);
		});
	});

	it('marks reauth_needed when COROS refuses the refresh, and stores nothing else', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db, 0);
			const rt = runtime({
				refresh: async () => {
					throw new CorosAuthError('invalid_grant');
				}
			});
			const result = await syncCoros(owner, 'cron', { db, runtime: rt, now: () => NOW });
			expect(result).toMatchObject({ outcome: 'synced', status: 'reauth_needed' });
			const repo = createCorosRepository(db);
			expect(await repo.connection(owner)).toMatchObject({
				lastSyncStatus: 'reauth_needed',
				lastSyncError: 'invalid_grant',
				syncStartedAt: null
			});
			expect(await repo.latestSnapshot(owner)).toBeNull();
		});
	});

	it('stores what answered when one tool fails, as partial', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			const gateway = createMockGateway();
			const rt = runtime({
				callTool: async (token, name, args) => {
					if (name === 'querySleepHrv') throw new CorosError('tool_failed', name);
					return gateway.callTool(token, name, args);
				}
			});
			await syncCoros(owner, 'cron', { db, runtime: rt, now: () => NOW });
			const repo = createCorosRepository(db);
			expect(await repo.latestSnapshot(owner)).toMatchObject({ hrvMs: null, vo2max: 51 });
			expect(await repo.connection(owner)).toMatchObject({
				lastSyncStatus: 'partial',
				lastSyncError: 'tool_failed:querySleepHrv'
			});
		});
	});

	it('lets one sync run at a time', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			await createCorosRepository(db).claimSync(owner, NOW);
			const result = await syncCoros(owner, 'button', { db, runtime: runtime(), now: () => NOW });
			expect(result).toEqual({ outcome: 'already_running' });
		});
	});

	it('does nothing when off or not connected; the cron syncs each connected owner', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await syncCoros(owner, 'cron', { db, runtime: null })).toEqual({ outcome: 'off' });
			const deps = { db, runtime: runtime(), now: () => NOW };
			expect(await syncCoros(owner, 'cron', deps)).toEqual({ outcome: 'not_connected' });
			expect(await syncConnectedOwners(deps)).toEqual([]);
		});
		await withRollback(async (db) => {
			const owner = await connected(db);
			const results = await syncConnectedOwners({ db, runtime: runtime(), now: () => NOW });
			expect(results).toEqual([expect.objectContaining({ ownerId: owner, outcome: 'synced' })]);
		});
	});
});
