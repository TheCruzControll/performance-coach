/**
 * The Progress home as the server renders it (ProgressScreen, ProgressList, FigureRows): the
 * sentence, the trends' caption, the plain chart with its ends in words, the list of views and
 * Look back, the states, and How it's worked out with its figures and table twins. The object is
 * built by hand here, so a render that throws (a duplicate key, a prop the component does not get)
 * fails in the unit run rather than in CI's browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import FigureRows from './FigureRows.svelte';
import ProgressList from './ProgressList.svelte';
import ProgressScreen from './ProgressScreen.svelte';
import type {
	FigureRow,
	ProgressList as ListData,
	ProgressScreen as ScreenData
} from './screen.ts';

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

const screen = (over: Partial<ScreenData> = {}): ScreenData => ({
	view: 'overview',
	stage: 'history',
	label: 'Back squat',
	statement: 'Your back squat is up 7.5 kg, and you haven’t missed a session',
	window: 'Trends over the last 12 weeks',
	chart: {
		body: 'line',
		title: 'Back squat, estimated max',
		summary: 'Worked out from your best set each week.',
		from: '95 kg in September',
		to: '102.5 kg now',
		data: chartData
	},
	rows: [],
	wide: false,
	recent: [],
	more: null,
	how: {
		method: [{ term: 'Estimated max', text: 'Worked out from your best set each week.' }],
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
			row({
				key: 'e1rm',
				testid: 'evidence',
				name: 'Back squat',
				value: 'Real improvement',
				label: 'Back squat, Real improvement',
				notes: []
			}),
			row({
				key: 'no-value',
				name: 'Recovery',
				value: null,
				label: 'Recovery'
			})
		],
		lines: [
			{ text: 'Last 12 weeks · Compared with the 12 weeks before', testid: 'overview-context' }
		],
		twins: [
			{
				testid: 'chart-lift',
				title: 'Back squat, estimated max',
				label: 'See the numbers',
				table: lineTable(chartData, 'Week')
			}
		]
	},
	state: null,
	...over
});

describe('ProgressScreen as the server renders it', () => {
	it('says the finding, the trends’ window and the chart’s ends in words', () => {
		const { body } = render(ProgressScreen, { props: { screen: screen() } });
		expect(body).toContain('data-testid="progress-statement"');
		expect(body).toContain('Your back squat is up 7.5 kg, and you haven’t missed a session');
		expect(body).toContain('data-testid="progress-window"');
		expect(body).toContain('Trends over the last 12 weeks');
		expect(body).toContain('data-testid="progress-chart"');
		expect(body).toContain('95 kg in September');
		expect(body).toContain('102.5 kg now');
	});

	it('draws How it’s worked out closed, with its method, figures, notes and twins under their test ids', () => {
		const { body } = render(ProgressScreen, { props: { screen: screen() } });
		expect(body).toContain('data-testid="how-worked-out"');
		expect(body).not.toMatch(/<details[^>]*\sopen[\s>]/);
		expect(body).toContain('Worked out from your best set each week.');
		expect(body).toContain('data-testid="how-figures"');
		expect(body).toContain('data-testid="kpi-tonnage"');
		expect(body).toContain('data-testid="verdict"');
		expect(body).toContain('Real improvement over the last 12 weeks');
		expect(body).toContain('data-testid="so-far"');
		expect(body).toContain('This week so far: 3,450 kg');
		expect(body).toContain('data-testid="evidence"');
		expect(body).toContain('data-testid="chart-lift"');
		expect(body).toContain('See the numbers');
		expect(body).toContain('data-testid="overview-context"');
	});

	it('draws no chart when there is none, and the state block when there is one', () => {
		const { body } = render(ProgressScreen, {
			props: {
				screen: screen({
					stage: 'new',
					statement: 'Nothing to read yet',
					window: null,
					chart: null,
					state: {
						kind: 'new',
						statement: 'Nothing to read yet',
						lead: 'Finish your first week and I’ll tell you here what is moving and what is not.',
						rows: [],
						longer: null,
						testid: 'overview-intro'
					}
				})
			}
		});
		expect(body).not.toContain('data-testid="progress-chart"');
		expect(body).toContain('data-testid="overview-intro"');
		expect(body).toContain('Finish your first week');
		expect(body).not.toContain('data-testid="progress-window"');
	});
});

describe('FigureRows', () => {
	it('keeps the change column for every row when one row has a change, and reads a null value as no data', () => {
		const { body } = render(FigureRows, {
			props: {
				rows: [
					row({ key: 'a', name: 'Running', value: '24 km', change: '+6', label: 'Running, 24 km' }),
					row({ key: 'b', name: 'Consistency', value: null, change: null, label: 'Consistency' })
				],
				'data-testid': 'progress-rows'
			}
		});
		expect(body).toContain('data-testid="progress-rows"');
		expect(body).toMatch(/class="change[\s"]/);
		expect(body).toContain('No data yet');
	});

	it('writes a row’s data as data- attributes, so a verdict row is found by its area (R3)', () => {
		const verdict = row({
			key: 'area-strength',
			testid: 'verdict-card',
			name: 'Strength',
			value: 'Improving',
			data: { area: 'strength', verdict: 'improving' }
		});
		const plain = render(FigureRows, { props: { rows: [verdict] } }).body;
		const link = render(FigureRows, { props: { rows: [{ ...verdict, href: '/progress' }] } }).body;
		for (const body of [plain, link]) {
			expect(body).toMatch(/data-testid="verdict-card"[^>]*\sdata-area="strength"/);
			expect(body).toContain('data-verdict="improving"');
			expect(body).not.toMatch(/\s(area|verdict)="/);
		}
	});

	it('makes a row with an href a link named by its label, the change in words', () => {
		const { body } = render(FigureRows, {
			props: {
				rows: [
					row({
						key: 'running',
						name: 'Running',
						value: '24 km',
						change: '+6',
						label: 'Running, 24 km a week, up 6 km',
						href: '/progress?view=running'
					})
				]
			}
		});
		expect(body).toContain('href="/progress?view=running"');
		expect(body).toContain('<span class="visually-hidden">Running, 24 km a week, up 6 km</span>');
		expect(body).toContain('data-testid="row-running"');
	});
});

describe('ProgressList as the server renders it', () => {
	const list: ListData = {
		period: '12w',
		subline: 'Nothing has slipped',
		rows: [
			row({
				key: 'muay-thai',
				name: 'Muay Thai',
				value: '2 a week',
				change: 'steady',
				label: 'Muay Thai, 2 a week, steady',
				href: '/progress?view=muay-thai'
			})
		],
		reviews: { value: 'One to read', href: '/progress/reviews/w-2026-10-26' }
	};

	it('lists the views, then Look back with the two rows, whose answers the list gives', () => {
		const { body } = render(ProgressList, { props: { list, views: true } });
		expect(body).toContain('data-testid="progress-rows"');
		expect(body).toContain('href="/progress?view=muay-thai"');
		expect(body).toContain('data-testid="progress-more"');
		expect(body).toContain('data-testid="workout-history-row"');
		expect(body).toContain('data-testid="reviews-row"');
		expect(body).toContain('One to read');
	});

	it('leaves the views out in a state that stands in for them, and keeps Look back', () => {
		const { body } = render(ProgressList, { props: { list, views: false } });
		expect(body).not.toContain('data-testid="progress-rows"');
		expect(body).toContain('data-testid="reviews-row"');
	});
});
