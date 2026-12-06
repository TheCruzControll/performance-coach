/**
 * The numbers onboarding's Running and Muay Thai questions ask: each row's range is the specifics
 * schema's (its ends pass, a step past either is refused on the row's own field), its suggestion is
 * inside it, it reads and sets the field it names in Profile's draft (the payload then carries
 * it), and its answer reads as Profile's row does. Its stepper keeps an answer Profile saved off
 * the row's step, and moves it by its own last place.
 */
import { describe, expect, it } from 'vitest';
import { SCHEMAS, validate } from '#lib/domain/profile/schemas.ts';
import { clampRound, committed, type StepperScale } from '#lib/ui/components/number-stepper.ts';
import {
	muayThaiDraft,
	runningDraft,
	specificsPayload,
	type SpecificsDraft
} from '#lib/ui/profile/specifics.ts';
import { MUAY_THAI_ROWS, runningRows, stepperFor, type NumberRow } from './number-rows';

const blank = (unit: 'km' | 'mi' = 'km'): SpecificsDraft => ({
	running: runningDraft(null, unit),
	muayThai: muayThaiDraft(null)
});

/** Every row, with the part of the draft it reads and sets. */
const rows = (unit: 'km' | 'mi') => [
	...runningRows(unit).map((row) => ({
		row: row as NumberRow<unknown>,
		part: (d: SpecificsDraft) => d.running as unknown
	})),
	...MUAY_THAI_ROWS.map((row) => ({
		row: row as NumberRow<unknown>,
		part: (d: SpecificsDraft) => d.muayThai as unknown
	}))
];

/** The draft with one row set to `n`, as the schema checks it: its errors by field. */
function check(row: NumberRow<unknown>, part: (d: SpecificsDraft) => unknown, n: number) {
	const draft = blank();
	row.set(part(draft), n);
	const result = validate(SCHEMAS.specifics, specificsPayload(draft));
	return result.ok ? {} : result.errors;
}

describe('the Running and Muay Thai rows', () => {
	it('ask Paper’s numbers in its order, with the three heart rates after the pace', () => {
		expect(runningRows('km').map((r) => r.label)).toEqual([
			'In a week',
			'Runs a week',
			'Longest run',
			'Easy pace',
			'Max heart rate',
			'Resting heart rate',
			'Threshold heart rate'
		]);
		expect(MUAY_THAI_ROWS.map((r) => r.label)).toEqual([
			'Sessions a week',
			'Sparring a week',
			'Fights so far'
		]);
	});

	it('give each row a test id of its own and a question of its own', () => {
		for (const unit of ['km', 'mi'] as const) {
			const all = rows(unit).map(({ row }) => row);
			expect(new Set(all.map((r) => r.id)).size).toBe(all.length);
			expect(new Set(all.map((r) => r.question)).size).toBe(all.length);
		}
		expect(runningRows('km').map((r) => r.question)).toEqual([
			'How far in a week?',
			'How many runs a week?',
			'Your longest run?',
			'Your easy pace?',
			'Your max heart rate?',
			'Your resting heart rate?',
			'Your threshold heart rate?'
		]);
		expect(MUAY_THAI_ROWS.map((r) => r.question)).toEqual([
			'How many sessions a week?',
			'How many sparring sessions a week?',
			'How many fights so far?'
		]);
	});

	it('range over what the schema takes: both ends pass, a step past either is refused on its field', () => {
		for (const { row, part } of rows('km')) {
			expect(check(row, part, row.min), `${row.id} at ${row.min}`).toEqual({});
			expect(check(row, part, row.max), `${row.id} at ${row.max}`).toEqual({});
			expect(Object.keys(check(row, part, row.min - row.step)), `${row.id} under`).toEqual([
				row.field
			]);
			expect(Object.keys(check(row, part, row.max + row.step)), `${row.id} over`).toEqual([
				row.field
			]);
		}
	});

	it('start an empty row’s stepper inside its range, on its step', () => {
		for (const unit of ['km', 'mi'] as const) {
			for (const { row } of rows(unit)) {
				expect(row.start, row.id).toBeGreaterThanOrEqual(row.min);
				expect(row.start, row.id).toBeLessThanOrEqual(row.max);
				expect((row.start - row.min) % row.step, row.id).toBe(0);
			}
		}
	});

	it('read and set the field each names, and the payload carries it', () => {
		for (const { row, part } of rows('km')) {
			const draft = blank();
			expect(row.get(part(draft)), row.id).toBeNull();
			row.set(part(draft), row.start);
			expect(row.get(part(draft)), row.id).toBe(row.start);
			const payload = specificsPayload(draft) as Record<string, unknown>;
			const [section, ...path] = row.field.split('.');
			const posted = path.reduce<unknown>(
				(at, key) => (at as Record<string, unknown>)[key],
				payload[section!]
			);
			expect(posted, row.id).toBe(row.start);
			row.set(part(draft), null);
			expect(row.get(part(draft)), row.id).toBeNull();
		}
	});

	it('keep the easy pace as Profile’s draft does, as a time a unit', () => {
		const pace = runningRows('km').find((r) => r.id === 'run-pace')!;
		const draft = blank();
		pace.set(draft.running!, 345);
		expect(draft.running!.easyPace).toBe('5:45');
		expect(pace.parse!('5.45')).toBe(345);
		expect(pace.parse!('5:45')).toBe(345);
		expect(pace.parse!('soon')).toBeNull();
		expect(pace.format!(345)).toBe('5:45');
	});

	it('answer as Profile’s rows do, in the running unit', () => {
		const answers = (unit: 'km' | 'mi') =>
			Object.fromEntries(
				rows(unit).map(({ row }) => [
					row.id,
					row.id === 'run-pace' ? row.answer(345) : row.answer(24)
				])
			);
		expect(answers('km')).toEqual({
			'run-week-distance': '24 km',
			'run-week-runs': '24',
			'run-longest': '24 km',
			'run-pace': '5:45 a km',
			'hr-max': '24 bpm',
			'hr-resting': '24 bpm',
			'hr-threshold': '24 bpm',
			'mt-sessions': '24',
			'mt-sparring': '24',
			'mt-fights': '24'
		});
		expect(answers('mi')['run-week-distance']).toBe('24 mi');
		expect(answers('mi')['run-pace']).toBe('5:45 a mile');
		expect(runningRows('km').find((r) => r.id === 'run-pace')!.unit).toBe('a km');
		// No fights is "None", as Profile's Fights so far says it.
		expect(MUAY_THAI_ROWS.find((r) => r.id === 'mt-fights')!.answer(0)).toBe('None');
		// A number Profile saved with decimals keeps them.
		expect(runningRows('km')[0]!.answer(24.5)).toBe('24.5 km');
	});
});

