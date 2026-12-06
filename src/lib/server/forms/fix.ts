/**
 * The form action behind History's Fix (spec v2/16 9.4): the owner corrects one set of a finished
 * workout. The owner check and the JSON `payload` are read.ts's; `programAction` maps the
 * service's failures (a field the rules refuse: 400 with `errors`; a workout or set that is not
 * there to correct: 404). The service stays the authority and validates the values again.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import { fixCompletedSet, type FixDeps } from '../services/workouts/fix';
import { isUuid } from '../services/ids';
import { TrainingInputError } from '../services/training/shared';
import { programAction } from './program';
import type { FormEvent } from './read';

/** What the action reads of the request: the form, and the route's `[[id]]`. */
type FixEvent = FormEvent & Pick<RequestEvent, 'params'>;

/** The payload `{ setId, values }` as its parts; anything else is a field error (400). */
function partsOf(payload: unknown): { setId: string; values: unknown } {
	const fields =
		payload !== null && typeof payload === 'object' && !Array.isArray(payload)
			? (payload as Record<string, unknown>)
			: {};
	if (typeof fields.setId !== 'string' || !isUuid(fields.setId)) {
		throw new TrainingInputError({ setId: 'Pick a set' });
	}
	return { setId: fields.setId, values: fields.values };
}

/**
 * Fix a set of the workout the route names (`params.id`, a uuid or the 404 page): answers
 * `{ fixed: setId, changed }`. Another owner's workout, one still in progress, a set of another
 * workout, a skipped or a deleted set are a 404 and write nothing.
 */
export async function fixSetAction(event: FixEvent, deps: FixDeps = {}) {
	return programAction(async (owner, payload) => {
		const workoutId = event.params.id;
		if (workoutId === undefined || !isUuid(workoutId)) error(404, 'Not found');
		const { setId, values } = partsOf(payload);
		const { changed } = await fixCompletedSet(owner, workoutId, setId, values, deps);
		return { fixed: setId, changed };
	})(event);
}
