import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import type { LoggedSet, Mutation, StrengthKit, WorkoutView } from '#lib/domain/workout/index.ts';
import { createMutation, entityKey } from '#lib/domain/workout/mutations.ts';
import { applyLocal, applyMutation, replay, viewOf } from '#lib/domain/workout/project.ts';
import type { WorkoutState } from '#lib/domain/workout/project.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import { effortEdit, logSet } from './log.ts';
import { doneValues, exerciseStateOf, setScreenOf, slotOnScreen, unsavedOf } from './set-screen.ts';

const KIT = workoutDayKits({ date: '2026-11-06' }).strength;
const W = '00000000-0000-4000-8000-0000000000f2';
const AT = '2026-11-06T18:00:00.000Z';

const set = (values: Partial<LoggedSet>): LoggedSet => ({
	reps: null,
	seconds: null,
	metres: null,
	weight: null,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false,
	...values
});

function started(kit: StrengthKit = KIT): WorkoutState {
	const start = createMutation('workout.start', {
		workoutId: W,
		entityId: W,
		at: AT,
		payload: {
			kind: 'strength',
			title: kit.title,
			sessionType: kit.sessionType,
			discipline: kit.discipline,
			plannedSessionId: kit.plannedSessionId,
			plannedLineage: kit.plannedLineage,
			programId: kit.programId
		}
	});
	return replay(strengthTable, { workoutId: W, kit, canonical: null, pending: [start] });
}

const viewOfState = (state: WorkoutState) => viewOf(strengthTable, state) as WorkoutView;

/** Logs a set as Done does (log.ts), with no follow-ups: the exercise stays on screen. */
function log(state: WorkoutState, position: number, setIndex: number, values: LoggedSet) {
	return applyMutation(
		strengthTable,
		state,
		logSet(viewOfState(state), position, setIndex, values, AT).mutation
	);
}

const at = (state: WorkoutState, position: number) =>
	applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position });

/** The screen of the exercise at `position`. */
function screen(state: WorkoutState, position: number, input = {}) {
	const view = viewOfState(state);
	return setScreenOf(view, { slot: view.slots.find((s) => s.position === position)!, ...input });
}

