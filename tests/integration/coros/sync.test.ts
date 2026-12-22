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
import { DETAIL_CAP } from '../../../src/lib/server/services/coros/sync';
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
	it('requests current EvoLab sections, daily resting HR and the activity summary', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			const gateway = createMockGateway();
			const calls: [string, Record<string, unknown>][] = [];
			const rt = runtime({
				callTool: async (token, name, args) => {
					calls.push([name, args]);
					return gateway.callTool(token, name, args);
				}
			});
			const result = await syncCoros(owner, 'button', { db, runtime: rt, now: () => NOW });
			expect(result).toMatchObject({ status: 'ok', imported: 2 });
			expect(calls).toEqual(
				expect.arrayContaining([
					['queryEvoLab', { section: 'overview' }],
					['queryEvoLab', { section: 'trainingLoad', days: 7 }],
					['queryEvoLab', { section: 'recovery' }],
					['queryDailyHealthData', { metrics: 'heartRate', days: 7 }],
					['queryDailyHealthData', { days: 7 }],
					['queryActivitySummary', { labelId: '400000000000000001', sportType: 100 }]
				])
			);
		});
	});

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

/** COROS returns at most the requested limit, newest first. Unlike the normal fixture, this
 * gateway can expose arbitrarily dense backfill windows and records outside a full page. */
function activityList(
	records: { labelId: string; day: string }[],
	args: Record<string, unknown>
): string {
	const iso = (value: unknown) => String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
	const from = iso(args.startDate);
	const to = iso(args.endDate);
	const matching = records
		.filter((r) => r.day >= from && r.day <= to)
		.sort((a, b) => b.day.localeCompare(a.day))
		.slice(0, Number(args.limit));
	if (!matching.length) return `No sport records found from ${from} to ${to}.`;
	return [
		`Sport Records — ${from} to ${to} (${matching.length} records)`,
		...matching.map((r, i) => {
			const start = Date.parse(`${r.day}T12:00:00Z`) / 1000 + i;
			return [
				`${i + 1}. Strength — ${r.day}`,
				`Time Window: startTimestamp=${start} | endTimestamp=${start + 1510}`,
				'Duration: 25:10',
				`LabelId: ${r.labelId} | SportType: 402`
			].join('\n');
		})
	].join('\n\n');
}

describe('activity sync integrity', () => {
	it.each(['queryActivitySummary', 'queryActivityLapData'])(
		'retries a failed %s without marking it known or duplicating an imported run',
		async (failedTool) => {
			await withRollback(async (db) => {
				const owner = await connected(db);
				const repo = createCorosRepository(db);
				const gateway = createMockGateway();
				let failed = true;
				const rt = runtime({
					callTool: async (token, name, args) => {
						if (name === failedTool && args.labelId === '400000000000000001' && failed) {
							throw new CorosError('network');
						}
						return gateway.callTool(token, name, args);
					}
				});
				const deps = { db, runtime: rt, now: () => NOW };
				expect(await syncCoros(owner, 'button', deps)).toMatchObject({
					status: 'partial',
					activities: 1,
					imported: 1
				});
				expect(await repo.connection(owner)).toMatchObject({
					lastSyncError: `tool_failed:${failedTool}`
				});
				expect(await repo.knownLabels(owner, ['400000000000000001'])).toEqual(new Set());
				failed = false;
				expect(await syncCoros(owner, 'cron', deps)).toMatchObject({
					status: 'ok',
					activities: 1,
					imported: 1
				});
				expect(await syncCoros(owner, 'cron', deps)).toMatchObject({
					status: 'ok',
					activities: 0,
					imported: 0
				});
				const activities = await repo.activitiesBetween(owner, new Date(0), NOW);
				expect(activities).toHaveLength(2);
				expect(activities.every((row) => row.workoutClientId !== null)).toBe(true);
				expect(activities[0]!.activity).toMatchObject({ trainingLoad: 80, maxHr: 172 });
			});
		}
	);

	it.each(['unexpected response', 'Sport Records — 2026-11-29 to 2026-12-07 (1 record)'])(
		'does not advance the watermark for a malformed or incomplete list (%s)',
		async (answer) => {
			await withRollback(async (db) => {
				const owner = await connected(db);
				const repo = createCorosRepository(db);
				await repo.finishSync(
					owner,
					{ status: 'ok', error: null, activitiesSyncedTo: '2026-12-01' },
					NOW
				);
				const gateway = createMockGateway();
				const rt = runtime({
					callTool: async (token, name, args) =>
						name === 'querySportRecords' ? answer : gateway.callTool(token, name, args)
				});
				expect(await syncCoros(owner, 'cron', { db, runtime: rt, now: () => NOW })).toMatchObject({
					status: 'partial',
					activities: 0,
					imported: 0
				});
				expect(await repo.connection(owner)).toMatchObject({
					lastSyncError: 'activity_list_incomplete',
					activitiesSyncedTo: '2026-12-01'
				});
			});
		}
	);

	it('subdivides a full window and resumes after the detail cap without losing older or later records', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			const repo = createCorosRepository(db);
			const records = Array.from({ length: 60 }, (_, i) => ({
				labelId: `dense-${i}`,
				day: `2026-09-${10 + Math.floor(i / 10)}`
			})).concat({ labelId: 'latest', day: '2026-12-06' });
			const gateway = createMockGateway();
			const rt = runtime({
				callTool: async (token, name, args) =>
					name === 'querySportRecords'
						? activityList(records, args)
						: gateway.callTool(token, name, args)
			});
			const deps = { db, runtime: rt, now: () => NOW };
			expect(await syncCoros(owner, 'cron', deps)).toMatchObject({
				status: 'partial',
				activities: DETAIL_CAP,
				imported: 0
			});
			expect(await repo.connection(owner)).toMatchObject({
				lastSyncError: 'activity_backfill_pending'
			});
			expect(await syncCoros(owner, 'cron', deps)).toMatchObject({
				status: 'ok',
				activities: records.length - DETAIL_CAP,
				imported: 0
			});
			const activities = await repo.activitiesBetween(owner, new Date(0), NOW);
			expect(new Set(activities.map((row) => row.activity.labelId))).toEqual(
				new Set(records.map((r) => r.labelId))
			);
			expect(await repo.connection(owner)).toMatchObject({ activitiesSyncedTo: '2026-12-07' });
			expect(await syncCoros(owner, 'cron', deps)).toMatchObject({ status: 'ok', activities: 0 });
		});
	});

	it('reports an irreducibly saturated day as partial instead of silently advancing', async () => {
		await withRollback(async (db) => {
			const owner = await connected(db);
			const repo = createCorosRepository(db);
			const day = '2026-12-06';
			const records = Array.from({ length: 51 }, (_, i) => ({ labelId: `same-day-${i}`, day }));
			const gateway = createMockGateway();
			const rt = runtime({
				callTool: async (token, name, args) =>
					name === 'querySportRecords'
						? activityList(records, args)
						: gateway.callTool(token, name, args)
			});
			expect(await syncCoros(owner, 'cron', { db, runtime: rt, now: () => NOW })).toMatchObject({
				status: 'partial',
				activities: 0
			});
			const row = await repo.connection(owner);
			expect(row!.lastSyncError).toBe('activity_day_saturated');
			expect(row!.activitiesSyncedTo! < day).toBe(true);
		});
	});
});
