import { describe, expect, it } from 'vitest';
import { LOAD_TYPES, MEASURES } from '#lib/domain/training/vocabulary.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { SET_SCREENS, setsSoFar } from './workout-fixture';

describe('/design → Workout fixtures', () => {
	it('gives the set screen every measure and every load type, with the fields each records', () => {
		const screens = Object.values(SET_SCREENS).map((s) => s.screen);
		const amounts = new Set(screens.map((s) => s.fields.amount));
		const loads = new Set(screens.map((s) => s.fields.load));
		expect(amounts).toEqual(new Set(MEASURES.map((m) => setFields(m, 'none').amount)));
		expect(loads).toEqual(
			new Set(LOAD_TYPES.filter((t) => t !== 'none').map((t) => setFields('reps', t).load))
		);
		// Each prefill carries a value for exactly the amount it records.
		for (const { fields, values } of screens) expect(values[fields.amount]).not.toBeNull();
	});

	it('keys each set screen apart, so one shows at a time and each is a new screen', () => {
		const keys = Object.values(SET_SCREENS).map((s) => s.screen.key);
		expect(new Set(keys).size).toBe(keys.length);
	});

	it('gives Sets so far a set at hand, or every set done, each logged row editable (v2/10c)', () => {
		const one = setsSoFar(1);
		expect(one.map((row) => row.state)).toEqual(['done', 'current']);
		expect(one.map((row) => row.set?.setIndex)).toEqual([1, undefined]);
		expect(setsSoFar(2).map((row) => row.state)).toEqual(['done', 'done']);
		expect(one.every((row) => row.plates && row.plates.label.endsWith('Romanian deadlift'))).toBe(
			true
		);
	});
});
