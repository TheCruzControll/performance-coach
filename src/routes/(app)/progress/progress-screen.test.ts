/**
 * The Progress home as the server renders it (ProgressScreen, ProgressList, FigureRows): the
 * sentence, the trends' caption, the plain chart with its ends in words, the list of views and
 * Look back, the states, and the link to How it's worked out (its page is how-page.test.ts); one DOM at
 * every width, the home's lead, list and How three boxes and a view one, and the list beside a
 * view with that view's row the page (v2/14g). The object is
 * built by hand here, so a render that throws (a duplicate key, a prop the component does not get)
 * fails in the unit run rather than in CI's browser.
 */
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import FigureRows from './FigureRows.svelte';
import ProgressList from './ProgressList.svelte';
import ProgressScreen from './ProgressScreen.svelte';
import type {
	FigureRow,
	ProgressList as ListData,
	ProgressScreen as FullScreen,
	ScreenSummary
} from './screen.ts';

/** A screen as /progress receives it, with the parts it is not sent (How, the numbers) in hand too. */
type ScreenData = Omit<FullScreen, 'more'> & { more: ScreenSummary['more'] };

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
	numbers: {
		title: 'Week by week',
		lead: 'Your estimated back squat max each week',
		rows: [
			row({
				key: 'numbers-2026-11-09',
				testid: 'numbers-row',
				name: 'This week',
				value: '102.5 kg',
				label: 'This week, 102.5 kg',
				dataValue: 102.5,
				strong: true
			})
		]
	},
	how: {
		method: [{ term: 'Estimated max', text: 'Your best set each week, put through one formula.' }],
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
				label: 'Back squat, estimated max, as numbers',
				table: lineTable(chartData, 'Week')
			}
		]
	},
	state: null,
	...over
});

