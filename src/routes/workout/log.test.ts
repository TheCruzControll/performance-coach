import { describe, expect, it } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import type { LoggedSet, Mutation, WorkoutView } from '#lib/domain/workout/index.ts';
import { createMutation } from '#lib/domain/workout/mutations.ts';
import { applyLocal, applyMutation, replay, viewOf } from '#lib/domain/workout/project.ts';
import type { WorkoutState } from '#lib/domain/workout/project.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import { DEFAULT_REST_SECONDS } from '#lib/domain/workout/timers.ts';
import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
import { effortEdit, logSet, skipSet, type RestOptions } from './log.ts';

const KIT = workoutDayKits({ date: '2026-11-06' }).strength;
const W = '00000000-0000-4000-8000-0000000000f1';
const AT = '2026-11-06T18:00:00.000Z';

const reps = (n: number, weight: number | null = null): LoggedSet => ({
	reps: n,
	seconds: null,
	metres: null,
	weight,
	assistance: null,
	unit: 'kg',
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
});
const seconds = (n: number): LoggedSet => ({ ...reps(0), reps: null, seconds: n, rpe: null });

function started(): WorkoutState {
	const start = createMutation('workout.start', {
		workoutId: W,
		entityId: W,
		at: AT,
		payload: {
			kind: 'strength',
			title: KIT.title,
			sessionType: KIT.sessionType,
			discipline: KIT.discipline,
			plannedSessionId: KIT.plannedSessionId,
			plannedLineage: KIT.plannedLineage,
			programId: KIT.programId
		}
	});
	return replay(strengthTable, { workoutId: W, kit: KIT, canonical: null, pending: [start] });
}

/** Logs through logSet and applies what it dispatches, as the store does. */
function log(
	state: WorkoutState,
	position: number,
	setIndex: number,
	values: LoggedSet,
	rest: RestOptions | null = null
) {
	const view = viewOf(strengthTable, state)!;
	const done = logSet(view, position, setIndex, values, AT, rest);
	let next = applyMutation(strengthTable, state, done.mutation);
	for (const action of done.followUps) next = applyLocal(strengthTable, next, action);
	return { done, state: next, view: viewOf(strengthTable, next) as WorkoutView };
}

const goTo = (position: number) => ({ workoutId: W, position, type: 'goTo' });

