/**
 * The coach's COROS read on real Postgres (plan/coros-fitness-sync.md, S6): get_coros_fitness
 * answers from the stored snapshots, every value a fact with a coros source, nulls left null,
 * stale snapshots flagged, and the output valid against its schema. get_coros_activities lists
 * the stored activities, citing the training-log workout of an imported run, with laps on request.
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { toolContext } from '../../../src/lib/server/agent/tools/context';
import { COROS_TOOLS } from '../../../src/lib/server/agent/tools/coros';
import type { CoachTool } from '../../../src/lib/server/agent/tools/define';
import { executeToolCalls } from '../../../src/lib/server/agent/tools/execute';
import { createCorosRepository, workouts, type Executor } from '../../../src/lib/server/db';
import { corosWorkoutClientId, importCorosRuns } from '../../../src/lib/server/services/coros';
import { toolRuntime, type ResolvedCoachDeps } from '../../../src/lib/server/services/coach/shared';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const TOOL = COROS_TOOLS[0]! as CoachTool<ResolvedCoachDeps>;
const ACTIVITIES = COROS_TOOLS[1]! as CoachTool<ResolvedCoachDeps>;
const TODAY = '2026-12-07';
const NOW = () => new Date('2026-12-07T18:00:00Z');

async function read(
	db: Executor,
	ownerId: string,
	today = TODAY,
	tool = TOOL,
	input: Record<string, unknown> = {}
) {
	const ctx = toolContext({
		session: { ownerId },
		message: { threadId: crypto.randomUUID(), runId: crypto.randomUUID(), text: '', entry: null },
		day: { today, timeZone: 'UTC' },
		runtime: toolRuntime({ db, now: NOW }),
		signal: new AbortController().signal,
		deadlineAt: Date.now() + 60_000,
		matchExercise: () => null
	});
	const { outcomes } = await executeToolCalls(
		[{ id: 'toolu_01Coros', name: tool.name, input }],
		ctx,
		{ tools: [tool] }
	);
	const [outcome] = outcomes;
	expect(outcome!.error).toBeNull();
	expect(z.safeParse(tool.outputSchema, outcome!.output).success).toBe(true);
	return outcome!.output as Record<string, unknown>;
}

const snapshot = (takenOn: string, vo2max: number | null, restingHr: number) => ({
	takenOn,
	takenAt: NOW(),
	vo2max,
	thresholdPaceSecondsPerKm: 292,
	racePredictions: vo2max ? { '5k': 1300, half_marathon: 5970 } : {},
	recoveryPct: null,
	recoveryLevel: null,
	trainingLoad: null,
	restingHr,
	hrvMs: 68,
	sleepScore: 79,
	sleepSeconds: 25_500,
	sleepOn: takenOn,
	raw: {}
});

describe('get_coros_fitness', () => {
	it('says not connected, then not synced yet', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await read(db, owner)).toEqual({ status: 'not_connected' });
			await createCorosRepository(db).connect(
				owner,
				{
					mcpUrl: 'https://mcpus.coros.com/mcp',
					clientId: 'c',
					accessTokenSealed: 'a',
					accessExpiresAt: NOW(),
					refreshTokenSealed: 'r'
				},
				NOW()
			);
			expect(await read(db, owner)).toEqual({ status: 'insufficient_data' });
		});
	});

	it('gives the newest snapshot as COROS facts, with the trend oldest first', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertSnapshot(owner, snapshot('2026-11-20', null, 57), NOW());
			await repo.upsertSnapshot(owner, snapshot('2026-12-07', 51, 55), NOW());
			const out = await read(db, owner);
			const source = {
				type: 'coros',
				id: '2026-12-07',
				label: 'COROS 2026-12-07',
				date: '2026-12-07'
			};
			expect(out).toMatchObject({
				status: 'ok',
				takenOn: '2026-12-07',
				stale: false,
				fitness: {
					vo2max: { value: 51, sources: [source] },
					thresholdPace: '4:52 /km',
					racePredictions: [
						{ race: '5k', seconds: 1300, time: '21:40' },
						{ race: 'half_marathon', seconds: 5970, time: '1:39:30' }
					]
				},
				recovery: { percent: null, level: null },
				lastNight: { sleepMinutes: { value: 425 }, restingHr: { value: 55 } }
			});
			expect(out.trend).toEqual([
				{ on: '2026-11-20', vo2max: null, restingHr: 57, hrvMs: 68 },
				{ on: '2026-12-07', vo2max: 51, restingHr: 55, hrvMs: 68 }
			]);
		});
	});

	it('flags a snapshot over two days old as stale', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await createCorosRepository(db).upsertSnapshot(owner, snapshot('2026-12-01', 51, 55), NOW());
			expect(await read(db, owner)).toMatchObject({ status: 'ok', stale: true });
		});
	});

	it('is an analytics read', () => {
		expect(TOOL.entry).toEqual({ group: 'analytics', effect: 'read', drafts: false });
		expect(TOOL.definition.strict).toBe(false);
	});
});

describe('get_coros_activities', () => {
	const run = (labelId: string, startedAt: string, sport: 'run' | 'strength' = 'run') => ({
		labelId,
		sportType: sport === 'run' ? 100 : 402,
		sport,
		name: sport === 'run' ? '4mi Tempo Run' : null,
		startedAt: new Date(startedAt),
		distanceMetres: sport === 'run' ? 6437 : null,
		durationSeconds: 2040,
		avgPaceSecondsPerKm: sport === 'run' ? 317 : null,
		avgHr: 171,
		maxHr: 182,
		trainingLoad: 120,
		notes: 'Training focus: Tempo',
		laps: [
			{
				index: 1,
				distanceMetres: 1609,
				seconds: 510,
				paceSecondsPerKm: 317,
				avgHr: 168,
				maxHr: 175
			}
		],
		raw: {},
		importedAt: NOW()
	});

	it('lists the period newest first, citing the workout of an imported run', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertActivity(owner, run('r1', '2026-12-05T16:00:00Z'), NOW());
			await repo.upsertActivity(owner, run('s1', '2026-12-06T16:00:00Z', 'strength'), NOW());
			await repo.upsertActivity(owner, run('old', '2026-10-01T16:00:00Z'), NOW());
			await importCorosRuns(owner, { db, now: () => new Date('2026-12-05T17:00:00Z') });

			const out = await read(db, owner, TODAY, ACTIVITIES);
			expect(out).toMatchObject({ days: 14, more: false });
			expect(out.activities).toMatchObject([
				{
					labelId: 's1',
					sport: 'strength',
					inTrainingLog: false,
					distanceKm: null,
					source: { type: 'coros', id: '2026-12-06' }
				},
				{
					labelId: 'r1',
					sport: 'run',
					name: { untrusted_text: '4mi Tempo Run' },
					startedOn: '2026-12-05',
					distanceKm: 6.44,
					distanceMiles: 4,
					duration: '34:00',
					pacePerKm: '5:17',
					pacePerMile: '8:30',
					avgHr: 171,
					trainingLoad: 120,
					inTrainingLog: true,
					source: { type: 'workout', id: corosWorkoutClientId('r1'), date: '2026-12-05' }
				}
			]);
			expect((out.activities as { laps?: unknown }[]).every((a) => a.laps === undefined)).toBe(
				true
			);
		});
	});

	it('does not cite a deleted training-log workout or reimport it', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.upsertActivity(owner, run('deleted', '2026-12-05T16:00:00Z'), NOW());
			await importCorosRuns(owner, { db, now: NOW });
			const [linked] = await repo.activitiesBetween(owner, new Date(0), NOW());
			expect(linked!.workoutClientId).toBe(corosWorkoutClientId('deleted'));
			await db
				.update(workouts)
				.set({ deletedAt: NOW() })
				.where(eq(workouts.id, linked!.activity.workoutId!));
			expect(await importCorosRuns(owner, { db, now: NOW })).toEqual({ imported: 0, skipped: 0 });
			expect(await read(db, owner, TODAY, ACTIVITIES)).toMatchObject({
				activities: [
					{
						labelId: 'deleted',
						inTrainingLog: false,
						source: { type: 'coros', id: '2026-12-05' }
					}
				]
			});
			expect((await repo.activitiesBetween(owner, new Date(0), NOW()))[0]!.activity.workoutId).toBe(
				linked!.activity.workoutId
			);
		});
	});

	it('gives one activity with its laps, and an empty list for none', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await read(db, owner, TODAY, ACTIVITIES)).toEqual({
				days: 14,
				more: false,
				activities: []
			});
			await createCorosRepository(db).upsertActivity(
				owner,
				run('old', '2026-10-01T16:00:00Z'),
				NOW()
			);
			const out = await read(db, owner, TODAY, ACTIVITIES, { labelId: 'old' });
			expect(out.activities).toMatchObject([
				{
					labelId: 'old',
					laps: [{ index: 1, distanceMetres: 1609, seconds: 510, pace: '5:17 /km', avgHr: 168 }]
				}
			]);
		});
	});

	it('refuses days outside 1 to 90', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const ctx = toolContext({
				session: { ownerId: owner },
				message: {
					threadId: crypto.randomUUID(),
					runId: crypto.randomUUID(),
					text: '',
					entry: null
				},
				day: { today: TODAY, timeZone: 'UTC' },
				runtime: toolRuntime({ db, now: NOW }),
				signal: new AbortController().signal,
				deadlineAt: Date.now() + 60_000,
				matchExercise: () => null
			});
			const { outcomes } = await executeToolCalls(
				[{ id: 'toolu_01Bad', name: 'get_coros_activities', input: { days: 400 } }],
				ctx,
				{ tools: [ACTIVITIES] }
			);
			expect(outcomes[0]!.error).not.toBeNull();
		});
	});
});
