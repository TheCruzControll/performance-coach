/**
 * Fixing a set logged wrong in a finished workout (History's Fix, spec v2/16 9.4;
 * src/lib/server/services/workouts/fix.ts and its form action, forms/fix.ts) on real Postgres.
 * - A performed set of a completed workout takes its new values: stored e1RM, one audit row with
 *   actor 'owner', and the Strength rollup of its week marked stale (the triggers, not the fix).
 * - Everything else is refused as not found, with nothing written: a set of another workout, a
 *   skipped set, a deleted set, a workout still in progress, an abandoned one, another owner's
 *   set and workout. A value the rules refuse is a field error, and nothing is written.
 * - The action: owner only (no session is a 401 before anything is read), JSON payload `{ setId,
 *   values }`, 400 with its field errors, 404 for what is not there, the id of the route a uuid.
 */
import { isHttpError } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { setE1rm } from '../../../src/lib/domain/training/metrics';
import { setRecords, trainingAudit, workouts, type Executor } from '../../../src/lib/server/db';
import type { SetRow } from '../../../src/lib/server/db/repositories/training-log';
import { fixSetAction } from '../../../src/lib/server/forms/fix';
import { resolveKeys } from '../../../src/lib/server/services/exercises/index';
import { finishWorkout, logSet, startWorkout } from '../../../src/lib/server/services/training/log';
import {
	TrainingInputError,
	TrainingNotFoundError
} from '../../../src/lib/server/services/training/shared';
import { fixCompletedSet } from '../../../src/lib/server/services/workouts/fix';
import { withRollback } from '../helpers';
import { makeOwner, makeSecondOwner } from '../profile/fixtures';

/** Tuesday 10 November 2026: the week of Monday the 9th. */
const at = (time: string) => `2026-11-10T${time}:00.000Z`;
const MONDAY = '2026-11-09';
const deviceId = () => crypto.randomUUID();

const NOTHING_DONE = {
	weight: null,
	assistance: null,
	reps: null,
	missedReps: 0,
	seconds: null,
	metres: null,
	rpe: null,
	isWarmup: false,
	isExtra: false
};

const workingSet = (workout: string, exerciseId: string, setIndex: number, over = {}) => ({
	clientMutationId: deviceId(),
	workoutClientId: workout,
	exerciseId,
	plannedExerciseLineageId: null,
	exercisePosition: 1,
	setIndex,
	weight: 100,
	unit: 'kg',
	reps: 5,
	missedReps: 0,
	seconds: null,
	metres: null,
	rpe: 8,
	isWarmup: false,
	isExtra: false,
	isSkipped: false,
	performedAt: at('07:10'),
	...over
});

/** A set's values as the editor sends them: the ten of a logged set. */
const valuesOf = (set: SetRow, over: Record<string, unknown> = {}) => ({
	reps: set.reps,
	seconds: set.seconds,
	metres: set.metres,
	weight: set.weight,
	assistance: set.assistance,
	unit: set.unit,
	rpe: set.rpe,
	missedReps: set.missedReps,
	isWarmup: set.isWarmup,
	isExtra: set.isExtra,
	...over
});

/** An owner with a completed back squat workout: two working sets and a skipped one. */
async function setup(
	db: Executor,
	status: 'completed' | 'abandoned' | 'in_progress' = 'completed'
) {
	const owner = await makeOwner(db);
	const keys = await resolveKeys(['back_squat'], { db });
	const squat = keys.get('back_squat')!.id;
	const workout = deviceId();
	await startWorkout(
		owner,
		{
			clientId: workout,
			kind: 'strength',
			discipline: 'strength',
			sessionType: 'strength',
			title: 'Lower body',
			plannedSessionId: null,
			startedAt: at('07:00')
		},
		{ db }
	);
	const first = (await logSet(owner, workingSet(workout, squat, 1), { db })).set;
	const second = (await logSet(owner, workingSet(workout, squat, 2), { db })).set;
	const skipped = (
		await logSet(
			owner,
			workingSet(workout, squat, 3, { ...NOTHING_DONE, isSkipped: true, unit: 'kg' }),
			{ db }
		)
	).set;
	if (status !== 'in_progress') {
		await finishWorkout(owner, workout, { status, finishedAt: at('08:00') }, { db });
	}
	return { owner, squat, workout, first, second, skipped };
}

