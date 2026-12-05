import { describe, expect, it } from 'vitest';
import { DISTANCE_UNITS, WEIGHT_UNITS } from '#lib/domain/profile/catalog.ts';
import { SCHEMAS, validate } from '#lib/domain/profile/schemas.ts';
import { pairOf, UNIT_PAIRS, unitsLine, unitsOf } from './units';

/** Every choice Profile → Name and units' two lists allow: one weight unit, one distance unit. */
const CHOICES = WEIGHT_UNITS.flatMap((weightUnit) =>
	DISTANCE_UNITS.map((distanceUnit) => ({ weightUnit, distanceUnit }))
);

describe('the units sheet’s pairs', () => {
	it('are four sentences, in the sheet’s order', () => {
		expect(UNIT_PAIRS.map((p) => p.label)).toEqual([
			'Kilograms and kilometres',
			'Pounds and miles',
			'Kilograms and miles',
			'Pounds and kilometres'
		]);
	});

	it('each have a radio value of their own (the list is keyed by it)', () => {
		const values = UNIT_PAIRS.map((p) => p.value);
		expect(new Set(values).size).toBe(values.length);
	});

	it('cover every choice of Profile’s two lists, each once', () => {
		expect(CHOICES.map(pairOf).sort()).toEqual(UNIT_PAIRS.map((p) => p.value).sort());
	});

	it('set the same two values Profile’s lists set for the same choice', () => {
		for (const units of CHOICES) {
			expect(unitsOf(pairOf(units)), pairOf(units)).toEqual(units);
		}
		expect(unitsOf('lb-km')).toEqual({ weightUnit: 'lb', distanceUnit: 'km' });
	});

	it('save as a basics section, the units exactly as picked', () => {
		for (const { value } of UNIT_PAIRS) {
			const draft = { name: 'Niko', ...unitsOf(value) };
			expect(validate(SCHEMAS.basics, draft), value).toEqual({ ok: true, data: draft });
		}
	});
});

describe('unitsLine', () => {
	it('says the units in words, kilograms and kilometres by default', () => {
		expect(unitsLine({ weightUnit: 'kg', distanceUnit: 'km' })).toBe(
			'I’ll use kilograms and kilometres'
		);
		expect(unitsLine({ weightUnit: 'lb', distanceUnit: 'mi' })).toBe('I’ll use pounds and miles');
		expect(unitsLine({ weightUnit: 'kg', distanceUnit: 'mi' })).toBe(
			'I’ll use kilograms and miles'
		);
		expect(unitsLine({ weightUnit: 'lb', distanceUnit: 'km' })).toBe(
			'I’ll use pounds and kilometres'
		);
	});
});
