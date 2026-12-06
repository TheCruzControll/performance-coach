/**
 * WeightRows as the server renders it (spec v2/18 3.5): one list draws every kind of row, so the
 * hairline rule under each row but the last is one `ul`'s. An entry is a button that opens its
 * sheet when the page gives `onentry`, named by its words, and a plain row without it; the links
 * go on to a page, Show older quiet and without a chevron; the goal's row waits for `ongoal`.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { WeightRow } from './screen.ts';
import WeightRows from './WeightRows.svelte';

const NBSP = ' ';
const entry = (id: number, day: string, name: string, value: string): WeightRow => ({
	kind: 'entry',
	id,
	day,
	weight: Number.parseFloat(value),
	name,
	value: `${value}${NBSP}kg`
});
const ENTRIES = [
	entry(2, '2026-11-16', 'Monday 16 November', '78.4'),
	entry(1, '2026-11-14', 'Saturday 14 November', '78.6')
];
const EARLIER: WeightRow = {
	kind: 'link',
	key: 'earlier',
	name: 'Earlier entries',
	href: '/progress/weight'
};
const OLDER: WeightRow = {
	kind: 'link',
	key: 'older',
	name: 'Show older',
	href: '?months=6',
	quiet: true
};
const GOAL: WeightRow = {
	kind: 'goal',
	name: 'Set a goal',
	answer: 'A weight and a date',
	hold: false
};

/** The markup without Svelte's hydration comments. */
const html = (props: Record<string, unknown>) =>
	render(WeightRows, { props: props as never }).body.replace(/<!--[\s\S]*?-->/g, '');

/** The element opened by each `<tag … data-testid="id" …>`. */
const tagOf = (body: string, id: string) =>
	new RegExp(`<(\\w+)\\b[^>]*data-testid="${id}"[^>]*>`, 'g').exec(body)?.[0] ?? '';

describe('WeightRows, one list for every row', () => {
	it('draws entries, a link and the goal’s row in one ul, one li each', () => {
		const body = html({
			rows: [...ENTRIES, EARLIER, GOAL],
			ongoal: () => {},
			onentry: () => {},
			'data-testid': 'weight-rows'
		});
		// One list holds every kind, so its `li:last-child` rule is the last row of all of them.
		expect(body.match(/<ul\b/g)).toHaveLength(1);
		expect(body.match(/<li\b/g)).toHaveLength(4);
		expect(tagOf(body, 'weight-rows')).toMatch(/^<ul\b/);
		expect(body.indexOf('weigh-in')).toBeLessThan(body.indexOf('weight-earlier'));
		expect(body.indexOf('weight-earlier')).toBeLessThan(body.indexOf('weight-goal-row'));
	});

	it('draws an entry as a button that opens a dialog, with its day and weight', () => {
		const body = html({ rows: ENTRIES, onentry: () => {} });
		const first = /<button\b[^>]*data-testid="weigh-in"[^>]*>[\s\S]*?<\/button>/.exec(body)![0];
		expect(first).toContain('type="button"');
		expect(first).toContain('aria-haspopup="dialog"');
		expect(first).toContain('data-day="2026-11-16"');
		expect(first).toContain('data-value="78.4"');
		// The name is the drawn words in order, one aria-label, not hidden words read after a space.
		expect(first).toContain(`aria-label="Monday 16 November, 78.4${NBSP}kg"`);
		expect(first.replace(/<[^>]+>/g, '|').replace(/\s+/g, ' ')).toContain(`Monday 16 November`);
		expect(first).toContain(`78.4${NBSP}kg`);
		expect(body.match(/<button\b[^>]*data-testid="weigh-in"/g)).toHaveLength(2);
	});

	it('draws an entry as a plain row, no button, when the page gives no way to open it', () => {
		const body = html({ rows: ENTRIES });
		expect(body).not.toContain('<button');
		expect(body).not.toContain('aria-haspopup');
		expect(body.match(/<div\b[^>]*data-testid="weigh-in"/g)).toHaveLength(2);
		expect(body).toContain('data-day="2026-11-14"');
		expect(body).toContain(`78.6${NBSP}kg`);
	});

	it('draws Earlier entries as a link with a chevron, to its page', () => {
		const body = html({ rows: [EARLIER] });
		const link = /<a\b[^>]*data-testid="weight-earlier"[^>]*>[\s\S]*?<\/a>/.exec(body)![0];
		expect(link).toContain('href="/progress/weight"');
		expect(link).toContain('Earlier entries');
		expect(link).toContain('<svg');
		expect(link).not.toContain('quiet');
		// A link that goes on is not a dialog.
		expect(link).not.toContain('aria-haspopup');
	});

	it('draws Show older quiet, with no chevron, and keeps the scroll and focus where they are', () => {
		const body = html({ rows: [OLDER] });
		const link = /<a\b[^>]*data-testid="weigh-ins-older"[^>]*>[\s\S]*?<\/a>/.exec(body)![0];
		expect(link).toContain('href="?months=6"');
		expect(link).toMatch(/class="name[^"]*\bquiet\b/);
		expect(link).not.toContain('<svg');
		expect(link).toContain('data-sveltekit-noscroll');
		expect(link).toContain('data-sveltekit-keepfocus');
	});

	it('draws the goal’s row with its answer and a chevron once it can open the goal sheet', () => {
		const body = html({ rows: [GOAL], ongoal: () => {} });
		const row = /<button\b[^>]*data-testid="weight-goal-row"[^>]*>[\s\S]*?<\/button>/.exec(
			body
		)![0];
		expect(row).toContain('aria-haspopup="dialog"');
		expect(row).toContain('Set a goal');
		expect(row).toContain('A weight and a date');
		expect(row).toContain('<svg');
	});

	it('leaves the goal’s row out without a way to open it', () => {
		const body = html({ rows: [...ENTRIES, GOAL] });
		expect(body).not.toContain('weight-goal-row');
		expect(body).not.toContain('A weight and a date');
		expect(body.match(/<li\b/g)).toHaveLength(2);
	});

	it('draws a list of no rows as an empty list', () => {
		expect(html({ rows: [] })).not.toContain('<li');
	});
});
