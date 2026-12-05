/**
 * The values a set carries when it is edited: the ten fields of a logged set, picked in one place
 * (F5). The set editor's `set.edit`, the reducer that applies one and the client's effort edit
 * (routes/workout/log.ts) all send or keep exactly these, so they read the pick from here.
 */
import type { LoggedSet } from './types.ts';

export function valuesOf(set: LoggedSet): LoggedSet {
	return {
		reps: set.reps,
		seconds: set.seconds,
		metres: set.metres,
		weight: set.weight,
		assistance: set.assistance,
		unit: set.unit,
		rpe: set.rpe,
		missedReps: set.missedReps,
		isWarmup: set.isWarmup,
		isExtra: set.isExtra
	};
}
