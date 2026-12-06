import { describe, expect, it } from 'vitest';
import type { PlannedSet } from '#lib/domain/workout/selectors.ts';
import type { KitSet, LoggedSet } from '#lib/domain/workout/index.ts';
import { workoutDayKits } from '../../../../tests/fixtures/workout-day';
import { doneText, setRows, targetText } from './set-words';

const KIT = workoutDayKits({ date: '2026-11-06' }).strength;
const [SQUAT, , , PULL_UP, PLANK] = KIT.exercises.map((e) => e.sets) as KitSet[][];
const [TOP, BACK_OFF] = SQUAT!;

const logged = (over: Partial<LoggedSet & { isSkipped: boolean }> = {}) => ({
	id: `set-${Math.random()}`,
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg' as const,
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false,
	isSkipped: false,
	...over
});

type Logged = ReturnType<typeof logged>;
const row = (setIndex: number, planned: KitSet | null, done: Logged | null = null) =>
	({ setIndex, planned, logged: done }) as unknown as PlannedSet;

describe('targetText', () => {
	it('names the amount, a computed load (≈ when estimated) and the RPE', () => {
		expect(targetText(TOP!)).toBe('5 reps · RPE 7');
		expect(targetText(BACK_OFF!)).toBe('5 reps · ≈ 97.5 kg');
		expect(targetText(PULL_UP![0]!)).toBe('6–10 reps · RPE 8');
		expect(targetText(PLANK![0]!)).toBe('0:45 · RPE 7');
		expect(
			targetText({ ...BACK_OFF!, prescribedWeight: { value: 225, unit: 'lb', basis: 'absolute' } })
		).toBe('5 reps · 225 lb');
	});
});

describe('doneText', () => {
	it('reads each load type and measure as it was done', () => {
		expect(doneText(logged())).toBe('100 kg × 5 reps · RPE 8');
		expect(doneText(logged({ weight: null, reps: 8, rpe: null }))).toBe('8 reps');
		expect(doneText(logged({ weight: null, assistance: 20, rpe: null }))).toBe(
			'5 reps · 20 kg assist'
		);
		expect(doneText(logged({ weight: null, reps: null, seconds: 45, rpe: null }))).toBe('0:45');
		expect(doneText(logged({ weight: 227.5, unit: 'lb' }))).toBe('227.5 lb × 5 reps · RPE 8');
	});
});

describe('setRows', () => {
	it('marks the first planned set with nothing logged as current, the rest to do', () => {
		const rows = setRows([row(1, TOP!, logged()), row(2, BACK_OFF!), row(3, BACK_OFF!)]);
		expect(rows.map((r) => [r.setIndex, r.state, r.text])).toEqual([
			[1, 'done', '100 kg × 5 reps · RPE 8'],
			[2, 'current', '5 reps · ≈ 97.5 kg'],
			[3, 'todo', '5 reps · ≈ 97.5 kg']
		]);
	});

	it('names skipped, extra and missed sets', () => {
		const rows = setRows([
			row(1, TOP!, logged({ isSkipped: true })),
			row(2, BACK_OFF!, logged({ reps: 3, missedReps: 2 })),
			row(3, BACK_OFF!),
			row(4, BACK_OFF!),
			row(5, null, logged({ isExtra: true }))
		]);
		expect(rows.map((r) => r.state)).toEqual(['skipped', 'missed', 'current', 'todo', 'extra']);
		expect(rows.map((r) => r.word)).toEqual(['Skipped', '2 missed', 'Now', 'To do', 'Extra set']);
		// A skipped set keeps what it asked for.
		expect(rows[0]!.text).toBe('5 reps · RPE 7');
	});

	it('has no current set once the exercise has ended, or when every set is done', () => {
		expect(setRows([row(1, TOP!), row(2, BACK_OFF!)], true).map((r) => r.state)).toEqual([
			'todo',
			'todo'
		]);
		expect(setRows([row(1, TOP!, logged())]).map((r) => r.state)).toEqual(['done']);
	});
});
