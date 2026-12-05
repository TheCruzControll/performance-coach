/**
 * A session logged after it was done, from Done to Progress on real Postgres: a Muay Thai class
 * logged as 90 minutes at RPE 7 and finished a minute after Start stores 90 minutes when Done is
 * tapped unedited, and the week's training load counts 90 × 7 for it, not the stopwatch's minute.
 *
 * The device's side is the finish sheet's (src/routes/workout/finish.ts): the fields as it opens
 * them over the projected view, its stopwatch running from Start, and Done's workout.finish. The
 * batch goes through applySyncBatch as the endpoint calls it, with a test transaction as its db;
 * the week is Progress's (getWeekSoFar).
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { sessionLoad } from '../../../src/lib/domain/load';
import { createMutation, type SyncResult } from '../../../src/lib/domain/workout/index';
import { project } from '../../../src/lib/domain/workout/project';
import { initialDevice } from '../../../src/lib/domain/workout/reducers/device';
import { otherTable } from '../../../src/lib/domain/workout/reducers/other';
import { startStopwatch } from '../../../src/lib/domain/workout/timers';
import { workouts, type Executor } from '../../../src/lib/server/db';
import { getWeekSoFar } from '../../../src/lib/server/services/analytics/week';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import { applySyncBatch } from '../../../src/lib/server/services/workouts/sync';
import { finishMutation, valuesOf } from '../../../src/routes/workout/finish';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

/** Tuesday 10 November 2026, 19:00 in London: Start. */
const TODAY = '2026-11-10';
const START = Date.UTC(2026, 10, 10, 19, 0);
/** Done, a minute after Start. */
const DONE = START + 60_000;

const sync = (db: Executor, owner: string, mutations: readonly unknown[]) =>
	applySyncBatch(owner, JSON.parse(JSON.stringify(mutations)) as Record<string, unknown>[], {
		db
	});

const statuses = (results: readonly SyncResult[]) => results.map((r) => r.status);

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

describe('a class logged after it was done', () => {
	it('stores its 90 minutes when Done is tapped a minute after Start, and the week’s training load counts them', async () => {
		await withRollback(async (db) => {
			const ownerId = await owner(db);
			const workoutId = crypto.randomUUID();
			const start = createMutation('workout.start', {
				workoutId,
				at: new Date(START).toISOString(),
				payload: {
					kind: 'other',
					title: 'Muay Thai class',
					sessionType: 'muay_thai',
					discipline: 'muay_thai',
					plannedSessionId: null,
					plannedLineage: null,
					programId: null
				}
			});
			const logged = createMutation('other.log', {
				workoutId,
				at: new Date(START + 30_000).toISOString(),
				payload: { kind: 'class', durationMinutes: 90, rpe: 7, metrics: [], notes: null }
			});

			// The finish sheet opens on the device a minute after Start, its stopwatch running.
			const view = project(otherTable, {
				workoutId,
				kit: null,
				canonical: null,
				pending: [start, logged],
				device: { ...initialDevice(), stopwatch: startStopwatch(START) }
			})!;
			const done = finishMutation(workoutId, valuesOf(undefined, view, DONE), DONE);

			const { results } = await sync(db, ownerId, [start, logged, done]);
			expect(statuses(results)).toEqual(['applied', 'applied', 'applied']);

			const [row] = await db
				.select({
					status: workouts.status,
					durationSeconds: workouts.durationSeconds,
					sessionRpe: workouts.sessionRpe
				})
				.from(workouts)
				.where(eq(workouts.clientId, workoutId));
			expect(row).toEqual({ status: 'completed', durationSeconds: 5400, sessionRpe: 7 });

			const week = await getWeekSoFar(ownerId, { today: TODAY }, { db });
			expect(week.sessions.value).toBe(1);
			expect(week.load.value).toBe(sessionLoad(90, 7));
		});
	});
});
