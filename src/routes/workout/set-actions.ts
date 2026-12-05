/**
 * What the set screen's taps write (v2/10d, 4.6 and 4.7), loaded once its first render has
 * painted (StrengthView.svelte, through the page's chunk loader), as the logger was: Done, a
 * timed set's Log and I got fewer reps's Log log the set at hand with its follow-ups (log.ts: the
 * move the flow names, and the rest the device's settings start); Skip this set skips it. Each is
 * one dispatch through the store, and records performance.measure('pc:set-confirmed') from the tap
 * to the presented frame that shows the next screen (presented.ts). On an iPhone, the tap itself
 * taps the haptic engine as the vibration setting allows (buzz, called in the tap's user
 * activation, which a write that waits for the store no longer has).
 * Its own chunk: the set screen paints without it, and a Done tapped before it has loaded waits
 * for it (StrengthView.svelte), at the time of the tap. It marks pc:logger-ready once per page as it
 * arrives (ready), the name the launch's timings read.
 */
import { haptic } from '#lib/client/workout/feedback.ts';
import { readWorkoutSettings } from '#lib/client/workout/settings.ts';
import type { WorkoutStore } from '#lib/client/workout/store.ts';
import type { WeightUnit } from '#lib/domain/units.ts';
import type { LoggedSet, WorkoutView } from '#lib/domain/workout/index.ts';
import { logSet, skipSet } from './log.ts';
import { measureToPresented } from './presented.ts';

/** The set screen's handlers are here: once per page, the mark the launch's timings read. */
export function ready(): void {
	if (performance.getEntriesByName('pc:logger-ready', 'mark').length === 0)
		performance.mark('pc:logger-ready');
}

/** A set at its place: the exercise's position and the set's index there. */
export interface SetAt {
	position: number;
	setIndex: number;
}

/**
 * Logs the set at `place` with `values`, done `at`, and its follow-ups, in one dispatch; the
 * measure runs from `tapped` (the tap's event.timeStamp), so a write that waited counts the wait.
 */
export function logAtHand(
	store: WorkoutStore,
	view: WorkoutView,
	place: SetAt,
	values: LoggedSet,
	at: string,
	tapped: number
): void {
	// Read at each set, so a change in the settings applies to the next rest.
	const settings = readWorkoutSettings();
	const { mutation, followUps } = logSet(view, place.position, place.setIndex, values, at, {
		autoStart: settings.autoStartRest,
		defaults: settings.rest
	});
	store.dispatch(mutation, ...followUps);
	measureToPresented('pc:set-confirmed', tapped);
}

/** Skip this set: the set.skip of the set at `place` and its follow-up, in one dispatch. */
export function skipAtHand(
	store: WorkoutStore,
	view: WorkoutView,
	place: SetAt,
	unit: WeightUnit,
	at: string
): void {
	const { mutation, followUps } = skipSet(view, place.position, place.setIndex, unit, at);
	store.dispatch(mutation, ...followUps);
}

/** The haptic tap, in the tap that logs, as the vibration setting allows. */
export function buzz(): void {
	if (readWorkoutSettings().vibration) haptic();
}
