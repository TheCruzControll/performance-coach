/**
 * PlainChart is Progress's chart: ChartFrame's `plain` mode with no table, kept apart so that
 * Progress's precached leaf carries neither the boxed frame nor the table twin (docs/performance.md,
 * "Room on Progress's home"). ChartFrame keeps the mode for /design's specimens. The two render the
 * same markup on the server, which is what a browser shows before hydration and without
 * JavaScript: the hidden caption, the reserved plot with its no-JS line, the ends in words.
 * Left out of the comparison: Svelte's scoping classes, which differ by component, its hydration
 * comments, which mark the frame's own blocks (the context line, the table), and the whitespace
 * between tags, which those blocks leave and the frame's grid does not draw.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { CHART_BODIES, type ChartBodyLoader } from './bodies.ts';
import ChartFrame from './ChartFrame.svelte';
import type { LineChartData } from './line-model.ts';
import PlainChart from './PlainChart.svelte';

const data: LineChartData = {
	title: 'Back squat, estimated max',
	unit: 'kg',
	plain: true,
	slots: [
		{ tick: '5 Oct', label: 'Week of 5 Oct' },
		{ tick: '12 Oct', label: 'Week of 12 Oct' }
	],
	series: [{ key: 'squat', label: 'Back squat', token: '--chart-strength', values: [140, 145] }]
} as unknown as LineChartData;

const chart = {
	title: 'Back squat, estimated max',
	summary: 'Your estimated back squat max rose from 140 kg to 145 kg.',
	body: CHART_BODIES.line as ChartBodyLoader,
	props: { data },
	height: 'var(--progress-plot)',
	'data-testid': 'progress-chart'
};

/** The markup without Svelte's scoping classes, its comments and the whitespace between tags. */
const unscoped = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/>\s+</g, '><')
		.replace(/class="([^"]*)"/g, (_, list: string) => {
			const classes = list.split(' ').filter((name) => name && !name.startsWith('svelte-'));
			return `class="${classes.sort().join(' ')}"`;
		});

const plain = (props: Partial<typeof chart> & { from?: string; to?: string }) =>
	unscoped(render(PlainChart, { props: { ...chart, ...props } }).body);
const framed = (props: Partial<typeof chart> & { from?: string; to?: string }) =>
	unscoped(render(ChartFrame, { props: { ...chart, context: [], plain: true, ...props } }).body);

describe('PlainChart and ChartFrame’s plain mode', () => {
	it('render the same markup, with the ends in words', () => {
		const ends = { from: '140.0 kg in October', to: '145.0 kg now' };
		const html = plain(ends);
		expect(html).toBe(framed(ends));
		expect(html).toContain('data-testid="progress-chart"');
		expect(html).toContain('data-testid="chart-ends"');
		expect(html).toContain('Chart needs JavaScript');
		expect(html).toContain('<figcaption class="caption visually-hidden">');
	});

	it('render the same markup with no ends, and draw none', () => {
		const html = plain({});
		expect(html).toBe(framed({}));
		expect(html).not.toContain('chart-ends');
	});
});
