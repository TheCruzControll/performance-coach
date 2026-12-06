/**
 * Correcting a set logged wrong in a workout that has finished (History's Fix, spec v2/16 9).
 * The training log's `editSet` is the one write, the sync's own: absolute values, the set's e1RM
 * stored again, one audit row (actor 'owner') when something changed. This service only decides
 * what History may reach with it: a performed set, not deleted, of one of the owner's completed,
 * undeleted workouts. A set of another workout, a skipped set (nothing to correct: logging it is
 * a new set), a deleted set, a workout still in progress or abandoned, and another owner's rows
 * are each refused as not found, with nothing written.
 *
 * Both rows are read with a lock and the edit runs in the same transaction, so a correction and
 * a sync edit of the same set serialise: the last one to commit wins, as every edit's absolute
 * values mean. The set's week of the Strength rollups is marked stale by its triggers
 * (drizzle/0033_strength_week_rollups_stale.sql); stored reviews keep their snapshots and read
 * 'computed before N later changes' through their digest (the set's updated_at moves).
 *
 * It calls no write of its own and changes no service it calls. The offline outbox is not
 * involved: the workout is finished and synced, and this is a form action's online write.
 */
import { createTrainingLogRepository } from '../../db/repositories/training-log';
import { measure } from '../../observability/timing';
import { isUuid } from '../ids';
import { editSet } from '../training/log';
import { resolveDeps, TrainingNotFoundError, type TrainingDeps } from '../training/shared';

/** What `fixCompletedSet` runs with: the database (a test's own transaction); the actor is always the owner. */
export type FixDeps = Pick<TrainingDeps, 'db'>;

/**
 * Replace a performed set's values, in a completed workout, with `input`'s (every value, as
 * `editSet` takes them; `isSkipped` is always false). `workoutId` and `setId` are the client ids
 * the History page and the sync know them by. Answers whether anything changed: the same values
 * again write nothing.
 */
export async function fixCompletedSet(
	ownerId: string,
	workoutId: string,
	setId: string,
	input: unknown,
	deps: FixDeps = {}
) {
	const { db } = resolveDeps(deps);
	const values = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {};
	return measure('db', () =>
		db.transaction(async (tx) => {
			const repo = createTrainingLogRepository(tx);
			const workout = isUuid(workoutId)
				? await repo.workout(ownerId, workoutId, { lock: true })
				: null;
			if (!workout || workout.deletedAt || workout.status !== 'completed') {
				throw new TrainingNotFoundError('workout');
			}
			const stored = isUuid(setId) ? await repo.set(ownerId, setId, { lock: true }) : null;
			if (!stored || stored.workoutId !== workout.id || stored.deletedAt || stored.isSkipped) {
				throw new TrainingNotFoundError('set');
			}
			const { changed } = await editSet(
				ownerId,
				setId,
				{ ...values, isSkipped: false },
				{ db: tx, source: 'owner' }
			);
			return { changed };
		})
	);
}