describe('stepperFor, the stepper a row opens', () => {
	/** NumberStepper's scale for a row's stepper (its places: `decimals`, else the step's own). */
	const scale = (row: NumberRow<unknown>, grid: ReturnType<typeof stepperFor>): StepperScale => ({
		min: row.min,
		max: row.max,
		step: grid.step,
		places: grid.decimals ?? String(grid.step).split('.')[1]?.length ?? 0
	});
	/** What the stepper makes of its number when it is stepped or typed over (clampRound). */
	const settle = (n: number, { step, decimals }: ReturnType<typeof stepperFor>) =>
		Number((Math.round(n / step) * step).toFixed(decimals ?? 0));
	const row = (id: string) => rows('km').find((r) => r.row.id === id)!.row;

	it('needs no help to keep an answer opened and left: the stepper stores nothing untouched', () => {
		// Since NumberStepper's commit rule (number-stepper.ts), a focus that types nothing stores
		// nothing, on the row's own step or stepperFor's: the answer is kept either way.
		const week = row('run-week-distance');
		for (const grid of [stepperFor(week, 24), stepperFor(week, 24.5)]) {
			expect(committed('24.5', false, () => scale(week, grid))).toBeNull();
		}
	});

	it('moves an answer off the row’s step by its own last place, and keeps one typed to it', () => {
		const week = row('run-week-distance');
		const fine = stepperFor(week, 24.5);
		const coarse = stepperFor(week, 24);
		// + and − from 24.5 km: a tenth each way, where the whole-km step would land unevenly.
		expect(clampRound(24.5 + fine.step, scale(week, fine))).toBe(24.6);
		expect(clampRound(24.5 - fine.step, scale(week, fine))).toBe(24.4);
		expect(clampRound(24.5 + coarse.step, scale(week, coarse))).toBe(26);
		// 24.7 typed over 24.5 is kept as typed; on the whole-km step it would be 25.
		expect(committed('24.7', true, () => scale(week, fine))).toBe(24.7);
		expect(committed('24.7', true, () => scale(week, coarse))).toBe(25);
	});

	it('steps as its row does with no answer, or one on the row’s step', () => {
		for (const { row: each } of rows('km')) {
			expect(stepperFor(each, null), each.id).toEqual({ step: each.step, decimals: each.decimals });
			const on = each.start;
			expect(stepperFor(each, on), each.id).toEqual({ step: each.step, decimals: each.decimals });
		}
		expect(stepperFor(row('run-pace'), 345)).toEqual({ step: 5, decimals: undefined });
	});

	it('keeps an answer Profile saved off the row’s step, stepping by its own last place', () => {
		const week = row('run-week-distance');
		const pace = row('run-pace');
		expect(stepperFor(week, 24.5)).toEqual({ step: 0.1, decimals: 1 });
		expect(stepperFor(pace, 347)).toEqual({ step: 1, decimals: 0 });
		// On its own last place the answer is on the grid: typed back over itself, it stays.
		expect(settle(24.5, stepperFor(week, 24.5))).toBe(24.5);
		expect(settle(347, stepperFor(pace, 347))).toBe(347);
		// The row's own step would round it once typed over: 24.5 km to 25 (the half rounds up),
		// 5:47 to 5:45.
		expect(settle(24.5, stepperFor(week, 24))).toBe(25);
		expect(settle(347, stepperFor(pace, 345))).toBe(345);
		// − and + move it evenly, from where it is.
		const fine = stepperFor(week, 24.5);
		expect(settle(24.5 + fine.step, fine)).toBe(24.6);
		expect(settle(24.5 - fine.step, fine)).toBe(24.4);
	});
});
