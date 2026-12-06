import { describe, expect, it } from 'vitest';
import { startRest } from '#lib/domain/workout/timers.ts';
import type { WorkoutView } from '#lib/domain/workout/types.ts';
import { upNextView } from '../design/workout-fixture.ts';
import { restCleared, restedSet, restFeedback, restingOf } from './resting.ts';

// The design fixture's workout: Romanian deadlift (position 1, two planned sets), then a superset
// of Pull-up and Plank (positions 2 and 3, two planned sets each). Every set logged at 18:00.
const DONE_AT = Date.parse('2026-11-06T18:00:00.000Z');

describe('restingOf (6.1, 6.3)', () => {
	it('shows no resting screen while no rest is held', () => {
		expect(restingOf(upNextView({ logged: [1], at: 1 }), null)).toBeNull();
	});

	it('shows the rest the newest set done started, with that set and the next set of its exercise', () => {
		const view = upNextView({ logged: [1], at: 1 });
		const resting = restingOf(view, startRest(DONE_AT, 120_000));
		expect(resting?.set.position).toBe(1);
		expect(resting?.set.setIndex).toBe(1);
		expect(resting?.next).toEqual({
			name: 'Romanian deadlift',
			label: null,
			sameExercise: true,
			setNumber: 2,
			of: 2,
			target: '× 8'
		});
	});

	it('shows a rest that began after the set (a reload found it), never one held from before', () => {
		const view = upNextView({ logged: [1], at: 1 });
		expect(restingOf(view, startRest(DONE_AT + 5_000, 120_000))).not.toBeNull();
		expect(restingOf(view, startRest(DONE_AT - 1_000, 120_000))).toBeNull();
	});

	it('names the next exercise, with its superset label, once the current one has no set left', () => {
		const view = upNextView({ logged: [1, 1], at: 1 });
		const resting = restingOf(view, startRest(DONE_AT, 120_000));
		expect(resting?.set.position).toBe(1);
		expect(resting?.next).toEqual({
			name: 'Pull-up',
			label: 'A1',
			sameExercise: false,
			setNumber: 1,
			of: 2,
			target: '× 6'
		});
	});

	it('shows no resting screen when nothing is left to do after the set', () => {
		// Every set of every exercise is done, so the last set has no rest to show.
		const view = upNextView({ logged: [1, 1, 2, 3, 2, 3], at: 3 });
		expect(restingOf(view, startRest(DONE_AT, 120_000))).toBeNull();
	});

	it('shows no resting screen for a stale rest: another device logged a newer set after it began', () => {
		const rest = startRest(DONE_AT, 120_000);
		// Set 1 here started the rest; set 2 came from another device a minute later.
		const view = performedLater(upNextView({ logged: [1, 1], at: 1 }), 2, DONE_AT + 60_000);
		expect(restingOf(view, rest)).toBeNull();
	});
});

describe('restCleared (6.3): what Start next set dispatches', () => {
	const rest = startRest(DONE_AT, 120_000);

	it('clears the rest alone when the set after it is in the exercise on screen', () => {
		const view = upNextView({ logged: [1], at: 1 });
		const resting = restingOf(view, rest)!;
		expect(resting.position).toBe(1);
		expect(restCleared(view, resting)).toEqual([
			{ type: 'rest.clear', workoutId: view.workout.id }
		]);
	});

	it('clears the rest alone once Done has moved on to the next exercise (its last planned set)', () => {
		const view = upNextView({ logged: [1, 1], at: 2 });
		expect(restCleared(view, restingOf(view, rest)!)).toEqual([
			{ type: 'rest.clear', workoutId: view.workout.id }
		]);
	});

	it('also goes to the exercise the Next row names when the screen stayed on the one done', () => {
		// The Romanian deadlift's two planned sets and an extra one, which never moves on by itself:
		// its rest names the pull-up, and Start next set takes the screen there, not to the
		// deadlift's every-set-done state.
		const view = upNextView({ logged: [1, 1, 1], at: 1 });
		const resting = restingOf(view, rest)!;
		expect(resting.next).toMatchObject({ name: 'Pull-up', sameExercise: false });
		expect(restCleared(view, resting)).toEqual([
			{ type: 'rest.clear', workoutId: view.workout.id },
			{ type: 'goTo', workoutId: view.workout.id, position: 2 }
		]);
	});
});

describe('restFeedback (6.3): only the rest that is running', () => {
	const rest = startRest(DONE_AT, 120_000);

	it('keeps the screen awake while it runs, and is due when it ends', () => {
		expect(restFeedback(rest, DONE_AT + 30_000)).toEqual({ awake: true, endsIn: 90_000 });
	});

	it('keeps the screen awake while paused, with nothing due', () => {
		const paused = { ...rest, pausedAt: DONE_AT + 30_000 };
		expect(restFeedback(paused, DONE_AT + 60_000)).toEqual({ awake: true, endsIn: null });
	});

	it('does nothing once the rest is over, or with no rest shown', () => {
		expect(restFeedback(rest, DONE_AT + 120_000)).toEqual({ awake: false, endsIn: null });
		expect(restFeedback(null, DONE_AT)).toEqual({ awake: false, endsIn: null });
	});

	it('does nothing for a stale rest the device still holds: no screen shows it', () => {
		const view = performedLater(upNextView({ logged: [1, 1], at: 1 }), 2, DONE_AT + 60_000);
		const shown = restingOf(view, rest)?.rest ?? null;
		expect(restFeedback(shown, DONE_AT + 90_000)).toEqual({ awake: false, endsIn: null });
	});
});

/** The view with set `setIndex` of the first exercise performed at `at` instead. */
function performedLater(view: WorkoutView, setIndex: number, at: number): WorkoutView {
	return {
		...view,
		slots: view.slots.map((slot) =>
			slot.position !== 1
				? slot
				: {
						...slot,
						sets: slot.sets.map((set) =>
							set.setIndex === setIndex ? { ...set, performedAt: new Date(at).toISOString() } : set
						)
					}
		)
	};
}

describe('restedSet', () => {
	it('is the newest set done, and none when no set is done', () => {
		expect(restedSet(upNextView({ logged: [], at: 1 }))).toBeNull();
		expect(restedSet(upNextView({ logged: [1, 2], at: 1 }))?.position).toBe(2);
	});
});