describe('setScreenOf (4)', () => {
	it('draws an exercise’s first set with its name and the exercise count (W1, W2)', () => {
		const s = screen(started(), 1)!;
		expect(s).toMatchObject({
			key: `1:${KIT.exercises[0]!.exercise.id}:1`,
			name: 'Back squat',
			first: true,
			line: 'Exercise 1 of 5 · set 1 of 4',
			title: 'Set 1 of 4',
			dashes: ['now', 'todo', 'todo', 'todo'],
			dashesName: 'Sets so far: set 1 now, 3 to do',
			planned: true,
			plannedReps: 5,
			unsaved: false,
			extra: false
		});
		// Last week's top set prefills the weight; the hint says the target, then last week.
		expect(s.numerals).toEqual({
			xl: { value: '100', unit: 'kg' },
			m: { value: '× 5', unit: 'reps' }
		});
		expect(s.hint).toBe('Effort 7 · last week 100 kg × 5');
		expect(s.history).toBe(true);
	});

	it('draws a weighted set with no weight yet as a dash, the hint saying how to find it (W5)', () => {
		const s = screen(at(started(), 2), 2)!;
		expect(s.numerals).toEqual({
			xl: { value: '—', unit: 'kg', dash: true },
			m: { value: '× 10', unit: 'reps' }
		});
		expect(s.hint).toBe('Find a weight that feels like 7 of 10. Tap it to set it.');
		expect(s.history).toBe(false);
	});

	it('names the set among the working sets after the first, its load from today’s top set', () => {
		// No last session: the hint says where the load comes from (12).
		const kit = structuredClone(KIT);
		kit.exercises[0]!.previous = null;
		const state = log(started(kit), 1, 1, set({ reps: 5, weight: 100 }));
		const s = screen(state, 1)!;
		expect(s).toMatchObject({
			first: false,
			name: 'Back squat',
			line: 'Back squat · set 2 of 4',
			dashes: ['done', 'now', 'todo', 'todo'],
			hint: 'From today’s top set',
			history: false
		});
		expect(s.numerals.m).toEqual({ value: '× 5', unit: 'reps' });
		expect(s.numerals.xl.dash).toBeUndefined();
	});

	it('reads last time over where the load comes from, which says more (12)', () => {
		const state = log(started(), 1, 1, set({ reps: 5, weight: 100 }));
		const s = screen(state, 1)!;
		// The back-off's load is still today's top set's; the hint is last week's set 2.
		expect(s.hint).toBe('Last week 85 kg × 5');
		expect(s.history).toBe(true);
	});

	it('reads the last week’s set at the same place, which opens the history, when nothing else says where the load comes from', () => {
		const kit = structuredClone(KIT);
		kit.exercises[1]!.previous = { date: '2026-10-30', sets: [set({ reps: 10, weight: 120 })] };
		const s = screen(at(started(kit), 2), 2)!;
		expect(s.hint).toBe('Effort 7 · last week 120 kg × 10');
		expect(s.history).toBe(true);
		expect(s.numerals.xl).toEqual({ value: '120', unit: 'kg' });
	});

	it('starts a superset member’s heading with its label, and a bodyweight set reads Bodyweight (W3)', () => {
		const s = screen(at(started(), 4), 4)!;
		expect(s.name).toBe('A1 Pull-up');
		expect(s.line).toBe('Exercise 4 of 5 · set 1 of 3');
		expect(s.numerals).toEqual({
			xl: { value: '6', unit: 'reps' },
			m: { value: 'Bodyweight', unit: null }
		});
		expect(s.hint).toBe('6–10 reps · no earlier sets');
	});

	it('draws a timed set as its time and Hold (W6, before the stopwatch)', () => {
		const s = screen(at(started(), 5), 5)!;
		expect(s.name).toBe('A2 Plank');
		expect(s.numerals).toEqual({
			xl: { value: '0:45', unit: null },
			m: { value: 'Hold', unit: null }
		});
		expect(s.plannedReps).toBeNull();
	});

	it('holds a timed set against its time, under the set’s count even on its first set (W6, 8.2)', () => {
		const first = screen(at(started(), 5), 5)!;
		// Its first set's line counts the exercises; the hold's counts the set (B4).
		expect(first.line).toBe('Exercise 5 of 5 · set 1 of 3');
		expect(first.hold).toEqual({ line: 'A2 Plank · set 1 of 3', target: 45 });
		// The next set is held against its own time, as its screen shows it.
		const next = screen(log(at(started(), 5), 5, 1, set({ seconds: 40 })), 5)!;
		expect(next.hold).toEqual({ line: 'A2 Plank · set 2 of 3', target: next.values.seconds });
		expect(next.hold!.target).toBeGreaterThan(0);
	});

	it('holds no set but a timed one, and not one this device could not save (W8)', () => {
		expect(screen(started(), 1)!.hold).toBeNull();
		expect(screen(at(started(), 4), 4)!.hold).toBeNull();
		const state = log(at(started(), 5), 5, 1, set({ seconds: 45 }));
		const id = viewOfState(state).slots[4]!.sets[0]!.id;
		const unsaved = screen(state, 5, { unsaved: { sets: new Set([id]), reason: 'quota' } })!;
		expect(unsaved).toMatchObject({ unsaved: true, setIndex: 1, hold: null });
	});

	it('shows no set once every planned set is done, and an extra set once asked for (W7)', () => {
		let state = started();
		for (const index of [1, 2, 3, 4]) state = log(state, 1, index, set({ reps: 5, weight: 100 }));
		expect(screen(state, 1)).toBeNull();
		const extra = screen(state, 1, { extra: true })!;
		expect(extra).toMatchObject({
			key: `1:${KIT.exercises[0]!.exercise.id}:5:extra`,
			line: 'Back squat · extra set',
			title: 'Set 5',
			dashes: ['done', 'done', 'done', 'done'],
			extra: true,
			planned: false,
			plannedReps: null
		});
		expect(extra.values.isExtra).toBe(true);
	});

	it('shows nothing for an ended exercise, extra set or not', () => {
		const view = viewOfState(started());
		const slot = { ...view.slots[0]!, state: 'skipped' as const };
		expect(setScreenOf(view, { slot })).toBeNull();
		expect(setScreenOf(view, { slot, extra: true })).toBeNull();
	});

	it('shows a set this device could not save, with its own values and one red line (W8)', () => {
		const state = log(started(), 1, 1, set({ reps: 5, weight: 100 }));
		const id = viewOfState(state).slots[0]!.sets[0]!.id;
		const s = screen(state, 1, { unsaved: { sets: new Set([id]), reason: 'quota' } })!;
		expect(s).toMatchObject({
			key: `1:${KIT.exercises[0]!.exercise.id}:1:unsaved`,
			setIndex: 1,
			line: 'Back squat · set 1 of 4',
			dashes: ['now', 'todo', 'todo', 'todo'],
			hint: 'This device is out of space, so that set wasn’t saved.',
			unsaved: true,
			planned: false,
			history: false
		});
		expect(s.numerals.xl).toEqual({ value: '100', unit: 'kg' });
		// Something else not saved: the set at hand, saying so.
		const other = screen(state, 1, { unsaved: { sets: new Set(['elsewhere']), reason: 'other' } })!;
		expect(other).toMatchObject({ setIndex: 2, unsaved: false });
	});

	it('offers neither Skip this set nor I got fewer reps for a set not saved, its log or its effort’s edit (W8)', () => {
		/** The store's entry for a change this device could not write (store.ts snapshotOf). */
		const failed = (m: Mutation, reason: 'quota' | 'storage') =>
			unsavedOf([{ entities: [entityKey(m)], reason }]);
		const fresh = started();
		const done = logSet(viewOfState(fresh), 1, 1, set({ reps: 5, weight: 100 }), AT).mutation;
		const state = applyMutation(strengthTable, fresh, done);
		const logged = viewOfState(state).slots[0]!.sets[0]!;
		// The set's own log not written; or the log written and the effort picked after it not.
		const edit = effortEdit(viewOfState(state), logged, 8, AT);
		const edited = applyMutation(strengthTable, state, edit);
		for (const [at, unsaved] of [
			[state, failed(done, 'storage')],
			[edited, failed(edit, 'quota')]
		] as const) {
			expect(unsaved?.sets).toEqual(new Set([logged.id]));
			const s = screen(at, 1, { unsaved })!;
			// Try again alone writes it: no second set.log under a new id at the same index.
			expect(s).toMatchObject({ setIndex: 1, unsaved: true, planned: false, plannedReps: null });
		}
	});

	it('keeps what N1 kept for this set only', () => {
		const first = screen(started(), 1)!;
		const kept = { key: first.key, values: { ...first.values, weight: 102.5 } };
		expect(screen(started(), 1, { kept })!.numerals.xl).toEqual({ value: '102.5', unit: 'kg' });
		const next = screen(log(started(), 1, 1, set({ reps: 5, weight: 100 })), 1, { kept })!;
		expect(next.values.weight).not.toBe(102.5);
	});

	it('says which exercise the slot became, after the label line (4.4)', () => {
		const view = viewOfState(started());
		const slot = { ...view.slots[1]!, state: 'swapped' as const };
		expect(setScreenOf(view, { slot })!.state).toBe(
			'Swapped for this session, instead of Leg press'
		);
	});
});