describe('logSet', () => {
	it('sends a set.log under its own client id, where the set sits, with its values', () => {
		const { done } = log(started(), 1, 1, reps(5, 100));
		const m = done.mutation as Extract<Mutation, { type: 'set.log' }>;
		expect(m.type).toBe('set.log');
		expect(m.id).toBe(m.entityId);
		expect(m).toMatchObject({ workoutId: W, at: AT, v: 1 });
		expect(m.payload).toEqual({
			position: 1,
			plannedLineage: KIT.exercises[0]!.plannedLineage,
			setIndex: 1,
			exerciseId: KIT.exercises[0]!.exercise.id,
			...reps(5, 100)
		});
	});

	it('stays on a straight exercise until its last set, then moves on to the next (v2/10, 4.6)', () => {
		let state = started();
		for (const setIndex of [1, 2, 3]) {
			const step = log(state, 1, setIndex, reps(5, 100));
			expect(step.done.followUps).toEqual([]);
			state = step.state;
		}
		// The squat's planned sets are done: the leg press is the next screen, no list in between.
		const last = log(state, 1, 4, reps(5, 100));
		expect(last.done.followUps).toEqual([goTo(2)]);
		expect(last.view.device.position).toBe(2);
	});

	it('moves on from where the set was logged, whatever exercise is on screen', () => {
		let state = started();
		for (const setIndex of [1, 2, 3]) state = log(state, 1, setIndex, reps(5, 100)).state;
		state = applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position: 3 });
		expect(log(state, 1, 4, reps(5, 100)).done.followUps).toEqual([goTo(2)]);
	});

	it('never moves on after an extra set', () => {
		let state = started();
		for (const setIndex of [1, 2, 3, 4]) state = log(state, 1, setIndex, reps(5, 100)).state;
		state = applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position: 1 });
		const extra = log(state, 1, 5, { ...reps(5, 100), isExtra: true });
		expect(extra.done.followUps).toEqual([]);
		expect(extra.view.device.position).toBe(1);
	});

	/** Every planned set logged but the plank's last, the plank current. */
	function allButTheLast(): WorkoutState {
		let state = started();
		for (const slot of viewOf(strengthTable, state)!.slots) {
			const planned = slot.kit!.sets.length;
			for (let setIndex = 1; setIndex <= planned; setIndex += 1) {
				if (slot.position === 5 && setIndex === planned) continue;
				const values = slot.position === 5 ? seconds(45) : reps(5);
				state = log(state, slot.position, setIndex, values).state;
			}
		}
		return applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position: 5 });
	}

	it('alternates a superset: A1 set 1 → A2, A2 set 1 → A1 set 2', () => {
		let state = applyLocal(strengthTable, started(), { type: 'goTo', workoutId: W, position: 4 });
		const a1 = log(state, 4, 1, reps(8));
		expect(a1.done.followUps).toEqual([goTo(5)]);
		expect(a1.view.device.position).toBe(5);
		state = a1.state;
		const a2 = log(state, 5, 1, seconds(45));
		expect(a2.done.followUps).toEqual([goTo(4)]);
		expect(a2.view.device.position).toBe(4);
		expect(a2.view.slots[3]!.sets.map((s) => s.setIndex)).toEqual([1]);
	});

	describe('the rest a completed set starts', () => {
		const AUTO: RestOptions = { autoStart: true, defaults: DEFAULT_REST_SECONDS };
		const restStart = (ms: number) => ({
			workoutId: W,
			type: 'rest.start',
			at: Date.parse(AT),
			durationMs: ms
		});

		it('starts the prescribed rest after a straight set, at the set’s instant', () => {
			// The leg press prescribes 2:00 a set.
			const { done, view } = log(started(), 2, 1, reps(10, 120), AUTO);
			expect(done.followUps).toEqual([restStart(120_000)]);
			expect(view.device.rest).toEqual({
				startedAt: Date.parse(AT),
				durationMs: 120_000,
				pausedAt: null,
				addedMs: 0
			});
		});

		it('in a superset, none inside a round; the round’s 1:30 after its last member', () => {
			const state = applyLocal(strengthTable, started(), {
				type: 'goTo',
				workoutId: W,
				position: 4
			});
			const a1 = log(state, 4, 1, reps(8), AUTO);
			expect(a1.done.followUps).toEqual([goTo(5)]);
			expect(a1.view.device.rest).toBeNull();
			const a2 = log(a1.state, 5, 1, seconds(45), AUTO);
			expect(a2.done.followUps).toEqual([goTo(4), restStart(90_000)]);
			expect(a2.view.device.position).toBe(4);
			expect(a2.view.device.rest?.durationMs).toBe(90_000);
		});

		it('starts none when the device’s settings leave the rest to the owner, or without them', () => {
			const off = log(started(), 2, 1, reps(10, 120), { ...AUTO, autoStart: false });
			expect(off.done.followUps).toEqual([]);
			expect(off.view.device.rest).toBeNull();
			expect(log(started(), 2, 1, reps(10, 120)).done.followUps).toEqual([]);
		});

		it('after an exercise’s last set: the move to the next exercise, then its rest', () => {
			let state = started();
			for (const setIndex of [1, 2, 3]) state = log(state, 1, setIndex, reps(5, 100)).state;
			const { done, view } = log(state, 1, 4, reps(5, 100), AUTO);
			expect(done.followUps).toEqual([goTo(2), restStart(180_000)]);
			expect(view.device.position).toBe(2);
			expect(view.device.rest?.durationMs).toBe(180_000);
		});

		it('none after the workout’s last set, and no move: nothing is left to rest for', () => {
			const { done, view } = log(allButTheLast(), 5, 3, seconds(45), AUTO);
			expect(done.followUps).toEqual([]);
			expect(view.device.rest).toBeNull();
			expect(view.device.position).toBe(5);
		});

		it('falls back to the device’s rest for the class when the prescription names none', () => {
			const kit = structuredClone(KIT);
			for (const set of kit.exercises[1]!.sets) set.restSeconds = null;
			const state = { ...started(), kit };
			const { done } = log(state, 2, 1, reps(10, 120), {
				autoStart: true,
				defaults: { ...DEFAULT_REST_SECONDS, [kit.exercises[1]!.exercise.restClass]: 75 }
			});
			expect(done.followUps).toEqual([restStart(75_000)]);
		});
	});

	it('refuses a position with no exercise', () => {
		expect(() => logSet(viewOf(strengthTable, started())!, 9, 1, reps(5), AT)).toThrow(RangeError);
	});
});

