/**
 * exercise.note through the sync dispatcher (services/workouts/apply/notes.ts) on real Postgres:
 * the owner's note on an exercise in a workout (v2/11 D6) is one append-only row under the
 * device's id, applied exactly once, carried by the canonical rows and the answer's changed rows,
 * and read back by History's detail. A note on a custom exercise waits for its create, and one
 * for another owner's workout is refused.
 *
 * Batches go through applySyncBatch as the endpoint calls it, with a test transaction as its db.
 */
import { eq, sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import {
	createMutation,
	type MutationPayloads,
	type SyncResult
} from '../../../src/lib/domain/workout/index';
import { project } from '../../../src/lib/domain/workout/project';
import { strengthTable } from '../../../src/lib/domain/workout/reducers/tables';
import { workoutExerciseNotes, workouts, type Executor } from '../../../src/lib/server/db';
import { resolveKeys } from '../../../src/lib/server/services/exercises/index';
import { getCanonicalWorkout } from '../../../src/lib/server/services/workouts/canonical';
import { getWorkoutDetail } from '../../../src/lib/server/services/workouts/history';
import { applySyncBatch } from '../../../src/lib/server/services/workouts/sync';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

/** An instant on Tuesday 10 November 2026, `minute` minutes after 07:00 UTC. */
const at = (minute = 0) => new Date(Date.UTC(2026, 10, 10, 7, minute)).toISOString();

const sync = (
	db: Executor,
	owner: string,
	mutations: readonly unknown[],
	extra: { held?: string[] } = {}
) =>
	applySyncBatch(owner, JSON.parse(JSON.stringify(mutations)) as Record<string, unknown>[], {
		db,
		...extra
	});

const statuses = (results: readonly SyncResult[]) => results.map((r) => r.status);

const startOf = (workoutId: string, kind: 'strength' | 'run' = 'strength') =>
	createMutation('workout.start', {
		workoutId,
		at: at(),
		payload: {
			kind,
			title: kind === 'run' ? 'Easy run' : 'Lower body & pull',
			sessionType: kind === 'run' ? 'easy_run' : 'strength',
			discipline: kind === 'run' ? 'running' : 'strength',
			plannedSessionId: null,
			plannedLineage: null,
			programId: null
		}
	});

const noteOf = (
	workoutId: string,
	exerciseId: string,
	note: string | null,
	minute = 10,
	position = 1
) =>
	createMutation('exercise.note', {
		workoutId,
		at: at(minute),
		payload: { position, plannedLineage: null, exerciseId, note }
	});

/** The owner, the squat, and an ad-hoc strength workout the device started and synced. */
async function seed(db: Executor) {
	const owner = await makeOwner(db);
	const [squat] = [...(await resolveKeys(['back_squat'], { db })).values()];
	const workoutId = crypto.randomUUID();
	expect(statuses((await sync(db, owner, [startOf(workoutId)])).results)).toEqual(['applied']);
	return { owner, workoutId, squat: squat!.id };
}

const rowsOf = (db: Executor, workoutId: string) =>
	db
		.select({ note: workoutExerciseNotes.note, id: workoutExerciseNotes.clientMutationId })
		.from(workoutExerciseNotes)
		.innerJoin(workouts, eq(workouts.id, workoutExerciseNotes.workoutId))
		.where(eq(workouts.clientId, workoutId));

describe('exercise.note', () => {
	it('applies once under the device id, and a second send is a duplicate that writes nothing', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const note = noteOf(workoutId, squat, 'Left knee felt stiff on the way down.');

			expect(statuses((await sync(db, owner, [note])).results)).toEqual(['applied']);
			expect(statuses((await sync(db, owner, [note])).results)).toEqual(['duplicate']);

			expect(await rowsOf(db, workoutId)).toEqual([
				{ id: note.id, note: 'Left knee felt stiff on the way down.' }
			]);
			const { rows } = await db.execute<{ type: string; entity_id: string }>(
				sql`select type, entity_id from sync_mutations where mutation_id = ${note.id}`
			);
			expect(rows[0]).toEqual({ type: 'exercise.note', entity_id: note.id });
		});
	});

	it('keeps every note as its own row: a replacement is a new row, and null clears', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const first = noteOf(workoutId, squat, 'Left knee felt stiff', 10);
			const second = noteOf(workoutId, squat, 'Fine by set two', 20);
			const cleared = noteOf(workoutId, squat, null, 30);
			const { results } = await sync(db, owner, [first, second, cleared]);
			expect(statuses(results)).toEqual(['applied', 'applied', 'applied']);

			const canonical = (await getCanonicalWorkout(owner, workoutId, { db }))!;
			expect(canonical.exerciseNotes!.map((n) => [n.id, n.note])).toEqual([
				[first.id, 'Left knee felt stiff'],
				[second.id, 'Fine by set two'],
				[cleared.id, null]
			]);
			// The device's projection of the server's rows: the latest row is null, so none.
			const view = (pending: typeof canonical.exerciseNotes) =>
				project(strengthTable, {
					workoutId,
					kit: null,
					canonical: { ...canonical, exerciseNotes: pending },
					pending: []
				});
			expect(view(canonical.exerciseNotes)!.slots).toEqual([]);
			const withSet = createMutation('set.log', {
				workoutId,
				at: at(12),
				payload: {
					position: 1,
					plannedLineage: null,
					setIndex: 1,
					exerciseId: squat,
					reps: 5,
					seconds: null,
					metres: null,
					weight: 100,
					assistance: null,
					unit: 'kg',
					rpe: null,
					missedReps: 0,
					isWarmup: false,
					isExtra: false
				}
			});
			expect(statuses((await sync(db, owner, [withSet])).results)).toEqual(['applied']);
			const read = (await getCanonicalWorkout(owner, workoutId, { db }))!;
			const slotNote = (notes: typeof read.exerciseNotes) =>
				project(strengthTable, {
					workoutId,
					kit: null,
					canonical: { ...read, exerciseNotes: notes },
					pending: []
				})!.slots[0]!.note;
			expect(slotNote(read.exerciseNotes)).toBeNull();
			expect(slotNote(read.exerciseNotes!.slice(0, 2))).toBe('Fine by set two');
			expect(slotNote(read.exerciseNotes!.slice(0, 1))).toBe('Left knee felt stiff');
		});
	});

	it('is carried by the canonical rows, with the exercise it names', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const note = noteOf(workoutId, squat, 'Left knee felt stiff');
			const { results } = await sync(db, owner, [note]);

			const returned = results.at(-1)!.canonical!;
			expect(returned.exerciseNotes).toEqual([
				{
					id: note.id,
					position: 1,
					plannedLineage: null,
					exerciseId: squat,
					note: 'Left knee felt stiff',
					notedAt: note.at,
					deletedAt: null
				}
			]);
			expect(returned.exercises[squat]).toMatchObject({ name: 'Back squat' });
			expect(await getCanonicalWorkout(owner, workoutId, { db })).toStrictEqual(returned);
		});
	});

	it('is named by the changed rows for a device that holds the workout, and no others', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const first = noteOf(workoutId, squat, 'Left knee felt stiff', 10);
			await sync(db, owner, [first]);
			const second = noteOf(workoutId, squat, 'Fine by set two', 20);

			const { results } = await sync(db, owner, [second], { held: [workoutId] });

			const [result] = results;
			expect(result!.status).toBe('applied');
			expect(result!.canonical).toBeUndefined();
			expect(result!.changes!.exerciseNotes!.map((n) => n.id)).toEqual([second.id]);
			expect(result!.changes!.sets).toEqual([]);
			expect(Object.keys(result!.changes!.exercises)).toEqual([squat]);
		});
	});

	it("is returned by History's detail once the workout is completed", async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const note = noteOf(workoutId, squat, 'Left knee felt stiff on the way down.');
			const finish = createMutation('workout.finish', {
				workoutId,
				at: at(50),
				payload: { sessionRpe: 7, durationSeconds: 3000 }
			});
			expect(statuses((await sync(db, owner, [note, finish])).results)).toEqual([
				'applied',
				'applied'
			]);

			const detail = await getWorkoutDetail(owner, workoutId, { db });

			expect(detail!.workout.exerciseNotes).toMatchObject([
				{ id: note.id, exerciseId: squat, note: 'Left knee felt stiff on the way down.' }
			]);
		});
	});

	it('waits for a custom exercise that has not arrived, then applies', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId } = await seed(db);
			const custom = createMutation('exercise.create', {
				workoutId,
				at: at(5),
				payload: {
					name: 'Sandbag carry',
					aliases: [],
					pattern: 'carry',
					primaryMuscles: ['forearms', 'traps'],
					secondaryMuscles: [],
					equipment: [],
					substitutionGroup: null,
					skillLevel: 'beginner',
					repMin: null,
					repMax: null,
					defaultSeconds: null,
					unilateral: false,
					measure: 'distance',
					loadType: 'external',
					tags: [],
					disciplines: []
				} satisfies MutationPayloads['exercise.create']
			});
			const note = noteOf(workoutId, custom.entityId, 'Grip gave out first');

			const early = await sync(db, owner, [note]);
			expect(early.results).toEqual([{ id: note.id, status: 'deferred', code: 'missing' }]);
			expect(await rowsOf(db, workoutId)).toEqual([]);

			const together = await sync(db, owner, [custom, note]);
			expect(statuses(together.results)).toEqual(['applied', 'applied']);
			expect((await rowsOf(db, workoutId)).map((r) => r.note)).toEqual(['Grip gave out first']);
		});
	});

	it('defers a note for a workout the server has not seen, and refuses one for another owner', async () => {
		await withRollback(async (db) => {
			const { owner, squat } = await seed(db);
			const unseen = crypto.randomUUID();
			const note = noteOf(unseen, squat, 'Stiff');
			expect((await sync(db, owner, [note])).results).toEqual([
				{ id: note.id, status: 'deferred', code: 'missing' }
			]);

			// The app allows a single owner, so lift that rule inside this transaction only.
			await db.execute(sql`drop index owners_singleton_uq`);
			await db.execute(sql`alter table owners drop constraint owners_singleton_ck`);
			const other = await makeOwner(db, 'Someone else');
			const theirs = crypto.randomUUID();
			await sync(db, other, [startOf(theirs)]);
			const foreign = noteOf(theirs, squat, 'Not yours');
			expect((await sync(db, owner, [foreign])).results).toEqual([
				{ id: foreign.id, status: 'rejected', code: 'forbidden' }
			]);
			expect(await rowsOf(db, theirs)).toEqual([]);
		});
	});

	it('refuses a note on a run at payload.exerciseId, and defers one for an unknown exercise', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const run = crypto.randomUUID();
			await sync(db, owner, [startOf(run, 'run')]);
			// The type belongs to strength workouts only: a run's note is refused by the server.
			const onRun = noteOf(run, squat, 'Stiff');
			const [refused] = (await sync(db, owner, [onRun])).results;
			expect(refused).toMatchObject({ status: 'rejected', code: 'invalid' });
			expect(refused!.errors).toEqual({
				'payload.exerciseId': 'A run or a class names no exercise'
			});

			// An id no exercise has yet may be a custom exercise on its way: the note waits.
			const unknown = noteOf(workoutId, crypto.randomUUID(), 'Stiff');
			const [missing] = (await sync(db, owner, [unknown])).results;
			expect(missing).toEqual({ id: unknown.id, status: 'deferred', code: 'missing' });
			expect(await rowsOf(db, workoutId)).toEqual([]);
		});
	});

	it('refuses a note on another owner’s custom exercise at payload.exerciseId', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId } = await seed(db);
			// The app allows a single owner, so lift that rule inside this transaction only.
			await db.execute(sql`drop index owners_singleton_uq`);
			await db.execute(sql`alter table owners drop constraint owners_singleton_ck`);
			const other = await makeOwner(db, 'Someone else');
			const theirs = crypto.randomUUID();
			await sync(db, other, [startOf(theirs)]);
			const made = createMutation('exercise.create', {
				workoutId: theirs,
				at: at(5),
				payload: {
					name: 'Sandbag carry',
					aliases: [],
					pattern: 'carry',
					primaryMuscles: ['forearms'],
					secondaryMuscles: [],
					equipment: [],
					substitutionGroup: null,
					skillLevel: 'beginner',
					repMin: null,
					repMax: null,
					defaultSeconds: null,
					unilateral: false,
					measure: 'distance',
					loadType: 'external',
					tags: [],
					disciplines: []
				}
			});
			expect(statuses((await sync(db, other, [made])).results)).toEqual(['applied']);

			const note = noteOf(workoutId, made.entityId, 'Not mine to note');
			const [refused] = (await sync(db, owner, [note])).results;
			expect(refused).toMatchObject({ id: note.id, status: 'rejected', code: 'invalid' });
			expect(refused!.errors).toEqual({ 'payload.exerciseId': 'Not in your library' });
			expect(await rowsOf(db, workoutId)).toEqual([]);
		});
	});

	it('keeps its rows: a note is never deleted, and an edit is audited', async () => {
		await withRollback(async (db) => {
			const { owner, workoutId, squat } = await seed(db);
			const note = noteOf(workoutId, squat, 'Left knee felt stiff');
			await sync(db, owner, [note]);

			await db.execute(sql`savepoint refused`);
			await expect(db.delete(workoutExerciseNotes)).rejects.toThrow();
			await db.execute(sql`rollback to savepoint refused`);

			await db
				.update(workoutExerciseNotes)
				.set({ deletedAt: new Date() })
				.where(eq(workoutExerciseNotes.clientMutationId, note.id));
			const { rows } = await db.execute<{ action: string }>(
				sql`select action from training_audit where table_name = 'workout_exercise_notes'`
			);
			expect(rows.map((r) => r.action)).toEqual(['delete']);
		});
	});
});
