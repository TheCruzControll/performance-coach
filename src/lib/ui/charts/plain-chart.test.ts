/**
 * PlainChart is Progress's chart: ChartFrame's `plain` mode with no table, kept apart so that
 * Progress's precached leaf carries neither the boxed frame nor the table twin (docs/performance.md,
 * "Room on Progress's home"). ChartFrame keeps the mode for /design's specimens. The two render the
 * same markup on the server, which is what a browser shows before hydration and without
 * JavaScript: the hidden caption, the reserved plot with its no-JS line, the ends in words.
 * Left out of the comparison: Svelte's scoping classes, which differ by component, its hydration
 * comments, which mark the frame's own blocks (the context line, the table), and the whitespace
 * between tags, which those blocks leave and the frame's grid does not draw.
 *
 * The server draws neither the loaded body nor the failed state (both need the browser), so the
 * two copies of those are held equal in the source: the plot's attributes, the loaded wrapper, the
 * failed state's words, tone and button, the Try again handler, and the rules the two share.
 */
import { readFileSync } from 'node:fs';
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

const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const plainSource = source('./PlainChart.svelte');
const frameSource = source('./ChartFrame.svelte');

/** The markup of a source, without its script, style and comments, on one line each tag. */
const template = (src: string) =>
	src
		.replace(/<script[\s\S]*?<\/script>/, '')
		.replace(/<style[\s\S]*?<\/style>/, '')
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+/g, ' ');

/** The text between a tag's opening and its closing, found by its marker, up to `end`. */
const between = (html: string, from: string, end: string) => {
	const at = html.indexOf(from);
	expect(at, from).toBeGreaterThanOrEqual(0);
	return html.slice(at, html.indexOf(end, at) + end.length);
};

/** A rule's declarations, `selector { … }`, as one normalised line. */
const rule = (src: string, selector: string) => {
	const style = /<style>([\s\S]*?)<\/style>/.exec(src)![1]!;
	const found = new RegExp(`(?:^|\\n)\\t${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`).exec(
		style
	);
	expect(found, selector).not.toBeNull();
	return found![1]!.replace(/\s+/g, ' ').trim();
};

describe('PlainChart and ChartFrame’s plain mode, beyond what the server draws', () => {
	const plain = template(plainSource);
	const frame = template(frameSource);

	it('mark the plot busy and name it alike', () => {
		const opening = (html: string) => /<div bind:this=\{plot\} class="plot"[^>]*>/.exec(html)![0];
		const aria = (tag: string) =>
			/aria-busy=\{[^}]*\}/.exec(tag)![0].replace('!availability && ', '');
		expect(aria(opening(plain))).toBe('aria-busy={!Body && !failed}');
		expect(aria(opening(frame))).toBe(aria(opening(plain)));
		for (const html of [plain, frame]) {
			expect(opening(html)).toContain('style:block-size={height}');
			expect(opening(html)).toContain('data-testid="chart-plot"');
		}
	});

	it('wrap the loaded body alike', () => {
		const wrapper = '<div class="body"><Body {...props} /></div>';
		expect(plain).toContain(wrapper);
		expect(frame).toContain(wrapper);
	});

	it('say the same when the body fails: the words, the tone, the button that tries again', () => {
		const failed = between(plain, '<div class="state" data-testid="chart-failed">', '</div>');
		expect(failed).toContain('<Notice tone="danger"');
		expect(failed).toContain(
			'Couldn’t load this chart. The numbers are under How it’s worked out.'
		);
		expect(failed).toContain(
			'<Button variant="link" busy={retrying} onclick={retry}>Try again</Button>'
		);
		// ChartFrame's plain frame, with no table, says the same, word for word.
		const framed = between(
			frame,
			'<div class="state" data-testid="chart-failed"> {#if plain}',
			'{:else}'
		);
		expect(framed).toContain('<Notice tone="danger">');
		expect(framed).toContain('Couldn’t load this chart. {table');
		expect(framed).toContain("'The numbers are under How it’s worked out.'");
		expect(framed).toContain(
			'<Button variant="link" busy={retrying} onclick={retry}>Try again</Button>'
		);
	});

	it('draw the rules they share alike', () => {
		for (const selector of [
			'.caption',
			'.title',
			'.summary',
			'.body',
			'.state',
			'.ends',
			'.from',
			'.to'
		]) {
			expect(rule(plainSource, selector), selector).toBe(rule(frameSource, selector));
		}
	});
});
