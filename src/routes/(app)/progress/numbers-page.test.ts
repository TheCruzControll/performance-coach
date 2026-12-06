/**
 * A chart as numbers, as its page renders it (NumbersPage, spec v2/15 6): the title and the chart
 * in words, one row per slot (two columns, 56 px), then "Every chart’s numbers" with each twin
 * closed under its kept test id and region name; with no chart the twins alone, and with no twin
 * either one line. Built by hand, so a render that throws (a repeated key, a prop the component
 * does not get) fails in the unit run.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import NumbersPage from './NumbersPage.svelte';
import type { ScreenNumbers, Twin } from './screen.ts';
import { numbersOf } from './screens/parts.ts';

const data: LineChartData = {
	title: 'Back squat, estimated max',
	unit: 'kg',
	slots: [
		{ tick: '2 Nov', label: 'Week of 2 Nov' },
		{ tick: '9 Nov', label: 'Week of 9 Nov', inProgress: true }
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

const twin = (testid: string, over: Partial<Twin> = {}): Twin => ({
	testid,
	title: 'Back squat, estimated max',
	label: 'Back squat, estimated max, as numbers',
	table: lineTable(data, 'Week'),
	...over
});

const numbers: ScreenNumbers = numbersOf({
	subject: 'lift',
	name: 'Back squat',
	bucket: 'week',
	withYear: false,
	slots: [
		{ at: '2026-11-02', inProgress: false, value: 95, text: '95 kg' },
		{ at: '2026-11-09', inProgress: true, value: 102.5, text: '102.5 kg' }
	]
});

const page = (props: { numbers: ScreenNumbers | null; twins: Twin[] }) =>
	render(NumbersPage, { props }).body;

const inOrder = (body: string, ids: string[]) =>
	ids
		.map((id) => body.indexOf(`data-testid="${id}"`))
		.every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]!));

describe('NumbersPage as the server renders it', () => {
	const body = page({
		numbers,
		twins: [twin('chart-lift'), twin('chart-acwr', { note: 'Typical range 0.8 to 1.3' })]
	});

	it('is titled by one h1, with the chart in words under it, then the rows, then the twins', () => {
		expect(body.match(/<h1\b/g)).toHaveLength(1);
		expect(body).toMatch(/<h1[^>]*data-testid="numbers-title"[^>]*>Week by week<\/h1>/);
		expect(body).toContain('Your estimated back squat max each week');
		expect(inOrder(body, ['numbers-title', 'numbers-rows', 'numbers-twins', 'chart-lift'])).toBe(
			true
		);
	});

	it('draws one compact row per slot, newest first, in two columns with this week in 600', () => {
		expect(body).toMatch(/<ul class="rows[^"]*\scompact[\s"]/);
		const rows = body.match(/data-testid="numbers-row"/g) ?? [];
		expect(rows).toHaveLength(2);
		expect(body.indexOf('This week')).toBeLessThan(body.indexOf('2 November'));
		expect(body).toMatch(/class="row[^"]*\sstrong[\s"][^>]*data-testid="numbers-row"/);
		expect(body).toContain('data-in-progress="true"');
		// The values are the server's words, with the row's number as data-value.
		expect(body).toContain('102.5 kg');
		expect(body).toContain('data-value="102.5"');
		// Two columns: no change column on a list with no change.
		expect(body).not.toContain('class="change');
	});

	it('keeps every twin closed under "Every chart’s numbers", in its kept wrapper, with its note', () => {
		expect(body).toMatch(/<section[^>]*data-testid="numbers-twins"[^>]*>/);
		expect(body).toContain('Every chart’s numbers');
		for (const id of ['chart-lift', 'chart-acwr']) expect(body).toContain(`data-testid="${id}"`);
		expect(body).toContain('Typical range 0.8 to 1.3');
		expect(body.match(/data-testid="chart-table"/g)).toHaveLength(2);
		expect(body).not.toMatch(/<details[^>]*\sopen[\s>]/);
		expect(body).toContain('Back squat, estimated max, as numbers');
		expect(body).toContain('Back squat, estimated max, table');
	});

	it('draws the twins alone when the screen has no chart, still with an h1', () => {
		const alone = page({ numbers: null, twins: [twin('chart-sessions')] });
		expect(alone.match(/<h1\b/g)).toHaveLength(1);
		expect(alone).toContain('data-testid="chart-sessions"');
		for (const part of ['numbers-rows', 'numbers-row"', 'Nothing to count yet'])
			expect(alone, part).not.toContain(part);
	});

	it('says there is nothing to count when there is neither a chart nor a twin', () => {
		const nothing = page({ numbers: null, twins: [] });
		expect(nothing).toContain('Nothing to count yet in these weeks.');
		// The page is still named: the one h1 is hidden, and says 'As numbers'.
		expect(nothing).toMatch(/<h1[^>]*data-testid="numbers-title"[^>]*>As numbers<\/h1>/);
		expect(nothing.match(/<h1\b/g)).toHaveLength(1);
		for (const part of ['numbers-twins', 'chart-table']) expect(nothing, part).not.toContain(part);
	});

	it('does not throw on two twins with one test id (a lift’s, keyed by position)', () => {
		expect(() => page({ numbers, twins: [twin('chart-lift'), twin('chart-lift')] })).not.toThrow();
	});
});
