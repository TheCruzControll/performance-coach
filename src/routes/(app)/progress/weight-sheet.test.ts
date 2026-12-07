/**
 * WeightSheet rendered open with svelte/server (spec v2/18 5.1). This pins only that the sheet's
 * initial state is computed without throwing, for each mode, and which step names its dialog. The
 * server render runs no effects, so BottomSheet draws no step's body (its `mounted` stays false):
 * a DOM mount, which this repo's unit project does not have, would be needed to read a step, and
 * the first-open crash the sheet once had (the day `''` threw "Not a calendar date" the first time
 * Log was tapped, v2/18d) is proved by e2e/progress-weight.serial.e2e.ts, which taps Log.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { WeightParts } from './screen.ts';
import WeightSheet from './WeightSheet.svelte';

const weight: WeightParts = {
	unit: 'kg',
	today: '2026-11-18',
	range: [25, 350],
	tolerance: 0.5,
	recent: [{ id: 1, day: '2026-11-17', weight: 80 }],
	rows: [],
	entries: [],
	more: [],
	trend: 80,
	goal: null,
	goalName: null,
	phase: null,
	log: 'Log today’s weight'
};

describe('WeightSheet, opened', () => {
	it('renders open without throwing, named by its log step', () => {
		const { body } = render(WeightSheet, {
			props: { open: true, weight, onsaved: () => {} }
		});
		expect(body).toContain('Log your weight');
		expect(body).toContain('data-testid="weight-sheet"');
	});

	it('renders open to change a weigh-in, named by its step', () => {
		const { body } = render(WeightSheet, {
			props: {
				open: true,
				weight,
				mode: { kind: 'edit', entry: { id: 1, day: '2026-11-17', weight: 80 } },
				onsaved: () => {}
			}
		});
		expect(body).toContain('Change this weigh-in');
		expect(body).not.toContain('Log your weight');
	});

	it('renders open on the goal, named by its step, with a goal or none (v2/18f)', () => {
		for (const goal of [null, { targetWeight: 78, targetOn: '2027-02-10', startWeight: 80 }]) {
			for (const hold of [false, true]) {
				const { body } = render(WeightSheet, {
					props: {
						open: true,
						weight: { ...weight, goal },
						mode: { kind: 'goal', hold },
						onsaved: () => {}
					}
				});
				expect(body).toContain('Your goal');
				expect(body).not.toContain('Log your weight');
			}
		}
	});

	it('renders open for a first weigh-in, with no weigh-in to start from', () => {
		expect(() =>
			render(WeightSheet, {
				props: { open: true, weight: { ...weight, recent: [] }, onsaved: () => {} }
			})
		).not.toThrow();
	});
});
