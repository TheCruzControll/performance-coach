/**
 * Weigh-ins' page as the server sends it (spec v2/18 6): the two states that say a sentence rather
 * than list: nothing logged yet, and months with nothing in them (only the way on to older ones),
 * and what the page holds when it lists: months, each with its rows, and Show older ending the
 * last. Rendered on the server, as without JavaScript.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { WeighInsData, WeightRow } from './screen.ts';
import WeighInsPage from './weight/+page.svelte';

const NBSP = ' ';
const BACK = '/progress?view=weight';
const entry = (id: number, day: string, name: string): WeightRow => ({
	kind: 'entry',
	id,
	day,
	weight: 80,
	name,
	value: `80.0${NBSP}kg`
});
const OLDER: Extract<WeightRow, { kind: 'link' }> = {
	kind: 'link',
	key: 'older',
	name: 'Show older',
	href: '/progress/weight?months=6',
	quiet: true
};
const WEIGHT = {
	unit: 'kg',
	today: '2026-11-18',
	range: [25, 350],
	tolerance: 0.5,
	recent: []
} as WeighInsData['weight'];

/** The page's markup without Svelte's hydration comments. */
const html = (data: Partial<WeighInsData>) =>
	render(WeighInsPage, {
		props: {
			data: { failed: false, back: BACK, groups: [], older: null, weight: WEIGHT, ...data }
		} as never
	}).body.replace(/<!--[\s\S]*?-->/g, '');

describe('Weigh-ins, with nothing to list', () => {
	it('says No weigh-ins yet, and where to log one, with the heading kept for assistive tech', () => {
		const body = html({ groups: [] });
		expect(body).toContain('data-testid="weigh-ins-empty"');
		expect(body).toContain('No weigh-ins yet');
		expect(body).toContain('Log one on Body weight.');
		// The statement is the page's words: the h1 is there but not drawn.
		expect(body).toMatch(/<h1 class="[^"]*visually-hidden[^"]*">Weigh-ins<\/h1>/);
		expect(body).not.toContain('data-testid="weigh-ins-month"');
		expect(body).not.toContain('data-testid="weigh-in"');
		// The way back is still there.
		expect(body).toContain(`href="${BACK}"`);
		expect(body).toContain('data-testid="back-to-weight"');
	});

	it('says Nothing in these months, with only the way on to older ones, when older ones have some', () => {
		const body = html({ groups: [], older: OLDER });
		expect(body).not.toContain('weigh-ins-empty');
		expect(body).not.toContain('No weigh-ins yet');
		expect(body).toContain('Nothing in these months.');
		expect(body.match(/data-testid="weigh-ins-month"/g)).toHaveLength(1);
		expect(body.match(/data-testid="weigh-ins-older"/g)).toHaveLength(1);
		expect(body).toContain('href="/progress/weight?months=6"');
		expect(body).not.toContain('data-testid="weigh-in"');
	});

	it('says it did not load, and keeps Try again, on a failed read', () => {
		const body = html({ failed: true, weight: null });
		expect(body).toContain('data-testid="weigh-ins-failed"');
		expect(body).toContain('Your weigh-ins didn’t load');
		expect(body).toContain('data-testid="weigh-ins-retry"');
		expect(body).not.toContain('No weigh-ins yet');
	});
});

describe('Weigh-ins, listing', () => {
	it('draws a month with its name and rows, Show older at the foot of the last, and the h1 drawn', () => {
		const body = html({
			groups: [
				{
					month: '2026-11',
					label: 'November',
					rows: [entry(2, '2026-11-16', 'Monday 16'), entry(1, '2026-11-14', 'Saturday 14')]
				}
			],
			older: OLDER
		});
		expect(body).toContain('data-month="2026-11"');
		expect(body.match(/data-testid="weigh-in"/g)).toHaveLength(2);
		expect(body.match(/data-testid="weigh-ins-older"/g)).toHaveLength(1);
		expect(body).not.toContain('Nothing in these months.');
		expect(body).not.toContain('No weigh-ins yet');
		expect(body).toMatch(/<h1 class="svelte-\w+">Weigh-ins<\/h1>/);
	});
});
