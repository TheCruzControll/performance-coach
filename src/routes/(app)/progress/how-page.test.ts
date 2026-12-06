/**
 * How it's worked out, as its page renders it (HowPage, spec v2/15 5): the title, the method in
 * plain terms, "The figures" as static rows with their notes, the lines and the one row to the
 * numbers (the chart tables are that page's, v2/15b), every kept test id where the e2e oracles read
 * it. Built by hand, so a render that throws (a repeated key, a prop the component does not get)
 * fails in the unit run.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import HowPage from './HowPage.svelte';
import type { FigureRow, ProgressScreen } from './screen.ts';

const row = (over: Partial<FigureRow> & Pick<FigureRow, 'key' | 'name'>): FigureRow => ({
	value: null,
	change: null,
	label: over.name,
	href: null,
	dataValue: null,
	...over
});

type How = Omit<ProgressScreen['how'], 'twins'>;

const how = (over: Partial<How> = {}): How => ({
	method: [
		{ term: 'Up, level or down', text: 'Compared with the 12 weeks before.', testid: 'method-up' },
		{ term: 'Estimated max', text: 'Worked out from your best set each week.' }
	],
	figures: [
		row({
			key: 'tonnage',
			testid: 'kpi-tonnage',
			name: 'Weekly tonnage',
			value: '6,200 kg',
			change: '+5 kg',
			label: 'Weekly tonnage, 6,200 kg',
			dataValue: 6200,
			notes: [
				{ text: '5 kg more than the 12 weeks before' },
				{ text: 'Real improvement over the last 12 weeks', testid: 'verdict' },
				{ text: 'This week so far: 3,450 kg', testid: 'so-far' }
			]
		}),
		row({ key: 'no-value', name: 'Recovery', value: null, label: 'Recovery' })
	],
	lines: [
		{ text: 'Last 12 weeks · Compared with the 12 weeks before', testid: 'overview-context' },
		{ text: 'An estimate from your sets, not a tested max.' }
	],
	...over
});

const page = (over?: Partial<How>) =>
	render(HowPage, {
		props: { how: how(over), numbersHref: '/progress/strength/numbers?period=4w' }
	}).body;

/** The order the boxes come in, by their test ids. */
const inOrder = (body: string, ids: string[]) =>
	ids
		.map((id) => body.indexOf(`data-testid="${id}"`))
		.every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]!));

describe('HowPage as the server renders it', () => {
	it('is titled by one h1, and holds the method, the figures, the lines and the way to the numbers in that order', () => {
		const body = page();
		expect(body.match(/<h1\b/g)).toHaveLength(1);
		expect(body).toMatch(
			/<h1[^>]*data-testid="how-title"[^>]*>How the numbers are worked out<\/h1>/
		);
		expect(
			inOrder(body, ['how-title', 'method-up', 'how-figures', 'overview-context', 'see-numbers'])
		).toBe(true);
		// The method is a description list: a term and its words.
		expect(body).toMatch(
			/<dt[^>]*>Up, level or down<\/dt>\s*<dd[^>]*>Compared with the 12 weeks before\.<\/dd>/
		);
	});

	it('draws the figures as static rows with every kept test id, under "The figures"', () => {
		const body = page();
		expect(body).toMatch(/<section[^>]*data-testid="how-figures"[^>]*>/);
		expect(body).toContain('The figures');
		expect(body).toContain('data-testid="kpi-tonnage"');
		expect(body).toContain('data-value="6200"');
		expect(body).toContain('data-testid="verdict"');
		expect(body).toContain('Real improvement over the last 12 weeks');
		expect(body).toContain('data-testid="so-far"');
		expect(body).toContain('This week so far: 3,450 kg');
		expect(body).toContain('No data yet');
		// No figure row is a link: How is read, not walked. Its one link goes to the numbers.
		expect(body.match(/<a\b/g)).toHaveLength(1);
	});

	it('ends with one row to the numbers, keeping the period, and draws no chart table', () => {
		const body = page();
		expect(body).toMatch(
			/<a[^>]*href="\/progress\/strength\/numbers\?period=4w"[^>]*data-testid="see-numbers"[^>]*>/
		);
		expect(body).toMatch(/<span class="title[^"]*">See the numbers<\/span>/);
		// The twins moved: none of their test ids, regions or tables is on this page.
		for (const part of ['chart-table', 'chart-lift', 'chart-acwr', 'as numbers'])
			expect(body, part).not.toContain(part);
	});

	it('keeps the lines’ test ids', () => {
		const body = page();
		expect(body).toContain('data-testid="overview-context"');
		expect(body).toContain('An estimate from your sets, not a tested max.');
	});

	it('leaves out what a screen does not have: no method, no figures, no lines', () => {
		const body = page({ method: [], figures: [], lines: [] });
		expect(body).toContain('data-testid="how-title"');
		for (const part of ['<dl', 'how-figures', 'The figures', 'class="line'])
			expect(body, part).not.toContain(part);
		// The way to the numbers is there for every screen.
		expect(body).toContain('data-testid="see-numbers"');
	});

	it('does not throw on a repeated term or line (keyed by position)', () => {
		const method = { term: 'Same', text: 'Same words.' };
		const line = { text: 'The same line' };
		expect(() => page({ method: [method, method], lines: [line, line] })).not.toThrow();
	});
});
