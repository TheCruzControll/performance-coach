/**
 * The resting screen's facts, read from the view (v2/10b, 6.1 and 6.3): the set a rest follows (its
 * effort is asked for), whether the rest screen shows, the set at hand after it (the Next row) and
 * the exercise it is in, what Start next set dispatches, and what the rest's feedback does. Pure:
 * the rest's clock and its words are RestScreen's, and the target's words are
 * set-screen-words.ts's. Loads with the strength view, so it stays out of /workout's first render.
 */
import { DEFAULT_LOAD_INCREMENT, type WeightUnit } from '#lib/domain/units.ts';
import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
import { groups } from '#lib/domain/workout/groups.ts';
import { nextSet, type PerformedExercise } from '#lib/domain/workout/prefill.ts';
import { currentExercise, slotAt } from '#lib/domain/workout/selectors.ts';
import { restDone, restRemaining } from '#lib/domain/workout/timers.ts';
import { upNext } from '#lib/domain/workout/up-next.ts';
import type { LocalAction } from '#lib/domain/workout/mutations.ts';
import type { RestState, SlotView, WorkoutView } from '#lib/domain/workout/types.ts';
import { targetWords, type NextSetInput } from '#lib/ui/workout/set-screen-words.ts';

export interface Resting {
	/** The set the rest follows: the newest one done, which the effort is sent for. */
	set: CanonicalSet;
	/** The rest held on the device. */
	rest: RestState;
	/** The set at hand after this rest, in the Next row's terms. */
	next: NextSetInput;
	/** The position of the exercise that set is in. */
	position: number;
}

/** The newest set done and not skipped, by when it was performed (6.1); null when there is none. */
export function restedSet(view: WorkoutView): CanonicalSet | null {
	let newest: CanonicalSet | null = null;
	for (const slot of view.slots) {
		for (const set of slot.sets) {
			if (set.isSkipped) continue;
			if (newest === null || Date.parse(set.performedAt) >= Date.parse(newest.performedAt))
				newest = set;
		}
	}
	return newest;
}

/** The prefill for a slot's next set, as the set screen reads it (nextSet, the same inputs). */
function prefillOf(view: WorkoutView, slot: SlotView, unit: WeightUnit) {
	const exercise = view.exercises[slot.exerciseId];
	const performed: PerformedExercise = {
		exerciseId: slot.exerciseId,
		measure: exercise?.measure ?? 'reps',
		loadType: exercise?.loadType ?? 'external',
		attached: view.device.attached[slot.exerciseId]
	};
	return nextSet(performed, slot.sets, slot.kit, unit);
}

/**
 * The set at hand after a rest that follows the set at `from`: the current exercise's next planned
 * set when it has one, else what Up next names (the flow's next exercise). Null when nothing is
 * left, so there is no next set to rest for.
 */
function upcoming(
	view: WorkoutView,
	from: number,
	unit: WeightUnit
): { next: NextSetInput; position: number } | null {
	const current = currentExercise(view);
	// An added exercise has no plan, so it always has a set at hand.
	const here = current && prefillOf(view, current, unit);
	const openHere = current !== null && (current.kit === null || here?.planned != null);
	let slot: SlotView | null = openHere ? current : null;
	if (!slot) {
		const up = upNext(view);
		slot = up ? slotAt(view, up.position) : null;
	}
	if (!slot) return null;
	const prefill = prefillOf(view, slot, unit);
	const exercise = view.exercises[slot.exerciseId];
	const label =
		groups({ exercises: view.slots })
			.flatMap((group) => group.members)
			.find((member) => member.position === slot.position)?.label ?? null;
	const next: NextSetInput = {
		name: exercise?.name ?? 'Exercise',
		label,
		sameExercise: slot.position === from,
		setNumber: prefill.setIndex,
		of: slot.kit ? slot.kit.sets.length : null,
		target: targetWords({
			amount: prefill.fields.amount,
			load: prefill.fields.load,
			unit,
			increment: slot.kit?.exercise.increment ?? DEFAULT_LOAD_INCREMENT[unit],
			values: prefill.values
		})
	};
	return { next, position: slot.position };
}

/**
 * The resting screen for `rest` (6.1): shown while the device holds a rest and it began at or after
 * the newest set done was performed, so a rest that a set's Done started, or a reload found, is
 * the screen; with no set at hand after it (the last set), none. A rest held from before a newer
 * set (another device logged it) is stale: no screen. Null when the screen does not show.
 */
export function restingOf(view: WorkoutView, rest: RestState | null): Resting | null {
	if (rest === null) return null;
	const set = restedSet(view);
	if (set === null || Date.parse(set.performedAt) > rest.startedAt) return null;
	const unit: WeightUnit = view.kit?.units.weight ?? 'kg';
	const after = upcoming(view, set.position, unit);
	return after === null ? null : { set, rest, ...after };
}

/**
 * What Start next set dispatches (6.3), in one dispatch: the rest cleared and, when the set the
 * Next row names is in another exercise than the one on screen, the goTo there, so the screen
 * that follows is that set's. Done on an exercise's last planned set moved on already (log.ts), so
 * then it is the rest alone; an extra set never moves on by itself, and its rest names the next
 * exercise, which Start next set then goes to.
 */
export function restCleared(view: WorkoutView, resting: Resting): [LocalAction, ...LocalAction[]] {
	const workoutId = view.workout.id;
	const clear: LocalAction = { type: 'rest.clear', workoutId };
	if (resting.position === currentExercise(view)?.position) return [clear];
	return [clear, { type: 'goTo', workoutId, position: resting.position }];
}

/** What the rest's feedback does now (feedback.ts, from the strength view's effect). */
export interface RestFeedback {
	/** The rest runs, or is paused: the screen is kept awake, as the settings allow. */
	awake: boolean;
	/** In how many ms the rest ends, when the vibration and the tone are due; null for none. */
	endsIn: number | null;
}

/**
 * The feedback for the rest that is running (`running`, restingOf's rest), at `now`: awake while
 * it runs or is paused, and the vibration and the tone when a running one ends. That includes a
 * rest whose set was not saved, which still runs on the resting screen that says so. A stale rest
 * that another device's newer set left behind is not running (restingOf gives none) and gets none:
 * nothing would say what the buzz was for.
 */
export function restFeedback(running: RestState | null, now: number): RestFeedback {
	if (running === null || restDone(running, now)) return { awake: false, endsIn: null };
	return { awake: true, endsIn: running.pausedAt === null ? restRemaining(running, now) : null };
}
