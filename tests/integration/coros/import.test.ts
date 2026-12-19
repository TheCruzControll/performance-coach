/**
 * COROS runs into the training log on real Postgres (plan/coros-fitness-sync.md, S5): a run
 * completes that day's planned run, or is logged off plan; importing again adds nothing; the
 * owner's edit and delete stand; only runs are imported; and a sync does all of it end to end.
 */
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { BackupKey } from '../../../src/lib/server/backup/key';
import { sealToken, type CorosRuntime } from '../../../src/lib/server/coros';
import { createMockGateway } from '../../../src/lib/server/coros/mock';
import {
	corosActivities,
	createCorosRepository,
	runRecords,
	workouts,
	type Executor
} from '../../../src/lib/server/db';
import { createProgramsRepository } from '../../../src/lib/server/db/repositories/programs';
import {
	corosWorkoutClientId,
	importCorosRuns,
	syncCoros
} from '../../../src/lib/server/services/coros';
import {
	createProgramFromPlan,
	getProgramVersion
} from '../../../src/lib/server/services/programs/index';
import { editRun } from '../../../src/lib/server/services/training/log';
import { programFixture } from '../../../src/lib/server/test-support/program-fixtures';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const MONDAY = '2026-11-09';
const NOW = new Date('2026-12-07T17:00:00Z');
const now = () => NOW;

/** A program whose first week has a planned run; returns that run. */
async function plannedRun(db: Executor, owner: string) {
	const plan = programFixture('hybrid', { monday: MONDAY, today: MONDAY });
	const { programId } = await createProgramFromPlan(owner, plan, { source: 'rules' }, { db });
	const version = await getProgramVersion(owner, programId, 1, { db });
	const run = version.blocks[0]!.weeks[0]!.sessions.find((s) => s.kind === 'run')!;
	expect(run).toBeDefined();
	return run;
}

const activity = (
	labelId: string,
	startedAt: Date,
	extra: Partial<Parameters<ReturnType<typeof createCorosRepository>['upsertActivity']>[1]> = {}
) => ({
	labelId,
	sportType: 100,
	sport: 'run' as const,
	name: '2.5mi Easy Run',
	startedAt,
	distanceMetres: 4100,
	durationSeconds: 1510,
	avgHr: 160,
	raw: {},
	importedAt: NOW,
	...extra
});

const workoutsOf = (db: Executor, owner: string) =>
	db.select().from(workouts).where(eq(workouts.ownerId, owner));

