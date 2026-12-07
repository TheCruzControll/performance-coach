/**
 * WeightRows as the server renders it (spec v2/18 3.5, Weigh-ins' own list): the weigh-ins as rows
 * in one `ul`, the hairline rule under each row but the last, across an entry and a link in one
 * list. An entry that opens its sheet is a button, one with no `onentry` a plain row; Show older is
 * quiet and has no chevron, Earlier entries has one.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { WeightRow } from './screen.ts';
import WeightRows from './WeightRows.svelte';

const NBSP = ' ';
const entry = (id: number, day: string, name: string, value: string): WeightRow => ({
	kind: 'entry',
	id,
	day,
	weight: Number.parseFloat(value),
	name,
	value: `${value}${NBSP}kg`
});
const ENTRIES = [
	entry(2, '2026-11-16', 'Monday 16', '78.4'),
	entry(1, '2026-11-14', 'Saturday 14', '78.6')
];
const OLDER: WeightRow = {
	kind: 'link',
	key: 'older',
	name: 'Show older',
	href: '/progress/weight?months=6',
	quiet: true
};
const EARLIER: WeightRow = {
	kind: 'link',
	key: 'earlier',
	name: 'Earlier entries',
	href: '/progress/weight'
};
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

	it('draws an entry with no onentry as a plain row, no button, with its day and weight', () => {
		const body = html({ rows: ENTRIES });
		expect(body).not.toContain('<button');
		expect(body).not.toContain('aria-haspopup');
		expect(body.match(/<div\b[^>]*data-testid="weigh-in"/g)).toHaveLength(2);
		expect(body).toContain('data-day="2026-11-14"');
		expect(body).toContain('data-value="78.6"');
		expect(body).toContain(`78.6${NBSP}kg`);
	});

	it('draws an entry with onentry as a button that opens a dialog, named from its drawn words', () => {
		const body = html({ rows: ENTRIES, onentry: () => {} });
		const buttons = body.match(/<button\b[^>]*data-testid="weigh-in"[^>]*>/g) ?? [];
		expect(buttons).toHaveLength(2);
		for (const button of buttons) {
			expect(button).toContain('type="button"');
			expect(button).toContain('aria-haspopup="dialog"');
		}
		expect(buttons[0]).toContain(`aria-label="Monday 16, 78.4${NBSP}kg"`);
		expect(buttons[0]).toContain('data-day="2026-11-16"');
		expect(buttons[0]).toContain('data-value="78.4"');
		expect(body).not.toContain('<div class="row');
	});

	it('draws the entry whose sheet is on its way busy, with a spinner, and no other', () => {
		const body = html({ rows: ENTRIES, onentry: () => {}, onintent: () => {}, busy: 2 });
		const buttons = body.match(/<button\b[^>]*data-testid="weigh-in"[^>]*>/g) ?? [];
		expect(buttons[0]).toContain('aria-busy="true"');
		expect(buttons[1]).not.toContain('aria-busy');
		expect(body.match(/<svg\b/g)).toHaveLength(1);
		expect(body.indexOf('<svg')).toBeLessThan(body.indexOf(`78.4${NBSP}kg</span>`));
		expect(body.indexOf('<svg')).toBeLessThan(body.indexOf('data-day="2026-11-14"'));
		expect(html({ rows: ENTRIES, onentry: () => {} })).not.toContain('aria-busy');
	});

	it('draws a list of no rows as an empty list', () => {
		expect(html({ rows: [] })).not.toContain('<li');
	});
});

describe('the links in the list', () => {
	it('draws Show older last, in the same ul, quiet and with no chevron', () => {
		const body = html({ rows: [...ENTRIES, OLDER], onentry: () => {} });
		expect(body.match(/<ul\b/g)).toHaveLength(1);
		expect(body.match(/<li\b/g)).toHaveLength(3);
		const link = tagOf(body, 'weigh-ins-older');
		expect(link).toMatch(/^<a\b/);
		expect(link).toContain('href="/progress/weight?months=6"');
		expect(link).toMatch(/class="row link [^"]*quiet"/);
		// It keeps the page's place and the focus, as a Show older that adds rows below must.
		expect(link).toContain('data-sveltekit-noscroll');
		expect(link).toContain('data-sveltekit-keepfocus');
		const text = body.slice(body.indexOf('data-testid="weigh-ins-older"'));
		expect(text).toContain('Show older');
		expect(text).not.toContain('<svg');
		expect(body.lastIndexOf('<li')).toBeLessThan(body.indexOf('weigh-ins-older'));
	});

	it('draws Earlier entries as a link with a chevron', () => {
		const body = html({ rows: [...ENTRIES, EARLIER] });
		const link = tagOf(body, 'weight-earlier');
		expect(link).toMatch(/^<a\b/);
		expect(link).toContain('href="/progress/weight"');
		expect(link).not.toContain('data-sveltekit-noscroll');
		expect(body.slice(body.indexOf('data-testid="weight-earlier"'))).toContain('<svg');
	});

	it('keeps one hairline rule across entry and link rows: the one li:last-child rule', () => {
		const body = html({ rows: [...ENTRIES, OLDER] });
		expect(body.match(/<ul\b/g)).toHaveLength(1);
		expect(body.match(/<li\b/g)).toHaveLength(3);
	});

	it('stands alone as a list of one link', () => {
		const body = html({ rows: [OLDER] });
		expect(body.match(/<li\b/g)).toHaveLength(1);
		expect(body).not.toContain('data-testid="weigh-in"');
	});
});