describe('a warm-up set (4.3)', () => {
	it('says only that warm-ups do not count, and its hint is no button to the history', () => {
		const kit = structuredClone(KIT);
		kit.exercises[0]!.sets[0]!.role = 'warm_up';
		// Last week's set is known (the history would open), but the words do not say it.
		expect(kit.exercises[0]!.previous).not.toBeNull();
		const s = screen(started(kit), 1)!;
		expect(s.line).toBe('Back squat · warm-up');
		expect(s.hint).toBe('Warm-ups don’t count toward records');
		expect(s.history).toBe(false);
	});
});

describe('exerciseStateOf (12)', () => {
	it('draws an exercise with no set at hand: its sets done or skipped, an open one to do', () => {
		let state = started();
		for (const index of [1, 2, 3]) state = log(state, 2, index, set({ reps: 10, weight: 100 }));
		const done = viewOfState(state).slots.find((s) => s.position === 2)!;
		expect(exerciseStateOf(done)).toEqual({
			dashes: ['done', 'done', 'done'],
			dashesName: 'Sets so far: 3 done',
			done: 3,
			planned: 3
		});
		const stopped = { ...done, state: 'stopped' as const, sets: done.sets.slice(0, 1) };
		expect(exerciseStateOf(stopped)).toEqual({
			dashes: ['done', 'todo', 'todo'],
			dashesName: 'Sets so far: 1 done, 2 to do',
			done: 1,
			planned: 3
		});
	});
});