describe('importing COROS runs', () => {
	it('completes that day’s planned run, with the run’s totals', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const planned = await plannedRun(db, owner);
			const repo = createCorosRepository(db);
			const stored = await repo.upsertActivity(
				owner,
				activity('a1', new Date(`${planned.date}T15:00:00Z`)),
				NOW
			);
			expect(await importCorosRuns(owner, { db, now })).toEqual({ imported: 1, skipped: 0 });

			const [workout] = await workoutsOf(db, owner);
			expect(workout).toMatchObject({
				clientId: corosWorkoutClientId('a1'),
				kind: 'run',
				status: 'completed',
				plannedSessionId: planned.id,
				sessionType: planned.type,
				title: planned.title,
				durationSeconds: 1510
			});
			const [run] = await db.select().from(runRecords).where(eq(runRecords.workoutId, workout!.id));
			expect(run).toMatchObject({ distanceMetres: 4100, durationSeconds: 1510, avgHr: 160 });
			const [linked] = await db
				.select()
				.from(corosActivities)
				.where(eq(corosActivities.id, stored.id));
			expect(linked!.workoutId).toBe(workout!.id);
			const done = await createProgramsRepository(db).completedLineages(owner, [
				workout!.plannedLineageId!
			]);
			expect(done.size).toBe(1);
		});
	});

	it('logs a run off plan when no planned run is open, typed by its name', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await createCorosRepository(db).upsertActivity(
				owner,
				activity('a2', new Date('2026-12-06T15:00:00Z'), { name: '4mi Tempo Run' }),
				NOW
			);
			await importCorosRuns(owner, { db, now });
			const [workout] = await workoutsOf(db, owner);
			expect(workout).toMatchObject({
				plannedSessionId: null,
				sessionType: 'tempo_run',
				title: '4mi Tempo Run',
				status: 'completed'
			});
		});
	});

	it('gives a second run on the same day no plan to complete', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const planned = await plannedRun(db, owner);
			const repo = createCorosRepository(db);
			await repo.upsertActivity(owner, activity('m1', new Date(`${planned.date}T07:00:00Z`)), NOW);
			await repo.upsertActivity(owner, activity('m2', new Date(`${planned.date}T18:00:00Z`)), NOW);
			expect(await importCorosRuns(owner, { db, now })).toEqual({ imported: 2, skipped: 0 });
			const rows = await workoutsOf(db, owner);
			expect(rows.map((w) => w.plannedSessionId).sort()).toEqual([planned.id, null].sort());
		});
	});

	it('adds nothing the second time, keeps an edit, and leaves a deleted workout deleted', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await createCorosRepository(db).upsertActivity(
				owner,
				activity('a3', new Date('2026-12-06T15:00:00Z')),
				NOW
			);
			await importCorosRuns(owner, { db, now });
			const clientId = corosWorkoutClientId('a3');
			await editRun(
				owner,
				clientId,
				{
					distance: { value: 5, unit: 'km' },
					durationSeconds: 1510,
					avgHr: 160,
					rpe: null,
					notes: 'Mine'
				},
				{ db }
			);
			expect(await importCorosRuns(owner, { db, now })).toEqual({ imported: 0, skipped: 0 });
			const [workout] = await workoutsOf(db, owner);
			const [run] = await db.select().from(runRecords).where(eq(runRecords.workoutId, workout!.id));
			expect(run).toMatchObject({ distanceMetres: 5000, notes: 'Mine' });

			await db.update(workouts).set({ deletedAt: NOW }).where(eq(workouts.id, workout!.id));
			expect(await importCorosRuns(owner, { db, now })).toEqual({ imported: 0, skipped: 0 });
			const after = await workoutsOf(db, owner);
			expect(after).toHaveLength(1);
			expect(after[0]!.deletedAt).not.toBeNull();
		});
	});

	it('imports only runs with a distance and a time', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			const at = new Date('2026-12-06T15:00:00Z');
			await repo.upsertActivity(
				owner,
				activity('s1', at, { sportType: 402, sport: 'strength' }),
				NOW
			);
			await repo.upsertActivity(owner, activity('r0', at, { distanceMetres: null }), NOW);
			expect(await importCorosRuns(owner, { db, now })).toEqual({ imported: 0, skipped: 1 });
			expect(await workoutsOf(db, owner)).toHaveLength(0);
		});
	});

	it('gives each activity one stable workout id', () => {
		expect(corosWorkoutClientId('a1')).toBe(corosWorkoutClientId('a1'));
		expect(corosWorkoutClientId('a1')).not.toBe(corosWorkoutClientId('a2'));
		expect(corosWorkoutClientId('a1')).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
		);
	});
});

describe('a sync, end to end on the mock', () => {
	const key = new BackupKey(createHash('sha256').update('coros-import-test').digest());
	const runtime: CorosRuntime = {
		mode: 'mock',
		mcpUrl: 'https://mcpus.coros.com/mcp',
		key,
		gateway: createMockGateway()
	};

	it('stores the activities without coordinates, imports the runs, and repeats as a no-op', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const repo = createCorosRepository(db);
			await repo.connect(
				owner,
				{
					mcpUrl: runtime.mcpUrl,
					clientId: 'mock-client',
					accessTokenSealed: sealToken(key, 'access', 'a'),
					accessExpiresAt: new Date(NOW.getTime() + 20 * 86_400_000),
					refreshTokenSealed: sealToken(key, 'refresh', 'r')
				},
				NOW
			);
			const deps = { db, runtime, now };
			expect(await syncCoros(owner, 'button', deps)).toMatchObject({
				status: 'ok',
				activities: 2,
				imported: 2
			});
			const stored = await repo.activitiesBetween(owner, new Date(0), NOW);
			expect(stored.map((row) => row.activity.name)).toEqual(['2.5mi Easy Run', '4mi Tempo Run']);
			expect(stored.every((row) => row.workoutClientId !== null)).toBe(true);
			expect(stored[0]!.activity).toMatchObject({
				trainingLoad: 80,
				maxHr: 172,
				notes: 'Training focus: Tempo. Perceived effort: Moderate'
			});
			expect(JSON.stringify(stored)).not.toMatch(/coordinates/i);
			const importedRun = (await workoutsOf(db, owner)).find(
				(workout) => workout.clientId === corosWorkoutClientId('400000000000000001')
			);
			// The watch recorded 25:10 moving but 26:09 elapsed.
			expect(importedRun).toMatchObject({
				startedAt: new Date(1796650000 * 1000),
				finishedAt: new Date(1796651569 * 1000),
				durationSeconds: 1510
			});
			expect((await repo.connection(owner))!.activitiesSyncedTo).toBe('2026-12-07');

			expect(await syncCoros(owner, 'cron', deps)).toMatchObject({ activities: 0, imported: 0 });
			expect(await workoutsOf(db, owner)).toHaveLength(2);
		});
	});
});