const auditOf = (db: Executor, rowId: number | string) =>
	db
		.select()
		.from(trainingAudit)
		.where(and(eq(trainingAudit.tableName, 'set_records'), eq(trainingAudit.rowId, String(rowId))))
		.orderBy(trainingAudit.id);

const storedSet = async (db: Executor, id: number) =>
	(await db.select().from(setRecords).where(eq(setRecords.id, id)))[0]!;

/** The error a call was refused with (fails the test if it was not refused). */
async function refusal(promise: Promise<unknown>): Promise<unknown> {
	const error = await promise.then(
		() => null,
		(err: unknown) => err
	);
	if (!error) throw new Error('expected the call to be refused');
	return error;
}

/** Nothing changed: the set is as it was, and no audit row was written for it. */
async function untouched(db: Executor, set: SetRow) {
	expect(await storedSet(db, set.id)).toEqual(set);
	expect(await auditOf(db, set.id)).toEqual([]);
}

describe('fixCompletedSet: a performed set of a completed workout', () => {
	it('takes its new values, stores its e1RM again and audits the change as the owner', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);

			const fixed = await fixCompletedSet(
				owner,
				workout,
				second.clientMutationId,
				valuesOf(second, { reps: 6, weight: 102.5, rpe: 9 }),
				{ db }
			);

			expect(fixed).toEqual({ changed: true });
			const stored = await storedSet(db, second.id);
			expect(stored).toMatchObject({ reps: 6, weight: 102.5, rpe: 9, isSkipped: false });
			const e1rm = setE1rm({
				...valuesOf(second, { reps: 6, weight: 102.5, rpe: 9 }),
				isSkipped: false
			})!.value;
			expect(stored.e1rmKg).toBe(e1rm);
			expect(stored.e1rmKg).not.toBe(second.e1rmKg);
			expect(stored.updatedAt.getTime()).toBeGreaterThan(second.updatedAt.getTime());
			const audit = await auditOf(db, second.id);
			expect(audit).toHaveLength(1);
			expect(audit[0]).toMatchObject({
				action: 'update',
				actor: 'owner',
				ownerId: owner,
				before: { reps: 5, weight: 100, rpe: 8 },
				after: { reps: 6, weight: 102.5, rpe: 9 }
			});
		});
	});

	it('marks the week of its Strength rollup stale', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			// The week had been summed: written, with the facts it read.
			await db.execute(sql`
				update strength_week_rollups
				set written_at = now(), time_zone = 'UTC', analytics_version = 1, digest_version = 1,
					split = true, digest = null
				where owner_id = ${owner} and week_start = ${MONDAY}::date`);
			const week = async () =>
				(
					await db.execute<{ generation: number; written: boolean }>(sql`
						select generation, written_at is not null as written from strength_week_rollups
						where owner_id = ${owner} and week_start = ${MONDAY}::date`)
				).rows[0]!;
			const before = await week();
			expect(before.written).toBe(true);

			await fixCompletedSet(
				owner,
				workout,
				second.clientMutationId,
				valuesOf(second, { reps: 6 }),
				{
					db
				}
			);

			const after = await week();
			expect(after.written).toBe(false);
			expect(after.generation).toBeGreaterThan(before.generation);
		});
	});

	it('writes nothing when the values are the same, and says so', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);

			const same = await fixCompletedSet(
				owner,
				workout,
				second.clientMutationId,
				valuesOf(second),
				{
					db
				}
			);

			expect(same).toEqual({ changed: false });
			await untouched(db, second);
		});
	});

	it('corrects a warm-up flag, and never un-skips: isSkipped in the input is ignored', async () => {
		await withRollback(async (db) => {
			const { owner, workout, first } = await setup(db);

			await fixCompletedSet(
				owner,
				workout,
				first.clientMutationId,
				{ ...valuesOf(first, { isWarmup: true }), isSkipped: true },
				{ db }
			);

			expect(await storedSet(db, first.id)).toMatchObject({
				isWarmup: true,
				isSkipped: false,
				e1rmKg: null
			});
		});
	});
});

