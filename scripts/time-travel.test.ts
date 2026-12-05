/** e2e/time-travel.ts: the JSON half of travel(), which moves a journey's stored world back in time. */
import { describe, expect, it } from 'vitest';
import { shiftJson, shiftString } from '../e2e/time-travel.ts';

describe('shiftString', () => {
	it('moves a date, and a timestamp in UTC or at an offset, by whole days, keeping its form', () => {
		expect(shiftString('2026-12-07', 7)).toBe('2026-11-30');
		expect(shiftString('2026-03-02', 7)).toBe('2026-02-23');
		expect(shiftString('2026-12-04T23:47:16.123Z', 14)).toBe('2026-11-20T23:47:16.123Z');
		expect(shiftString('2026-12-04T23:47:16.123+00:00', 7)).toBe('2026-11-27T23:47:16.123+00:00');
		expect(shiftString('2026-01-02T08:00-0500', 7)).toBe('2025-12-26T08:00-0500');
	});

	it('leaves anything else alone: a time with no zone, a date inside words, a number', () => {
		expect(shiftString('2026-12-04T10:00:00', 7)).toBeNull();
		expect(shiftString('Week of 2026-12-07', 7)).toBeNull();
		expect(shiftString('w-2026-12-07', 7)).toBeNull();
		expect(shiftString('82.4', 7)).toBeNull();
	});
});

describe('shiftJson', () => {
	it('moves every date in a nested value, keys included, and counts them', () => {
		const snapshot = {
			week: '2026-12-07',
			days: { '2026-12-07': 1, '2026-12-08': 2 },
			sets: [{ at: '2026-12-07T18:30:00.000Z', reps: 5, note: 'easy' }],
			version: 3,
			done: null
		};
		expect(shiftJson(snapshot, 7)).toEqual({
			value: {
				week: '2026-11-30',
				days: { '2026-11-30': 1, '2026-12-01': 2 },
				sets: [{ at: '2026-11-30T18:30:00.000Z', reps: 5, note: 'easy' }],
				version: 3,
				done: null
			},
			count: 4
		});
	});

	it('counts nothing in a value with no dates, and returns it as it was', () => {
		const plain = { label: 'Back squat', loads: [100, 102.5], ok: true };
		expect(shiftJson(plain, 7)).toEqual({ value: plain, count: 0 });
	});
});
