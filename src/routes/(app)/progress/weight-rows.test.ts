/**
 * WeightRows as the server renders it (spec v2/18 3.5): the weigh-ins as plain rows in one `ul`,
 * the hairline rule under each row but the last. The entry that opens its sheet and the link and
 * goal rows come with v2/18d to v2/18f.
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
/** The markup without Svelte's hydration comments. */
const html = (props: Record<string, unknown>) =>
	render(WeightRows, { props: props as never }).body.replace(/<!--[\s\S]*?-->/g, '');

/** The element opened by each `<tag … data-testid="id" …>`. */
const tagOf = (body: string, id: string) =>
	new RegExp(`<(\\w+)\\b[^>]*data-testid="${id}"[^>]*>`, 'g').exec(body)?.[0] ?? '';

describe('WeightRows, the weigh-ins as one list', () => {
	it('draws each entry in one ul, one li each, the list carrying the test id', () => {
		const body = html({ rows: ENTRIES, 'data-testid': 'weight-rows' });
		// One list holds every row, so its `li:last-child` rule is the last row's.
		expect(body.match(/<ul\b/g)).toHaveLength(1);
		expect(body.match(/<li\b/g)).toHaveLength(2);
		expect(tagOf(body, 'weight-rows')).toMatch(/^<ul\b/);
	});

	it('draws an entry as a plain row, no button, with its day and weight', () => {
		const body = html({ rows: ENTRIES });
		expect(body).not.toContain('<button');
		expect(body).not.toContain('aria-haspopup');
		expect(body.match(/<div\b[^>]*data-testid="weigh-in"/g)).toHaveLength(2);
		expect(body).toContain('data-day="2026-11-14"');
		expect(body).toContain('data-value="78.6"');
		expect(body).toContain(`78.6${NBSP}kg`);
	});

	it('draws a list of no rows as an empty list', () => {
		expect(html({ rows: [] })).not.toContain('<li');
	});
});