describe('ProgressScreen as the server renders it', () => {
	it('says the finding, the trends’ window and the chart’s ends in words', () => {
		const { body } = render(ProgressScreen, { props: { period: '12w', screen: screen() } });
		expect(body).toContain('data-testid="progress-statement"');
		expect(body).toContain('Your back squat is up 7.5 kg, and you haven’t missed a session');
		expect(body).toContain('data-testid="progress-window"');
		expect(body).toContain('Trends over the last 12 weeks');
		expect(body).toContain('data-testid="progress-chart"');
		expect(body).toContain('95 kg in September');
		expect(body).toContain('102.5 kg now');
	});

	it('draws How it’s worked out as one link to its page, with the period, and none of its content', () => {
		const link = (props: { view: ScreenData['view']; period: Period }) => {
			const { body } = render(ProgressScreen, {
				props: { period: props.period, screen: screen({ view: props.view }) }
			});
			return /<a\b[^>]*data-testid="how-worked-out"[^>]*>([^<]*)<\/a>/.exec(body);
		};
		expect(link({ view: 'overview', period: '12w' })![0]).toContain(
			'href="/progress/overview/how"'
		);
		expect(link({ view: 'strength', period: '4w' })![0]).toContain(
			'href="/progress/strength/how?period=4w"'
		);
		expect(link({ view: 'muay-thai', period: 'all' })![0]).toContain(
			'href="/progress/muay-thai/how?period=all"'
		);
		expect(link({ view: 'load', period: '12w' })![1]).toBe('How it’s worked out');
		// Its method, figures, lines, twins and numbers are the pages': the screen is the summary.
		const { body } = render(ProgressScreen, { props: { period: '12w', screen: screen() } });
		expect(body).not.toContain('<details');
		for (const id of [
			'how-figures',
			'kpi-tonnage',
			'verdict',
			'chart-lift',
			'overview-context',
			'numbers-row'
		])
			expect(body, id).not.toContain(`data-testid="${id}"`);
		expect(body).not.toContain('put through one formula');
		expect(body).not.toContain('max each week');
	});

	it('draws no chart when there is none, and the state block when there is one', () => {
		const { body } = render(ProgressScreen, {
			props: {
				period: '12w',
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

describe('Look closer, a link to each closer’s page (v2/15c)', () => {
	const more = {
		closers: [
			{
				key: 'muscle-groups',
				title: 'Muscle groups',
				answer: 'Chest is low',
				href: '/progress/strength/muscle-groups?period=4w'
			},
			{
				key: 'all-lifts',
				title: 'All lifts',
				answer: null,
				href: '/progress/strength/lifts?period=4w'
			}
		]
	};
	const body = render(ProgressScreen, {
		props: { period: '4w', screen: screen({ view: 'strength', label: 'Strength', more }) }
	}).body;

	it('draws each row as a link under its own test id, with its title, its answer and the chevron', () => {
		const first =
			/<a\b[^>]*href="\/progress\/strength\/muscle-groups\?period=4w"[^>]*data-testid="closer-muscle-groups"[^>]*>([\s\S]*?)<\/a>/.exec(
				body
			)!;
		expect(first[1]).toContain('Muscle groups');
		expect(first[1]).toContain('Chest is low');
		expect(first[1]).toContain('class="chevron');
		// All lifts says no answer, and is its page's `lifts`.
		expect(body).toMatch(
			/<a\b[^>]*href="\/progress\/strength\/lifts\?period=4w"[^>]*data-testid="closer-all-lifts"/
		);
		expect(body.match(/data-testid="closer-/g)).toHaveLength(2);
	});

	it('draws them under the heading "Look closer", in order, before How, and as no disclosure', () => {
		const at = (id: string) => body.indexOf(`data-testid="${id}"`);
		expect(body).toContain('>Look closer</p>');
		expect(at('progress-look-closer')).toBeLessThan(at('closer-muscle-groups'));
		expect(at('closer-muscle-groups')).toBeLessThan(at('closer-all-lifts'));
		expect(at('closer-all-lifts')).toBeLessThan(at('how-worked-out'));
		expect(body).not.toContain('<details');
		expect(body).not.toContain('<summary');
	});

	it('draws none for a view with no closer', () => {
		const none = render(ProgressScreen, {
			props: { period: '12w', screen: screen({ view: 'strength', label: 'Strength', more: null }) }
		}).body;
		expect(none).not.toContain('data-testid="progress-look-closer"');
		expect(none).not.toContain('data-testid="closer-');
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
		expect(body).toContain('data-testid="progress-views"');
		expect(body).toContain('href="/progress?view=muay-thai"');
		expect(body).toContain('data-testid="progress-look-back"');
		expect(body).toContain('data-testid="workout-history-row"');
		expect(body).toContain('data-testid="reviews-row"');
		expect(body).toContain('One to read');
		// On the home no row is the page, and the list is drawn at every width.
		expect(body).not.toContain('aria-current');
		expect(body).not.toMatch(/class="body[^"]*\bbeside\b/);
	});

	it('leaves the views out in a state that stands in for them, and keeps Look back', () => {
		const { body } = render(ProgressList, { props: { list, views: false } });
		expect(body).not.toContain('data-testid="progress-views"');
		expect(body).toContain('data-testid="reviews-row"');
	});

	it('beside a view marks that view’s row as the page, and is drawn at a desk alone', () => {
		const { body } = render(ProgressList, { props: { list, views: true, current: 'muay-thai' } });
		expect(body).toMatch(/<a[^>]*aria-current="page"[^>]*data-testid="row-muay-thai"/);
		expect(body).toMatch(/class="body[^"]*\bbeside\b/);
	});
});

describe('one DOM at every width (8.1)', () => {
	/** The order the boxes come in, by their test ids. */
	const order = (body: string, ids: string[]) =>
		ids
			.map((id) => body.indexOf(`data-testid="${id}"`))
			.every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1]!));

	it('draws the home as its lead, the list, then How, each once', () => {
		const recent = [
			row({
				key: 'recent-2026-11-09',
				testid: 'recent-week',
				name: 'Week of 9 November',
				value: '102.5 kg'
			})
		];
		const { body } = render(ProgressScreen, {
			props: {
				period: '12w',
				screen: screen({ recent }),
				list: createRawSnippet(() => ({ render: () => '<div data-testid="progress-list"></div>' }))
			}
		});
		expect(
			order(body, [
				'progress-lead',
				'progress-statement',
				'progress-chart',
				'progress-recent',
				'progress-list',
				'how-worked-out'
			])
		).toBe(true);
		for (const id of ['progress-lead', 'progress-recent', 'how-worked-out', 'progress-list'])
			expect(body.split(`data-testid="${id}"`), id).toHaveLength(2);
		// The subject over the sentence is drawn at a desk for the eye: the chart's title says it.
		expect(body).toMatch(/<span class="label[^"]*" aria-hidden="true">Back squat<\/span>/);
		expect(body).not.toContain('data-testid="progress-view"');
		expect(body).not.toContain('data-testid="progress-look-closer"');
	});

	it('draws a view as one box, its name said once, inside the sentence', () => {
		const { body } = render(ProgressScreen, {
			props: {
				period: '12w',
				screen: screen({
					view: 'strength',
					label: 'Strength',
					rows: [row({ key: 'lift-squat', name: 'Back squat', value: '130 kg' })]
				})
			}
		});
		expect(
			order(body, [
				'progress-view',
				'progress-statement',
				'progress-chart',
				'progress-rows',
				'how-worked-out'
			])
		).toBe(true);
		expect(body).toContain('<span class="visually-hidden">Strength: </span>');
		expect(body).toMatch(/<span class="label[^"]*" aria-hidden="true">Strength<\/span>/);
		expect(body).not.toContain('data-testid="progress-lead"');
		expect(body).not.toContain('data-testid="progress-recent"');
	});

	it('names the home’s state, not its subject, with no line over the sentence', () => {
		const { body } = render(ProgressScreen, {
			props: {
				period: '12w',
				screen: screen({
					stage: 'new',
					statement: 'Nothing to read yet',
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
		expect(body).toMatch(/data-state="new"[^>]*data-testid="progress-lead"/);
		expect(body).not.toContain('class="label');
	});
});

describe('a view with its own rows and its foot’s room (v2/18c)', () => {
	const mark = (id: string) =>
		createRawSnippet(() => ({ render: () => `<div data-testid="${id}"></div>` }));
	const rendered = (over: Partial<ScreenData>, props: Record<string, unknown> = {}) =>
		render(ProgressScreen, {
			props: {
				period: '12w',
				screen: screen({ view: 'weight', label: 'Body weight', ...over }),
				...props
			}
		}).body;
	/** The index of each id's element, so an order reads as one. */
	const at = (body: string, id: string) => body.indexOf(`data-testid="${id}"`);

	it('draws `body` in place of the view’s rows and Look closer, 28 under the chart', () => {
		const body = rendered(
			{
				rows: [row({ key: 'lift-squat', name: 'Back squat', value: '130 kg' })],
				more: { closers: [] }
			},
			{ body: mark('weight-rows') }
		);
		expect(body).toContain('data-testid="weight-rows"');
		expect(body).not.toContain('data-testid="progress-rows"');
		expect(body).not.toContain('data-testid="progress-look-closer"');
		expect(body).toMatch(/<div class="body[^"]*">\s*(<!---->)?\s*<div data-testid="weight-rows">/);
		expect(at(body, 'progress-chart')).toBeLessThan(at(body, 'weight-rows'));
		expect(at(body, 'weight-rows')).toBeLessThan(at(body, 'how-worked-out'));
	});

	it('keeps a weight screen footed with its foot’s room, button or not, so nothing yet stands at the foot', () => {
		const body = rendered({ weight: {} as NonNullable<ScreenData['weight']> });
		expect(body).toMatch(/class="screen[^"]*\bfooted\b/);
		expect(body).toMatch(/<div class="foot[^"]*" data-testid="progress-foot">(<!---->)*<\/div>/);
	});

	it('draws the `foot` snippet in the foot, after How and the rows', () => {
		const body = rendered(
			{ weight: {} as NonNullable<ScreenData['weight']> },
			{ body: mark('weight-rows'), foot: mark('weight-log') }
		);
		expect(body).toMatch(
			/<div class="foot[^"]*" data-testid="progress-foot">(<!---->)*<div data-testid="weight-log">/
		);
		expect(at(body, 'how-worked-out')).toBeLessThan(at(body, 'weight-log'));
		expect(at(body, 'weight-rows')).toBeLessThan(at(body, 'weight-log'));
		// A view with no foot of its own is not given one.
		const other = rendered({ view: 'strength', label: 'Strength' }, { foot: mark('weight-log') });
		expect(other).not.toContain('weight-log');
	});

	it('draws no foot and no footed screen for a view without one', () => {
		const body = rendered({ view: 'strength', label: 'Strength' });
		expect(body).not.toMatch(/\bfooted\b/);
		expect(body).not.toContain('progress-foot');
	});

	it('leaves How out when it has no method, line, figure or twin to show, and draws it with any one', () => {
		const empty = { method: [], figures: [], lines: [], twins: [] };
		const none = rendered({ how: empty });
		expect(none).not.toContain('data-testid="how-worked-out"');
		expect(none).not.toContain('How it’s worked out');
		const method = rendered({ how: { ...empty, method: [{ term: 'The trend', text: 'x' }] } });
		expect(method).toContain('data-testid="how-worked-out"');
		const figure = rendered({
			how: { ...empty, figures: [row({ key: 'f', name: 'Trend today', value: '80.0 kg' })] }
		});
		expect(figure).toContain('data-testid="how-worked-out"');
		const line = rendered({ how: { ...empty, lines: [{ text: 'x' }] } });
		expect(line).toContain('data-testid="how-worked-out"');
	});
});

describe('Body weight has no How page (v2/18c, merged onto v2/15a)', () => {
	it('draws its How as a disclosure on the screen, with its content, not as a link to a page', () => {
		const body = render(ProgressScreen, {
			props: { period: '4w', screen: screen({ view: 'weight', label: 'Body weight' }) }
		}).body;
		expect(body).toMatch(/<details\b[^>]*data-testid="how-worked-out"/);
		expect(body).not.toContain('/progress/weight/how');
		expect(body).not.toMatch(/<a\b[^>]*data-testid="how-worked-out"/);
	});
});

describe('FigureRows beside the list and in the lead', () => {
	it('marks the current row’s link as the page, and only a link', () => {
		const rows = [
			row({ key: 'strength', name: 'Strength', href: '/progress?view=strength' }),
			row({ key: 'running', name: 'Running', href: '/progress?view=running' }),
			row({ key: 'body-weight', name: 'Body weight' })
		];
		const page = render(FigureRows, { props: { rows, current: 'running' } }).body;
		expect(page.match(/aria-current="page"/g)).toHaveLength(1);
		expect(page).toMatch(/<a[^>]*aria-current="page"[^>]*data-testid="row-running"/);
		const weight = render(FigureRows, { props: { rows, current: 'body-weight' } }).body;
		expect(weight).not.toContain('aria-current');
	});

	it('draws quiet rows’ values in the secondary style', () => {
		const rows = [row({ key: 'recent-1', name: 'Week of 9 November', value: '102.5 kg' })];
		expect(render(FigureRows, { props: { rows, quiet: true } }).body).toMatch(
			/<ul class="rows[^"]*\bquiet\b/
		);
		expect(render(FigureRows, { props: { rows } }).body).not.toMatch(/\bquiet\b/);
	});
});