describe('fixCompletedSet: what it refuses, with nothing written', () => {
	it('a set of another workout of the owner', async () => {
		await withRollback(async (db) => {
			const { owner, squat, second } = await setup(db);
			const other = deviceId();
			await startWorkout(
				owner,
				{
					clientId: other,
					kind: 'strength',
					discipline: 'strength',
					sessionType: 'strength',
					title: 'Upper body',
					plannedSessionId: null,
					startedAt: at('09:00')
				},
				{ db }
			);
			await logSet(owner, workingSet(other, squat, 1, { performedAt: at('09:10') }), { db });
			await finishWorkout(owner, other, { status: 'completed', finishedAt: at('10:00') }, { db });

			const error = await refusal(
				fixCompletedSet(owner, other, second.clientMutationId, valuesOf(second, { reps: 6 }), {
					db
				})
			);

			expect(error).toBeInstanceOf(TrainingNotFoundError);
			expect(error).toMatchObject({ what: 'set' });
			await untouched(db, second);
		});
	});

	it('a skipped set', async () => {
		await withRollback(async (db) => {
			const { owner, workout, skipped } = await setup(db);

			const error = await refusal(
				fixCompletedSet(owner, workout, skipped.clientMutationId, valuesOf(skipped, { reps: 5 }), {
					db
				})
			);

			expect(error).toMatchObject({ what: 'set' });
			await untouched(db, skipped);
		});
	});

	it('a deleted set', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			await db
				.update(setRecords)
				.set({ deletedAt: new Date('2026-11-10T08:30:00Z') })
				.where(eq(setRecords.id, second.id));
			const deleted = await storedSet(db, second.id);
			const audited = (await auditOf(db, second.id)).length;

			const error = await refusal(
				fixCompletedSet(owner, workout, second.clientMutationId, valuesOf(second, { reps: 6 }), {
					db
				})
			);

			expect(error).toMatchObject({ what: 'set' });
			expect(await storedSet(db, second.id)).toEqual(deleted);
			expect(await auditOf(db, second.id)).toHaveLength(audited);
		});
	});

	it.each(['in_progress', 'abandoned'] as const)('a workout that is %s', async (status) => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db, status);

			const error = await refusal(
				fixCompletedSet(owner, workout, second.clientMutationId, valuesOf(second, { reps: 6 }), {
					db
				})
			);

			expect(error).toMatchObject({ what: 'workout' });
			await untouched(db, second);
		});
	});

	it('a deleted workout', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			await db
				.update(workouts)
				.set({ deletedAt: new Date('2026-11-10T09:00:00Z') })
				.where(eq(workouts.clientId, workout));

			const error = await refusal(
				fixCompletedSet(owner, workout, second.clientMutationId, valuesOf(second, { reps: 6 }), {
					db
				})
			);

			expect(error).toMatchObject({ what: 'workout' });
			await untouched(db, second);
		});
	});

	it('another owner’s set and workout, and ids that are not ids', async () => {
		await withRollback(async (db) => {
			const { workout, second } = await setup(db);
			const intruder = await makeSecondOwner(db);
			const edit = valuesOf(second, { reps: 6 });

			const mine = await refusal(
				fixCompletedSet(intruder, workout, second.clientMutationId, edit, { db })
			);
			const nowhere = await refusal(
				fixCompletedSet(intruder, deviceId(), second.clientMutationId, edit, { db })
			);
			const garbage = await refusal(fixCompletedSet(intruder, 'nope', 'nope', edit, { db }));

			expect([mine, nowhere, garbage]).toEqual([
				expect.objectContaining({ what: 'workout' }),
				expect.objectContaining({ what: 'workout' }),
				expect.objectContaining({ what: 'workout' })
			]);
			await untouched(db, second);
		});
	});

	it('a value the rules refuse is a field error at its own path', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);

			const noAmount = await refusal(
				fixCompletedSet(
					owner,
					workout,
					second.clientMutationId,
					valuesOf(second, { reps: null, missedReps: 0 }),
					{ db }
				)
			);
			const noWeight = await refusal(
				fixCompletedSet(
					owner,
					workout,
					second.clientMutationId,
					valuesOf(second, { weight: null }),
					{ db }
				)
			);
			const notAnObject = await refusal(
				fixCompletedSet(owner, workout, second.clientMutationId, 'reps=6', { db })
			);

			expect(noAmount).toBeInstanceOf(TrainingInputError);
			expect((noAmount as TrainingInputError).errors).toEqual({
				reps: 'Record reps, a time or a distance'
			});
			expect(noWeight).toBeInstanceOf(TrainingInputError);
			expect(Object.keys((noWeight as TrainingInputError).errors)).toEqual(['weight']);
			expect(notAnObject).toBeInstanceOf(TrainingInputError);
			await untouched(db, second);
		});
	});
});

