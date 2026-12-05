import { describe, expect, it } from 'vitest';
import { startRest } from '#lib/domain/workout/timers.ts';
import { upNextView } from '../design/workout-fixture.ts';
import { restedSet, restingOf } from './resting.ts';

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
});

describe('restedSet', () => {
	it('is the newest set done, and none when no set is done', () => {
		expect(restedSet(upNextView({ logged: [], at: 1 }))).toBeNull();
		expect(restedSet(upNextView({ logged: [1, 2], at: 1 }))?.position).toBe(2);
	});
});
