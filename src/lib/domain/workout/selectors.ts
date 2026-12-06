/**
 * What the screens read off a projected workout (project.ts), so the logger, the side list, Up
 * next and the summary ask each question the same way. Each takes the view and changes nothing.
 */
import type { CanonicalSet } from './protocol.ts';
import type { KitSet, PreviousPerformance, SlotView, Viewed, WorkoutView } from './types.ts';

/** The slot at a 1-based position, or null. */
export function slotAt(view: WorkoutView, position: number): SlotView | null {
	return view.slots.find((slot) => slot.position === position) ?? null;
}

/** A slot's live sets, in order: none for a position with no slot. */
export function setsFor(view: WorkoutView, position: number): Viewed<CanonicalSet>[] {
	return slotAt(view, position)?.sets ?? [];
}

/** The exercise on screen: the device's position, else the first slot; null with no slots. */
export function currentExercise(view: WorkoutView): SlotView | null {
	return slotAt(view, view.device.position) ?? view.slots[0] ?? null;
}

/** The slot after the current one, by position; null after the last. */
export function nextExercise(view: WorkoutView): SlotView | null {
	const current = currentExercise(view);
	return (current && view.slots.find((slot) => slot.position > current.position)) ?? null;
}

/**
 * The previous sets of the exercise a slot performs: those attached for it on this device (a
 * substitute's or an added exercise's, null when it has none), else the kit's when the slot
 * performs its planned exercise, else null.
 */
export function previousFor(view: WorkoutView, position: number): PreviousPerformance | null {
	const slot = slotAt(view, position);
	if (!slot) return null;
	const attached = view.device.attached[slot.exerciseId];
	if (attached !== undefined) return attached;
	return slot.kit?.exercise.id === slot.exerciseId ? slot.kit.previous : null;
}

export interface Progress {
	/** The sets the plan asks for, and how many of them are logged or skipped. */
	sets: { planned: number; done: number };
	/**
	 * The slots, and how many have nothing left: every planned set logged or skipped, the slot
	 * skipped or stopped, or, for an added exercise, a first set logged.
	 */
	exercises: { total: number; done: number };
}

/** How far the workout is. Extra sets never count toward the plan. */
export function progress(view: WorkoutView): Progress {
	const result: Progress = { sets: { planned: 0, done: 0 }, exercises: { total: 0, done: 0 } };
	for (const slot of view.slots) {
		const planned = slot.kit?.sets.length ?? 0;
		const counted = slot.sets.filter((set) => !set.isExtra).length;
		const finished =
			slot.state === 'skipped' ||
			slot.state === 'stopped' ||
			(planned > 0 ? counted >= planned : slot.sets.length > 0);
		result.sets.planned += planned;
		result.sets.done += Math.min(planned, counted);
		result.exercises.total += 1;
		if (finished) result.exercises.done += 1;
	}
	return result;
}

/** The sets of a workout against its plan, as the last set's count and the finish say them. */
export interface SetTally {
	/** The working sets the plan asks for (warm-ups and ramps aside). */
	planned: number;
	/** The working sets logged, those past the plan included, never a skipped one. */
	done: number;
	/** The planned working sets skipped. */
	skipped: number;
	/** The sets logged past the plan: an extra set, or a set of an exercise added to it. */
	extra: number;
}

/** A planned set that is not a working set: a warm-up or a ramp (metrics.ts NON_WORKING_ROLES). */
const warmUp = (set: KitSet | undefined) => set?.role === 'warm_up' || set?.role === 'ramp';

/**
 * The workout's sets against its plan (v2/10g): L1's 'Fourteen of sixteen sets, two skipped.' and
 * the finish's Sets row. Warm-ups count on neither side; extra sets count as done, beyond the plan.
 */
export function setTally(view: WorkoutView): SetTally {
	const tally: SetTally = { planned: 0, done: 0, skipped: 0, extra: 0 };
	for (const slot of view.slots) {
		const plan = slot.kit?.sets ?? [];
		tally.planned += plan.filter((set) => !warmUp(set)).length;
		for (const set of slot.sets) {
			const planned = set.isExtra ? undefined : plan[set.setIndex - 1];
			if (set.isSkipped) {
				if (planned && !warmUp(planned)) tally.skipped += 1;
			} else if (!set.isWarmup && !warmUp(planned)) {
				tally.done += 1;
				if (!planned) tally.extra += 1;
			}
		}
	}
	return tally;
}

/**
 * The planned working sets neither done nor skipped (v2/10g, v2/11b): what Done's sentence and
 * 'Finish here?' say are still open, and what finishing leaves as not done. setTally's rule (an
 * extra set is not one of the plan's), never below 0.
 */
export function openPlanned(view: WorkoutView): number {
	const { planned, done, skipped, extra } = setTally(view);
	return Math.max(0, planned - (done - extra) - skipped);
}

/**
 * Whether any set is logged (not skipped, not deleted): from then the header offers a visible
 * Finish (HeaderFinish.svelte), and the workout menu keeps it too.
 */
export function hasLoggedSet(view: WorkoutView): boolean {
	return view.slots.some((slot) => slot.sets.some((set) => !set.isSkipped));
}

/** A planned set and the set logged in its place, or a logged set the plan did not ask for. */
export interface Paired<P, L> {
	setIndex: number;
	planned: P | null;
	logged: L | null;
}

/**
 * The slot numbering every reader pairs planned and logged sets by, the logger's and M6's
 * analytics alike: planned set i (1-based) is the i-th of the exercise's planned sets, and the
 * first set logged at index i, in the order given, takes it. Every other logged set (an extra
 * set, or a second set at one index from two devices) is unplanned. Rows come by index, the
 * planned row before the unplanned ones at an index.
 */
export function pairBySetIndex<P, L extends { setIndex: number }>(
	planned: readonly P[],
	logged: readonly L[]
): Paired<P, L>[] {
	const rows: Paired<P, L>[] = planned.map((set, i) => ({
		setIndex: i + 1,
		planned: set,
		logged: null
	}));
	const unplanned: Paired<P, L>[] = [];
	for (const set of logged) {
		const row = rows[set.setIndex - 1];
		if (row && !row.logged) row.logged = set;
		else unplanned.push({ setIndex: set.setIndex, planned: null, logged: set });
	}
	return [...rows, ...unplanned].sort((a, b) => a.setIndex - b.setIndex);
}

export type PlannedSet = Paired<KitSet, Viewed<CanonicalSet>>;

/**
 * A slot's planned sets, each with the first set logged at its index, then every other logged
 * set (an extra set, or a second set at one index from two devices) by index, after the planned.
 */
export function plannedVsLogged(view: WorkoutView, position: number): PlannedSet[] {
	const slot = slotAt(view, position);
	return slot ? pairBySetIndex(slot.kit?.sets ?? [], slot.sets) : [];
}