describe('unsavedOf (W8)', () => {
	it('names the sets the changes not saved touch, and why; null when everything is saved', () => {
		expect(unsavedOf([])).toBeNull();
		expect(
			unsavedOf([
				{ entities: ['set:a', 'workout:w'], reason: 'storage' },
				{ entities: ['set:b'], reason: 'storage' }
			])
		).toEqual({ sets: new Set(['a', 'b']), reason: 'other' });
		expect(
			unsavedOf([
				{ entities: ['set:a'], reason: 'storage' },
				{ entities: ['exercise:x'], reason: 'quota' }
			])
		).toEqual({ sets: new Set(['a']), reason: 'quota' });
	});
});

describe('slotOnScreen (W8)', () => {
	it('is the device’s exercise, unless a set this device could not save waits elsewhere', () => {
		// A1's set moves the workout on to A2 (log.ts's partner goTo); the set was not saved.
		const state = log(at(started(), 4), 4, 1, set({ reps: 6 }));
		const moved = applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position: 5 });
		const view = viewOfState(moved);
		const id = view.slots.find((s) => s.position === 4)!.sets[0]!.id;
		expect(slotOnScreen(view)!.position).toBe(5);
		expect(slotOnScreen(view, { sets: new Set(['elsewhere']), reason: 'other' })!.position).toBe(5);
		// The set not saved takes the screen until it is saved, wherever the flow went.
		const unsaved = { sets: new Set([id]), reason: 'quota' as const };
		const slot = slotOnScreen(view, unsaved)!;
		expect(slot.position).toBe(4);
		expect(setScreenOf(view, { slot, unsaved })).toMatchObject({ unsaved: true, setIndex: 1 });
	});
});

describe('a set with no planned reps (N2)', () => {
	/** The leg press planned with no reps target at all. */
	function noReps() {
		const kit = structuredClone(KIT);
		for (const s of kit.exercises[1]!.sets) {
			s.repsMin = null;
			s.repsMax = null;
		}
		return at(started(kit), 2);
	}

	it('still draws the set, its reps a dash, and offers no I got fewer reps', () => {
		const s = screen(noReps(), 2)!;
		expect(s.numerals.m).toEqual({ value: '× —', unit: 'reps' });
		expect(s.plannedReps).toBeNull();
		expect(s.planned).toBe(true);
	});

	it('asks for its reps on Done once a weight is set, never logging the dash as 0', () => {
		const s = screen(noReps(), 2)!;
		expect(doneValues(s)).toEqual({ missing: 'load' });
		// The screen draws '× —': Done opens N1 at the reps, as it does at a weight not set.
		expect(doneValues({ ...s, values: { ...s.values, weight: 120 } })).toEqual({
			missing: 'amount'
		});
		// Given, 0 reps too (a number the owner set in N1, never the 0 its stepper draws for none),
		// the set logs them.
		const given = doneValues({ ...s, values: { ...s.values, weight: 120, reps: 0 } });
		expect(given).toEqual({ values: expect.objectContaining({ reps: 0, weight: 120, rpe: null }) });
	});
});

describe('doneValues (4.6)', () => {
	it('logs the set with no effort and no missed reps', () => {
		const s = screen(log(started(), 1, 1, set({ reps: 5, weight: 100 })), 1)!;
		const done = doneValues(s);
		expect(done).toEqual({
			values: { ...s.values, rpe: null, missedReps: 0 }
		});
	});

	it('asks for the weight of a weighted set with none, never logging 0 (D3)', () => {
		expect(doneValues(screen(at(started(), 2), 2)!)).toEqual({ missing: 'load' });
	});
});
