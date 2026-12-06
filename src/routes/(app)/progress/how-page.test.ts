/**
 * How it's worked out, as its page renders it (HowPage, spec v2/15 5): the title, the method in
 * plain terms, "The figures" as static rows with their notes, the lines and, until v2/15b, the
 * table twins, every kept test id where the e2e oracles read it. Built by hand, so a render that
 * throws (a repeated key, a prop the component does not get) fails in the unit run.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import HowPage from './HowPage.svelte';
import type { FigureRow, ProgressScreen } from './screen.ts';

const chartData: LineChartData = {
	title: 'Back squat, estimated max',
	unit: 'kg',
	plain: true,
	slots: [
		{ tick: '5 Oct', label: 'Week of 5 Oct' },
		{ tick: '12 Oct', label: 'Week of 12 Oct' }
	],
	series: [
		{
			key: 'squat',
			label: 'Back squat',
			token: '--chart-strength',
			points: [
				{ value: 95, text: '95', kind: 'estimated' },
				{ value: 102.5, text: '102.5', kind: 'estimated' }
			]
		}
	]
};

const row = (over: Partial<FigureRow> & Pick<FigureRow, 'key' | 'name'>): FigureRow => ({
	value: null,
	change: null,
	label: over.name,
	href: null,
	dataValue: null,
	...over
});

const how = (over: Partial<ProgressScreen['how']> = {}): ProgressScreen['how'] => ({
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
	twins: [
		{
			testid: 'chart-lift',
			title: 'Back squat, estimated max',
			label: 'See the numbers',
			table: lineTable(chartData, 'Week')
		},
		{
			testid: 'chart-acwr',
			title: 'Training load',
			label: 'See the numbers',
			table: lineTable(chartData, 'Week'),
			note: 'Typical range 0.8 to 1.3'
		}
	],
	...over
});

const page = (over?: Partial<ProgressScreen['how']>) =>
	render(HowPage, { props: { how: how(over) } }).body;

/** The order the boxes come in, by their test ids. */
const inOrder = (body: string, ids: string[]) =>
	ids
		.map((id) => body.indexOf(`data-testid="${id}"`))
		.every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]!));

describe('HowPage as the server renders it', () => {
	it('is titled by one h1, and holds the method, the figures, the lines and the twins in that order', () => {
		const body = page();
		expect(body.match(/<h1\b/g)).toHaveLength(1);
		expect(body).toMatch(
			/<h1[^>]*data-testid="how-title"[^>]*>How the numbers are worked out<\/h1>/
		);
		expect(
			inOrder(body, ['how-title', 'method-up', 'how-figures', 'overview-context', 'chart-lift'])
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
		// No row is a link: How is read, not walked.
		expect(body).not.toMatch(/<a\b/);
	});

	it('keeps the lines’ and the twins’ test ids, a twin’s note and a closed table behind its label', () => {
		const body = page();
		expect(body).toContain('data-testid="overview-context"');
		expect(body).toContain('An estimate from your sets, not a tested max.');
		for (const id of ['chart-lift', 'chart-acwr']) expect(body).toContain(`data-testid="${id}"`);
		expect(body).toContain('Typical range 0.8 to 1.3');
		expect(body.match(/data-testid="chart-table"/g)).toHaveLength(2);
		expect(body).not.toMatch(/<details[^>]*\sopen[\s>]/);
		expect(body).toContain('Back squat, estimated max, table');
	});

	it('leaves out what a screen does not have: no method, no figures, no lines, no twins', () => {
		const body = page({ method: [], figures: [], lines: [], twins: [] });
		expect(body).toContain('data-testid="how-title"');
		for (const part of ['<dl', 'how-figures', 'The figures', 'chart-table', 'class="line'])
			expect(body, part).not.toContain(part);
	});

	it('does not throw on a repeated term, line or twin title (keyed by position)', () => {
		const method = { term: 'Same', text: 'Same words.' };
		const line = { text: 'The same line' };
		const twin = how().twins[0]!;
		expect(() =>
			page({ method: [method, method], lines: [line, line], twins: [twin, twin] })
		).not.toThrow();
	});
});