/** What SvelteKit hands the action: the form, the session the guard set, the route's id. */
function event(
	owner: string | null,
	id: string | undefined,
	payload: unknown,
	locals: Record<string, unknown> = {}
) {
	const body = new FormData();
	if (payload !== undefined) {
		body.set('payload', typeof payload === 'string' ? payload : JSON.stringify(payload));
	}
	return {
		locals: { session: owner ? { kind: 'owner', ownerId: owner } : null, ...locals },
		request: new Request('http://localhost/progress/workouts', { method: 'POST', body }),
		params: { id }
	} as unknown as Parameters<typeof fixSetAction>[0];
}

/** An action's answer as data: a success is the object, a refusal an ActionFailure. */
async function answer(promise: ReturnType<typeof fixSetAction>) {
	const result = (await promise) as unknown as { status?: number; data?: unknown };
	return 'status' in result ? { status: result.status, data: result.data } : result;
}

describe('the fixSet action', () => {
	it('answers the set fixed and whether it changed; a repeat changes nothing', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			const payload = { setId: second.clientMutationId, values: valuesOf(second, { reps: 6 }) };

			const first = await answer(fixSetAction(event(owner, workout, payload), { db }));
			const again = await answer(fixSetAction(event(owner, workout, payload), { db }));

			expect(first).toEqual({ fixed: second.clientMutationId, changed: true });
			expect(again).toEqual({ fixed: second.clientMutationId, changed: false });
			expect(await storedSet(db, second.id)).toMatchObject({ reps: 6 });
			expect(await auditOf(db, second.id)).toHaveLength(1);
		});
	});

	it('is the owner’s alone: no session is a 401, and nothing is read or written', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			const payload = { setId: second.clientMutationId, values: valuesOf(second, { reps: 6 }) };

			for (const locals of [{ session: null }, { session: { kind: 'recovery', ownerId: owner } }]) {
				const error = await refusal(
					fixSetAction({ ...event(owner, workout, payload), locals } as never, { db })
				);
				expect(isHttpError(error) && error.status).toBe(401);
			}
			await untouched(db, second);
		});
	});

	it('is a 404 for another owner’s workout and for what is not there, and a 404 page for a bad route id', async () => {
		await withRollback(async (db) => {
			const { owner, workout, first, second, skipped } = await setup(db);
			const intruder = await makeSecondOwner(db);
			const edit = (set: SetRow) => ({
				setId: set.clientMutationId,
				values: valuesOf(set, { reps: 6 })
			});

			expect(
				await answer(fixSetAction(event(intruder, workout, edit(second)), { db }))
			).toMatchObject({ status: 404 });
			expect(
				await answer(fixSetAction(event(owner, workout, edit(skipped)), { db }))
			).toMatchObject({ status: 404 });
			expect(
				await answer(
					fixSetAction(event(owner, workout, { ...edit(first), setId: deviceId() }), { db })
				)
			).toMatchObject({ status: 404 });
			for (const id of [undefined, 'not-an-id']) {
				const error = await refusal(fixSetAction(event(owner, id, edit(second)), { db }));
				expect(isHttpError(error) && error.status).toBe(404);
			}
			await untouched(db, second);
			await untouched(db, skipped);
		});
	});

	it('is a 400 with the field errors for a value the rules refuse, and for a payload that is not a fix', async () => {
		await withRollback(async (db) => {
			const { owner, workout, second } = await setup(db);
			const setId = second.clientMutationId;

			const refused = await answer(
				fixSetAction(event(owner, workout, { setId, values: valuesOf(second, { reps: null }) }), {
					db
				})
			);
			expect(refused).toEqual({
				status: 400,
				data: { errors: { reps: 'Record reps, a time or a distance' } }
			});
			for (const payload of [undefined, [], { values: {} }, { setId: 'x', values: {} }]) {
				expect(await answer(fixSetAction(event(owner, workout, payload), { db }))).toEqual({
					status: 400,
					data: { errors: { setId: 'Pick a set' } }
				});
			}
			const garbled = await refusal(fixSetAction(event(owner, workout, '{nope'), { db }));
			expect(isHttpError(garbled) && garbled.status).toBe(400);
			await untouched(db, second);
		});
	});
});
