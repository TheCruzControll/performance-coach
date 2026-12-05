/**
 * The resting screen's facts, read from the view (v2/10b, 6.1 and 6.3): the set a rest follows (its
 * effort is asked for), whether the rest screen shows, the set at hand after it (the Next row), and
 * what the rest's feedback does. Pure: the rest's clock and its words are RestScreen's, and the
 * target's words are set-screen-words.ts's. Loads with the strength view, so it stays out of
 * /workout's first render.
 */
import { DEFAULT_LOAD_INCREMENT, type WeightUnit } from '#lib/domain/units.ts';
import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
import { groups } from '#lib/domain/workout/groups.ts';
import { nextSet, type PerformedExercise } from '#lib/domain/workout/prefill.ts';
import { currentExercise, slotAt } from '#lib/domain/workout/selectors.ts';
import { restDone, restRemaining } from '#lib/domain/workout/timers.ts';
import { upNext } from '#lib/domain/workout/up-next.ts';
import type { RestState, SlotView, WorkoutView } from '#lib/domain/workout/types.ts';
import { targetWords, type NextSetInput } from '#lib/ui/workout/set-screen-words.ts';

export interface Resting {
	/** The set the rest follows: the newest one done, which the effort is sent for. */
	set: CanonicalSet;
	/** The rest held on the device. */
	rest: RestState;
	/** The set at hand after this rest, in the Next row's terms. */
	next: NextSetInput;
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

/** The logger's prefill for a slot's next set, as Logger.svelte reads it (nextSet, the same inputs). */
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
function upcoming(view: WorkoutView, from: number, unit: WeightUnit): NextSetInput | null {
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
	return {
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
}

/**
 * The resting screen for `rest` (6.1): shown while the device holds a rest and it began at or after
 * the newest set done was performed, so a rest that a set's Done started, or a reload found, is
 * the screen; with no set at hand after it (the last set), none. A rest held from before a newer
 * set (another device logged it) is stale: no screen. Null when the screen does not show.
 * `unsaved` counts the changes this device could not save (the store's notSaved): while one
 * waits, the logger's 'Not saved on this device' and its Try again come first, so no resting
 * screen covers them; the rest shows again once it is saved.
 */
export function restingOf(view: WorkoutView, rest: RestState | null, unsaved = 0): Resting | null {
	if (rest === null || unsaved > 0) return null;
	const set = restedSet(view);
	if (set === null || Date.parse(set.performedAt) > rest.startedAt) return null;
	const unit: WeightUnit = view.kit?.units.weight ?? 'kg';
	const next = upcoming(view, set.position, unit);
	return next === null ? null : { set, rest, next };
}

/** What the rest's feedback does now (feedback.ts, from the strength view's effect). */
export interface RestFeedback {
	/** The rest runs, or is paused: the screen is kept awake, as the settings allow. */
	awake: boolean;
	/** In how many ms the rest ends, when the vibration and the tone are due; null for none. */
	endsIn: number | null;
}

/**
 * The feedback for the rest the resting screen shows (`shown`, restingOf's rest), at `now`: awake
 * while it runs or is paused, and the vibration and the tone when a running one ends. A rest with
 * no screen, a stale one another device's newer set left behind included, gets none: nothing on
 * screen would say what the buzz was for.
 */
export function restFeedback(shown: RestState | null, now: number): RestFeedback {
	if (shown === null || restDone(shown, now)) return { awake: false, endsIn: null };
	return { awake: true, endsIn: shown.pausedAt === null ? restRemaining(shown, now) : null };
}