describe('skipSet', () => {
	/** Skips through skipSet and applies what it dispatches, as the store does. */
	function skip(state: WorkoutState, position: number, setIndex: number) {
		const done = skipSet(viewOf(strengthTable, state)!, position, setIndex, 'kg', AT);
		let next = applyMutation(strengthTable, state, done.mutation);
		for (const action of done.followUps) next = applyLocal(strengthTable, next, action);
		return { done, state: next, view: viewOf(strengthTable, next) as WorkoutView };
	}

	it('sends a set.skip under its own client id, where the set sits, in the unit', () => {
		const { done, view } = skip(started(), 2, 1);
		const m = done.mutation as Extract<Mutation, { type: 'set.skip' }>;
		expect(m.type).toBe('set.skip');
		expect(m.id).toBe(m.entityId);
		expect(m.payload).toEqual({
			position: 2,
			plannedLineage: KIT.exercises[1]!.plannedLineage,
			setIndex: 1,
			exerciseId: KIT.exercises[1]!.exercise.id,
			unit: 'kg'
		});
		expect(done.followUps).toEqual([]);
		expect(view.slots[1]!.sets).toMatchObject([{ setIndex: 1, isSkipped: true, reps: null }]);
	});

	it('advances a superset like a logged set: A1 set 1 skipped → A2', () => {
		const state = applyLocal(strengthTable, started(), { type: 'goTo', workoutId: W, position: 4 });
		const a1 = skip(state, 4, 1);
		expect(a1.done.followUps).toEqual([goTo(5)]);
		expect(a1.view.device.position).toBe(5);
	});

	it('moves on like a logged set once the exercise’s last set is skipped', () => {
		let state = started();
		for (const setIndex of [1, 2]) state = skip(state, 2, setIndex).state;
		state = applyLocal(strengthTable, state, { type: 'goTo', workoutId: W, position: 2 });
		const last = skip(state, 2, 3);
		expect(last.done.followUps).toEqual([goTo(3)]);
		expect(last.view.device.position).toBe(3);
	});
});

describe('effortEdit', () => {
	const SET = '00000000-0000-4000-8000-0000000000a1';
	/** The logged set as the view holds it: its place, its values and its client id. */
	const loggedSet = (values: Partial<CanonicalSet> = {}): CanonicalSet => ({
		position: 1,
		plannedLineage: KIT.exercises[0]!.plannedLineage,
		setIndex: 1,
		exerciseId: KIT.exercises[0]!.exercise.id,
		...reps(5, 100),
		id: SET,
		isSkipped: false,
		e1rmKg: null,
		performedAt: AT,
		deletedAt: null,
		...values
	});
	const view = () => viewOf(strengthTable, started()) as WorkoutView;

	it('sends a set.edit of the set, addressed to its client id, carrying the effort', () => {
		const m = effortEdit(view(), loggedSet(), 8, AT);
		expect(m.type).toBe('set.edit');
		expect(m.entityId).toBe(SET);
		expect(m.id).not.toBe(SET);
		expect(m).toMatchObject({ workoutId: W, at: AT, v: 1 });
		expect(m.payload).toEqual({
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: 8,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		});
	});

	it('keeps the values SetEditor keeps, the edited weight and missed reps included', () => {
		const edited = loggedSet({ weight: 102.5, missedReps: 2, isWarmup: true });
		const m = effortEdit(view(), edited, 9.5, AT);
		expect(m.payload).toEqual({
			reps: 5,
			seconds: null,
			metres: null,
			weight: 102.5,
			assistance: null,
			unit: 'kg',
			rpe: 9.5,
			missedReps: 2,
			isWarmup: true,
			isExtra: false
		});
	});

	it('clears the effort with null, and a set already rated changes only its rpe', () => {
		const rated = loggedSet({ rpe: 7 });
		expect(effortEdit(view(), rated, null, AT).payload).toMatchObject({ rpe: null, weight: 100 });
		expect(effortEdit(view(), rated, 10, AT).payload).toEqual({
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: 10,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		});
	});
});
