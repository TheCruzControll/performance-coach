/**
 * exercise.note, mapped from wire format v1 onto workout_exercise_notes in the mutation's
 * transaction (v2/11 D6; the offline workout sync ADR's mapping).
 *
 * - The note is a row written under the mutation's id (the device's client id), with its slot,
 *   the exercise performed there, its text (null clears it) and when the owner wrote it. Rows are
 *   never edited: the slot's note is its latest row's, so a replay that reaches the handler
 *   writes nothing, and another owner's row under the id refuses it ('Already used').
 * - The workout must be the owner's strength workout (missing: deferred until it arrives; another
 *   owner's: forbidden) and the exercise in the owner's library, or it is refused at
 *   payload.exerciseId; a custom exercise whose exercise.create has not arrived defers it.
 * - It writes only itself: no preference, no program change, and nothing the coach reads (Q19).
 */
import { createTrainingLogRepository } from '../../../db/repositories/training-log';
import { getExercisesByIds } from '../../exercises/index';
import { TrainingInputError, TrainingNotFoundError } from '../../training/shared';
import type { Handlers } from './handler';

export const noteHandlers: Handlers<'exercise.note'> = {
	async 'exercise.note'(m, { ownerId, deps }) {
		const { db } = deps;
		const repo = createTrainingLogRepository(db);
		const workout = await repo.workout(ownerId, m.workoutId);
		if (!workout || workout.deletedAt) throw new TrainingNotFoundError('workout');
		const { position, plannedLineage, exerciseId, note } = m.payload;
		if (workout.kind !== 'strength') {
			throw new TrainingInputError({ exerciseId: 'A run or a class names no exercise' });
		}
		const found = await getExercisesByIds(ownerId, [exerciseId], { db });
		if (!found.has(exerciseId)) throw new TrainingInputError({ exerciseId: 'Not in your library' });
		const stored = await repo.insertExerciseNote({
			ownerId,
			clientMutationId: m.id,
			workoutId: workout.id,
			plannedExerciseLineageId: plannedLineage,
			exercisePosition: position,
			exerciseId,
			note,
			notedAt: new Date(m.at)
		});
		if (!stored) throw new TrainingInputError({ clientMutationId: 'Already used' });
	}
};
