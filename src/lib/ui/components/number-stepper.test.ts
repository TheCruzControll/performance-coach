/**
 * NumberStepper's numbers: a value changes only when the owner changes it. A value stored off the
 * field's step (the planner's 72.5 % load on a 1 % step, a 5:47 pace on a 5 s step, 24.5 km on a
 * whole one) is shown as it is, kept when focus passes through the field with nothing typed, and
 * stepped from where it is; a number typed is stored on the step.
 */
import { describe, expect, it } from 'vitest';
import { parseDuration } from '#lib/domain/units.ts';
import {
	clampRound,
	committed,
	drafted,
	movedTo,
	readTyped,
	shownNumber,
	type StepperScale
} from './number-stepper.ts';

const WHOLE: StepperScale = { min: 0, max: 9999, step: 1, places: 0 };
/** AdjustSheet's % of 1RM: the fraction, on a 1 % step, shown and typed as a percent. */
const PERCENT: StepperScale = { min: 0.01, max: 9999, step: 0.01, places: 2 };
const percent = (text: string) => Number(text.replace(',', '.')) / 100;
/** A pace in seconds a km on a 5 s step, typed as m:ss. */
const PACE: StepperScale = { min: 120, max: 9999, step: 5, places: 0 };
const LOAD: StepperScale = { min: 0, max: 1000, step: 2.5, places: 1 };

describe('committed: what leaving the field stores', () => {
	it('stores nothing when the text is still what focus put there', () => {
		expect(committed('24.5', '24.5', WHOLE)).toBeNull();
		expect(committed('72.5', '72.5', PERCENT, percent)).toBeNull();
		expect(committed('5:47', '5:47', PACE, parseDuration)).toBeNull();
		expect(committed('1609', '1609', { ...WHOLE, step: 100 })).toBeNull();
	});

	it('stores a changed text as its number on the step, inside the bounds', () => {
		expect(committed('21.3', '24.5', WHOLE)).toBe(21);
		expect(committed('21,6', '24.5', WHOLE)).toBe(22);
		expect(committed('73', '72.5', PERCENT, percent)).toBe(0.73);
		expect(committed('72.4', '72.5', PERCENT, percent)).toBe(0.72);
		expect(committed('5:48', '5:47', PACE, parseDuration)).toBe(350);
		expect(committed('103.4', '102.5', LOAD)).toBe(102.5);
		expect(committed('1200', '102.5', LOAD)).toBe(1000);
		expect(committed('1:30', '5:47', PACE, parseDuration)).toBe(120);
	});

	it('stores nothing for a text typed and put back, and drafts the value as it is meanwhile', () => {
		const shown = '24.5';
		expect(['24', '24.', '24.5'].map((text) => drafted(text, shown, 24.5, WHOLE))).toEqual([
			24, 24, 24.5
		]);
		expect(committed('24.5', shown, WHOLE)).toBeNull();
		expect(drafted('72.5', '72.5', 0.725, PERCENT, percent)).toBe(0.725);
	});

	it('stores nothing for a blank or unreadable text', () => {
		for (const text of ['', '   ', 'abc', '1..2'])
			expect(committed(text, '24.5', WHOLE)).toBeNull();
		expect(committed('5:4x', '5:47', PACE, parseDuration)).toBeNull();
		expect(committed('', '5:47', PACE, parseDuration)).toBeNull();
		expect(drafted('abc', '24.5', 24.5, WHOLE)).toBeNull();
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

describe('movedTo: where −, +, the keys and a hold land', () => {
	it('moves a value on the step by the step, as before', () => {
		expect(movedTo(105, 102.5, LOAD)).toBe(105);
		expect(movedTo(0.73 + 0.01, 0.73, PERCENT)).toBe(0.74);
		expect(movedTo(0.7 - 0.1, 0.7, { ...PERCENT, step: 0.1, places: 1 })).toBe(0.6);
		expect(movedTo(102.5 + 10, 102.5, LOAD)).toBe(112.5);
		expect(clampRound(0.73 + 0.01, PERCENT)).toBe(0.74);
	});

	it('moves a value off the step to the step it reaches, never past it', () => {
		// 72.5 % by 1 %: 73 % up and 72 % down, where it went to 74 % and 72 %.
		expect(movedTo(0.725 + 0.01, 0.725, PERCENT)).toBe(0.73);
		expect(movedTo(0.725 - 0.01, 0.725, PERCENT)).toBe(0.72);
		// 5:47 by 5 s: 5:50 and 5:45, where down went to 5:40.
		expect(movedTo(347 + 5, 347, PACE)).toBe(350);
		expect(movedTo(347 - 5, 347, PACE)).toBe(345);
		// 1609 m by 100 m, and 24.5 km by 1 km (where up went to 26).
		expect(movedTo(1609 + 100, 1609, { ...WHOLE, step: 100 })).toBe(1700);
		expect(movedTo(1609 - 100, 1609, { ...WHOLE, step: 100 })).toBe(1600);
		expect(movedTo(24.5 + 1, 24.5, WHOLE)).toBe(25);
		expect(movedTo(24.5 - 1, 24.5, WHOLE)).toBe(24);
		// A Page key's bigger step lands on the step too, no further than it.
		expect(movedTo(347 + 50, 347, PACE)).toBe(395);
		expect(movedTo(347 - 50, 347, PACE)).toBe(300);
		expect(movedTo(0.725 + 0.05, 0.725, PERCENT)).toBe(0.77);
		expect(movedTo(0.725 - 0.05, 0.725, PERCENT)).toBe(0.68);
	});

	it('repeats from there by the step, as a hold does', () => {
		const seen: number[] = [];
		let value = 347;
		for (let i = 0; i < 3; i += 1) {
			value = movedTo(value + 5, value, PACE);
			seen.push(value);
		}
		expect(seen).toEqual([350, 355, 360]);
	});

	it('goes to the bounds for Home and End, and stops at them', () => {
		expect(movedTo(PACE.min, 347, PACE)).toBe(120);
		expect(movedTo(LOAD.max, 101.25, LOAD)).toBe(1000);
		expect(movedTo(999 + 2.5, 999, LOAD)).toBe(1000);
		expect(movedTo(0.01 - 0.01, 0.01, PERCENT)).toBe(0.01);
		// A bar of 13 kg under a 2.5 kg step: Home and a step down both reach it.
		const plates = { ...LOAD, min: 13 };
		expect(movedTo(13, 40, plates)).toBe(13);
		expect(movedTo(15 - 2.5, 15, plates)).toBe(13);
	});
});

describe('shownNumber: the value as the field shows it', () => {
	it('shows a value on the step to the step’s places, without float noise', () => {
		expect(shownNumber(102.5, 1)).toBe('102.5');
		expect(shownNumber(100, 1)).toBe('100');
		expect(shownNumber(5, 0)).toBe('5');
		expect(shownNumber(0.1 + 0.2, 1)).toBe('0.3');
		expect(shownNumber(0.1 + 0.2, 2)).toBe('0.3');
	});

	it('shows a value stored off the step as it is, not rounded to the step', () => {
		expect(shownNumber(24.5, 0)).toBe('24.5');
		expect(shownNumber(0.725, 2)).toBe('0.725');
		expect(shownNumber(102.25, 1)).toBe('102.25');
		expect(shownNumber(21.0975, 2)).toBe('21.0975');
		expect(shownNumber(1.609, 2)).toBe('1.609');
	});

	it('shows a conversion’s long tail to the step’s places', () => {
		// 5000 m in miles.
		expect(shownNumber(5000 / 1609.344, 2)).toBe('3.11');
	});
});
