/**
 * NumberStepper's numbers. Leaving the field stores nothing unless the owner edited its text since
 * focus, so a value stored off the field's step (24.5 km on a whole-km step, a 72.5 % load on a
 * 1 % step, a 5:47 pace on a 5 s step) survives a focus that types nothing. Anything typed is
 * stored on the step as before, even when it is typed back to what focus showed.
 */
import { describe, expect, it } from 'vitest';
import { parseDuration } from '#lib/domain/units.ts';
import { clampRound, committed, readTyped, type StepperScale } from './number-stepper.ts';

const WHOLE: StepperScale = { min: 0, max: 9999, step: 1, places: 0 };
const whole = () => WHOLE;
/** AdjustSheet's % of 1RM: the fraction, on a 1 % step, shown and typed as a percent. */
const PERCENT: StepperScale = { min: 0.01, max: 9999, step: 0.01, places: 2 };
const percent = (text: string) => Number(text.replace(',', '.')) / 100;
/** A pace in seconds a km on a 5 s step, typed as m:ss. */
const PACE: StepperScale = { min: 120, max: 9999, step: 5, places: 0 };
const LOAD: StepperScale = { min: 0, max: 1000, step: 2.5, places: 1 };
/** An other session's duration, whose drafts the page writes straight back into the value. */
const MINUTES: StepperScale = { min: 1, max: 600, step: 1, places: 0 };

describe('committed: what leaving the field stores', () => {
	it('stores nothing when the owner has not edited the text since focus', () => {
		// 24.5 km on a whole-km step shows as 25; focus and blur keep 24.5.
		expect(committed('25', false, whole)).toBeNull();
		expect(committed('72.5', false, () => PERCENT, percent)).toBeNull();
		expect(committed('5:47', false, () => PACE, parseDuration)).toBeNull();
		expect(committed('1609', false, () => ({ ...WHOLE, step: 100 }))).toBeNull();
	});

	it('stores an edited text as its number on the step, inside the bounds', () => {
		expect(committed('21.3', true, whole)).toBe(21);
		expect(committed('21,6', true, whole)).toBe(22);
		expect(committed('73', true, () => PERCENT, percent)).toBe(0.73);
		expect(committed('72.4', true, () => PERCENT, percent)).toBe(0.72);
		expect(committed('5:48', true, () => PACE, parseDuration)).toBe(350);
		expect(committed('103.4', true, () => LOAD)).toBe(102.5);
		expect(committed('1200', true, () => LOAD)).toBe(1000);
		expect(committed('1:30', true, () => PACE, parseDuration)).toBe(120);
	});

	it('stores digits typed back to what focus showed, as before', () => {
		// 24.5 km shows as 25: 2 then 5 typed over it store 25.
		expect(committed('25', true, whole)).toBe(25);
		// Duration 47, with 4 then 7 typed over it: each draft is written back into the value (4,
		// then 47), so the value changed while the field had focus; leaving stores 47.
		const drafts = ['4', '47'].map((text) => clampRound(readTyped(text) ?? NaN, MINUTES));
		expect(drafts).toEqual([4, 47]);
		expect(committed('47', true, () => MINUTES)).toBe(47);
	});

	it('stores nothing for a blank or unreadable text', () => {
		for (const text of ['', '   ', 'abc', '1..2']) expect(committed(text, true, whole)).toBeNull();
		expect(committed('5:4x', true, () => PACE, parseDuration)).toBeNull();
		expect(committed('', true, () => PACE, parseDuration)).toBeNull();
	});

	it('reads the step after parse, which can change it', () => {
		// MetricField: whole steps until a fraction is typed, tenths from then on.
		let tenths = false;
		const parse = (text: string) => {
			const n = Number(text);
			if (!Number.isInteger(n)) tenths = true;
			return n;
		};
		const scale = () => ({ ...WHOLE, step: tenths ? 0.1 : 1, places: tenths ? 1 : 0 });
		expect(committed('120.5', true, scale, parse)).toBe(120.5);
	});
});

describe('readTyped', () => {
	it('reads a comma as a decimal point, and blank or non-numbers as nothing', () => {
		expect(readTyped('82,5')).toBe(82.5);
		expect(readTyped(' 7 ')).toBe(7);
		expect(readTyped('')).toBeNull();
		expect(readTyped('Infinity')).toBeNull();
		expect(readTyped('1:30', parseDuration)).toBe(90);
		expect(readTyped('90 s', parseDuration)).toBeNull();
	});
});

describe('clampRound: where a number lands on the step', () => {
	it('moves a value on the step by the step, inside the bounds', () => {
		expect(clampRound(102.5 + 2.5, LOAD)).toBe(105);
		expect(clampRound(0.73 + 0.01, PERCENT)).toBe(0.74);
		expect(clampRound(999 + 2.5, LOAD)).toBe(1000);
		expect(clampRound(0.01 - 0.01, PERCENT)).toBe(0.01);
		// A bar of 13 kg under a 2.5 kg step: a step down from 15 stops at it.
		expect(clampRound(15 - 2.5, { ...LOAD, min: 13 })).toBe(13);
	});

	it('rounds a move from a value off the step to the nearest step', () => {
		// 24.5 km up by 1 km is 25.5, on the step 26; down is 23.5, on the step 24.
		expect(clampRound(24.5 + 1, WHOLE)).toBe(26);
		expect(clampRound(24.5 - 1, WHOLE)).toBe(24);
	});
});
