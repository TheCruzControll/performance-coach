/**
 * One duration and one load for a stored workout, on real Postgres: History's list
 * (listWorkouts), its detail (getWorkoutDetail) and Progress's week (getWeekSoFar) read the same
 * row the same way. A workout stored without a duration (one finished on a device that had no
 * stopwatch for it) lasts the time logged in it, a class's minutes or a run's time, in all three;
 * one stored without a session RPE is rated by its run's or class's own, in all three too.
 * Rows are written straight into their tables through M3's history fixtures.
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { sessionLoad } from '../../../src/lib/domain/load';
import { runRecords, workouts, type Executor } from '../../../src/lib/server/db';
import { getWeekSoFar } from '../../../src/lib/server/services/analytics/week';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import {
	getWorkoutDetail,
	listWorkouts,
	type WorkoutListItem
} from '../../../src/lib/server/services/workouts/history';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';
import { logOther, logRun, utc } from '../training/fixtures/history';

/** Tuesday 10 November 2026, in London. */
const TODAY = '2026-11-10';

/** An owner in London, who logs in kg and km. */
async function owner(db: Executor) {
	const id = await makeOwner(db);
	await saveBasics(
		id,
		{ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km', timeZone: 'Europe/London' },
		{ db }
	);
	return id;
}

async function clientIdOf(db: Executor, workoutId: string): Promise<string> {
	const [row] = await db
		.select({ clientId: workouts.clientId })
		.from(workouts)
		.where(eq(workouts.id, workoutId));
	return row!.clientId;
}

/** The workout's duration and load as History's list gives it, and as its detail does. */
async function listedAndDetailed(db: Executor, me: string, workoutId: string) {
	const id = await clientIdOf(db, workoutId);
	const { workouts: items } = await listWorkouts(me, {}, { db });
	const item = items.find((w) => w.id === id) as WorkoutListItem;
	const detail = (await getWorkoutDetail(me, id, { db }))!;
	return {
		list: { durationSeconds: item.durationSeconds, sessionLoad: item.sessionLoad },
		detail: {
			durationSeconds: detail.summary.durationSeconds,
			sessionLoad: detail.summary.sessionLoad
		}
	};
}

describe('a workout stored without a duration', () => {
	it('a class logged as 90 minutes at RPE 7 has the same duration and load in the list, the detail and Progress’s week', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const classId = await logOther(db, me, {
				startedAt: utc(TODAY, '19:00'),
				title: 'Muay Thai class',
				durationSeconds: null,
				sessionRpe: 7,
				minutes: 90
			});

			const { list, detail } = await listedAndDetailed(db, me, classId);
			const ninety = { durationSeconds: 5400, sessionLoad: sessionLoad(90, 7) };
			expect(list).toEqual(ninety);
			expect(detail).toEqual(ninety);
			const week = await getWeekSoFar(me, { today: TODAY }, { db });
			expect(week.load.value).toBe(ninety.sessionLoad);
		});
	});

	it('a run lasts its own time in the list, the detail and Progress’s week', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const runId = await logRun(db, me, {
				startedAt: utc(TODAY, '07:00'),
				metres: 8000,
				durationSeconds: null,
				sessionRpe: 6
			});
			await db
				.update(runRecords)
				.set({ durationSeconds: 2700 })
				.where(eq(runRecords.workoutId, runId));

			const { list, detail } = await listedAndDetailed(db, me, runId);
			const ran = { durationSeconds: 2700, sessionLoad: sessionLoad(45, 6) };
			expect(list).toEqual(ran);
			expect(detail).toEqual(ran);
			const week = await getWeekSoFar(me, { today: TODAY }, { db });
			expect(week.load.value).toBe(ran.sessionLoad);
		});
	});
});

describe('a workout stored without a session RPE', () => {
	it('a class rated only in its own record has the load Progress counts from that RPE in the list and the detail', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			// The fixture's class record carries RPE 7.
			const classId = await logOther(db, me, {
				startedAt: utc(TODAY, '19:00'),
				durationSeconds: 3600,
				sessionRpe: null
			});
			const [item] = (await listWorkouts(me, {}, { db })).workouts;
			const week = await getWeekSoFar(me, { today: TODAY }, { db });
			expect(week.load.value).toBe(sessionLoad(60, 7));
			expect(item).toMatchObject({ sessionRpe: null, sessionLoad: week.load.value });
			const { list, detail } = await listedAndDetailed(db, me, classId);
			const rated = { durationSeconds: 3600, sessionLoad: week.load.value };
			expect(list).toEqual(rated);
			expect(detail).toEqual(rated);
		});
	});
});
