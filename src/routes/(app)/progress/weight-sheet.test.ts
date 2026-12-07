/**
 * WeightSheet mounted open, as the server renders it (spec v2/18 5.1): the first draw of an open
 * sheet has a real day and a real start, which a sheet that fills them in an effect does not
 * (the day `''` threw "Not a calendar date" the first time Log was tapped, v2/18d).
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

	it('renders open for a first weigh-in, with no weigh-in to start from', () => {
		expect(() =>
			render(WeightSheet, {
				props: { open: true, weight: { ...weight, recent: [] }, onsaved: () => {} }
			})
		).not.toThrow();
	});
});
