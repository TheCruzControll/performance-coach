import { describe, expect, it } from 'vitest';
import { valuesOf } from './set-values.ts';

describe('valuesOf (F5)', () => {
	it('picks the ten values a set edit carries, and no identity or place', () => {
		const set = {
			id: 'a1',
			position: 1,
			plannedLineage: null,
			setIndex: 2,
			exerciseId: 'squat',
			isSkipped: false,
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg' as const,
			rpe: 8,
			missedReps: 0,
			isWarmup: false,
			isExtra: true
		};
		expect(valuesOf(set)).toEqual({
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: 8,
			missedReps: 0,
			isWarmup: false,
			isExtra: true
		});
	});
});
