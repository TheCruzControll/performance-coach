import { describe, expect, it } from 'vitest';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { periodWindow } from '#lib/domain/analytics/periods.ts';
import {
	dailyTrend,
	logBook,
	weeklyRateBars,
	weightStats,
	type WeighIn as DomainWeighIn
} from '#lib/domain/analytics/weight.ts';
import {
	directionOf,
	goalStatus,
	milestoneStatus,
	type Milestone,
	type WeightGoal
} from '#lib/domain/analytics/weight-goal.ts';
import { addDays, type IsoDate } from '#lib/domain/calendar.ts';
import type { NutritionPhase } from '#lib/domain/profile/catalog.ts';
import type { WeightUnit } from '#lib/domain/units.ts';
import type { WeightView } from '#lib/server/services/weight/read.ts';
import type { LineChartData } from '#lib/ui/charts/line-model.ts';
import type { ChartTableRow } from '#lib/ui/charts/table.ts';
import { weighInsHref, weightHref, weightScreen, weightSlots, slotPoints } from './weight.ts';

const NBSP = ' ';
const kg = (text: string) => `${text}${NBSP}kg`;
// Wednesday 18 November 2026; its week begins on Monday 16 November.
const T = '2026-11-18';
const day = (offset: number): IsoDate => addDays(T, offset);

interface Setup {
	weighIns: [IsoDate, number][];
	period?: Period;
	unit?: WeightUnit;
	phase?: NutritionPhase | null;
	goal?: {
		startOn: IsoDate;
		startWeight: number;
		targetOn: IsoDate;
		targetWeight: number;
		milestones?: Milestone[];
	};
}

/** A weight view as getWeightView builds it, from the domain's own functions (no database). */
function viewOf({ weighIns, period = '12w', unit = 'kg', phase = null, goal }: Setup): WeightView {
	const sorted = [...weighIns].sort(([a], [b]) => (a < b ? -1 : 1));
	const entries: DomainWeighIn[] = sorted.map(([measuredOn, value]) => ({
		measuredOn,
		value,
		unit
	}));
	const series = dailyTrend(entries, unit);
	const from = period === 'all' ? null : periodWindow(T, period, null).weeks!.from;
	const inWindow = (d: IsoDate) => from === null || d >= from;
	const stored: WeightGoal | null = goal ? { unit, ...goal } : null;
	return {
		period,
		unit,
		today: T,
		from,
		firstOn: sorted[0]?.[0] ?? null,
		trend: series.at(-1)?.trend ?? null,
		phase,
		recent: sorted
			.map(([d, weight], i) => ({ id: i + 1, day: d, weight }))
			.reverse()
			.slice(0, 60),
		stats: weightStats(entries, unit, { from, to: T }),
		logBook: logBook(entries, unit).filter((row) => inWindow(row.day)),
		rateBars: weeklyRateBars(series, T),
		chart: {
			weighIns: [],
			trend: series.filter((p) => inWindow(p.day)).map((p) => ({ day: p.day, trend: p.trend })),
			goalLine: []
		},
		goal: stored
			? {
					id: 'goal-1',
					direction: directionOf(stored),
					startOn: stored.startOn,
					startWeight: stored.startWeight,
					targetOn: stored.targetOn,
					targetWeight: stored.targetWeight,
					status: goalStatus(stored, series, T, unit, goal!.milestones ?? []),
					milestones: milestoneStatus(stored, goal!.milestones ?? [], series, T, unit)
				}
			: null,
		goalHistory: []
	};
}

/** `value` on each day from `from` to `to`, both included. */
const daily = (from: number, to: number, value = 80): [IsoDate, number][] =>
	Array.from({ length: to - from + 1 }, (_, i) => [day(from + i), value]);

/** Fixtures A to G of the spec's e2e (13.2), by the same names. */
const A = daily(-20, -1);
const C = daily(-2, -1);
const D = daily(-30, -10);
const E = daily(-50, -40);
const F = { startOn: day(-21), startWeight: 79, targetOn: day(70), targetWeight: 78 };
const G = { startOn: day(-40), startWeight: 82, targetOn: day(20), targetWeight: 80 };

const chartOf = (view: WeightView) => weightScreen(view).chart;
const lineOf = (view: WeightView) => chartOf(view)!.data as LineChartData;
const trendPoints = (view: WeightView) =>
	lineOf(view).series[0]!.points.map((p) => (p ? p.value : null));

describe('the chart’s slots', () => {
	it('are the weeks from the period’s first Monday to this week, 13 at twelve weeks', () => {
		const { bucket, slots } = weightSlots({ from: '2026-08-24', firstOn: '2026-09-02', today: T });
		expect(bucket).toBe('week');
		expect(slots).toHaveLength(13);
		expect(slots[0]).toEqual({ start: '2026-08-24', end: '2026-08-30' });
		expect(slots.at(-1)).toEqual({ start: '2026-11-16', end: '2026-11-22' });
	});

	it('start, for Everything, on the Monday of the first weigh-in', () => {
		const { bucket, slots } = weightSlots({ from: null, firstOn: '2026-10-29', today: T });
		expect(bucket).toBe('week');
		expect(slots.map((s) => s.start)).toEqual([
			'2026-10-26',
			'2026-11-02',
			'2026-11-09',
			'2026-11-16'
		]);
	});

	it('are months past 104 weeks, and weeks at 104', () => {
		// The Monday 104 weeks before this one is the last that is still weekly.
		const at = (monday: IsoDate) => weightSlots({ from: null, firstOn: monday, today: T }).bucket;
		expect(at('2024-11-18')).toBe('week');
		expect(at('2024-11-11')).toBe('month');
	});

	it('run by calendar month from the first weigh-in’s, the first of each, to this month', () => {
		const { bucket, slots } = weightSlots({ from: null, firstOn: '2023-10-12', today: T });
		expect(bucket).toBe('month');
		expect(slots[0]).toEqual({ start: '2023-10-01', end: '2023-10-31' });
		expect(slots[1]).toEqual({ start: '2023-11-01', end: '2023-11-30' });
		expect(slots[4]).toEqual({ start: '2024-02-01', end: '2024-02-29' });
		expect(slots.at(-1)).toEqual({ start: '2026-11-01', end: '2026-11-30' });
		expect(slots).toHaveLength(38);
	});
});

describe('the chart’s monthly slots, and the month of a first weigh-in early in it', () => {
	it('start at the first weigh-in’s own month, not the month of its Monday', () => {
		// Sunday 1 October 2023: its Monday is 25 September, so no September slot.
		const { bucket, slots } = weightSlots({ from: null, firstOn: '2023-10-01', today: T });
		expect(bucket).toBe('month');
		expect(slots[0]).toEqual({ start: '2023-10-01', end: '2023-10-31' });
		expect(slots).toHaveLength(38);
		// Thursday 1 February 2024: its Monday is 29 January.
		expect(weightSlots({ from: null, firstOn: '2024-02-01', today: T }).slots[0]!.start).toBe(
			'2024-02-01'
		);
		// The third, a Tuesday (2 Oct 2023 was a Monday): the Monday is in the same month.
		expect(weightSlots({ from: null, firstOn: '2023-10-03', today: T }).slots[0]!.start).toBe(
			'2023-10-01'
		);
	});

	it('leave no empty month at the head of the chart or its table', () => {
		// One weigh-in a week, on Sundays, from 1 October 2023 to Sunday 15 November 2026.
		const sundays: [IsoDate, number][] = [];
		for (let d = '2023-10-01'; d <= '2026-11-15'; d = addDays(d, 7)) sundays.push([d, 80]);
		const view = viewOf({ weighIns: sundays, period: 'all' });
		const screen = weightScreen(view);
		const data = lineOf(view);
		expect(data.slots[0]).toMatchObject({ label: 'Oct 2023' });
		expect(data.series[0]!.points[0]).not.toBeNull();
		expect(screen.how.twins[0]!.table.rows[0]).toEqual({ label: 'Oct 2023', values: ['80.0'] });
	});
});

describe('a slot’s point', () => {
	const trend = new Map<IsoDate, number>([
		['2026-11-02', 80.5],
		['2026-11-03', 80.4],
		['2026-11-08', 80.2],
		['2026-11-09', 80.1],
		['2026-11-12', 80]
	]);
	const slots = [
		{ start: '2026-10-26', end: '2026-11-01' },
		{ start: '2026-11-02', end: '2026-11-08' },
		{ start: '2026-11-09', end: '2026-11-15' },
		{ start: '2026-11-16', end: '2026-11-22' }
	];

	it('is the trend on the slot’s last day, null before the trend began', () => {
		expect(slotPoints(slots, trend, T, '2026-11-12')).toEqual([
			null,
			{ day: '2026-11-08', value: 80.2 },
			{ day: '2026-11-12', value: 80 },
			null
		]);
	});

	it('stops at the last weigh-in and never runs flat past it', () => {
		// The last weigh-in is the 9th: the week of the 9th reads its trend there, the next has none.
		const [, , third, fourth] = slotPoints(slots, trend, T, '2026-11-09');
		expect(third).toEqual({ day: '2026-11-09', value: 80.1 });
		expect(fourth).toBeNull();
	});

	it('stops at today in the week in progress', () => {
		const held = new Map([...trend, ['2026-11-16', 79.9], ['2026-11-18', 79.8]] as [
			IsoDate,
			number
		][]);
		expect(slotPoints(slots, held, T, '2026-11-18').at(-1)).toEqual({
			day: '2026-11-18',
			value: 79.8
		});
	});

	it('is null for every slot with no weigh-in at all', () => {
		expect(slotPoints(slots, new Map(), T, null)).toEqual([null, null, null, null]);
	});
});

describe('a steady weight, a year of one weigh-in a day (A)', () => {
	const view = viewOf({ weighIns: A });
	const screen = weightScreen(view);

	it('is a history on the weight view, named for it', () => {
		expect(screen).toMatchObject({
			view: 'weight',
			stage: 'history',
			label: 'Body weight',
			window: null,
			state: null,
			rows: [],
			more: null
		});
	});

	it('says the weight held, since the month of the chart’s first point', () => {
		// The first point is the trend on the Sunday of T−20's week (1 November): November.
		expect(screen.statement).toBe(`Your weight has held at ${kg('80.0')} since November`);
	});

	it('draws one line of the trend, a point a week from the first Monday, null before it began', () => {
		const data = lineOf(view);
		expect(data).toMatchObject({ title: 'Body weight trend', unit: 'kg', plain: true });
		expect(data.slots).toHaveLength(13);
		expect(data.slots[0]).toMatchObject({ tick: '24 Aug', label: 'Week of 24 Aug' });
		expect(data.slots.some((s) => s.inProgress)).toBe(false);
		expect(data.series).toHaveLength(1);
		expect(data.series[0]).toMatchObject({ key: 'trend', label: 'Trend' });
		// Nine weeks of nothing, then the four weeks since the weigh-ins began, each at 80.0.
		expect(trendPoints(view)).toEqual([...Array(9).fill(null), 80, 80, 80, 80]);
		expect(data.series[0]!.points.at(-1)).toEqual({ value: 80, text: '80.0' });
	});

	it('ends at the first point’s month and now, and has no guide without a goal', () => {
		expect(screen.chart).toMatchObject({
			body: 'line',
			title: 'Body weight trend',
			from: `${kg('80.0')} in November`,
			to: `${kg('80.0')} now`,
			summary: `From ${kg('80.0')} in November to ${kg('80.0')} now`
		});
		expect('guide' in lineOf(view)).toBe(false);
	});

	it('lists the two newest weigh-ins as rows, with their words, then Earlier entries and Set a goal', () => {
		expect(screen.weight!.rows).toEqual([
			{
				kind: 'entry',
				id: 20,
				day: day(-1),
				weight: 80,
				name: 'Tuesday 17 November',
				value: kg('80.0')
			},
			{
				kind: 'entry',
				id: 19,
				day: day(-2),
				weight: 80,
				name: 'Monday 16 November',
				value: kg('80.0')
			},
			{ kind: 'link', key: 'earlier', name: 'Earlier entries', href: '/progress/weight' },
			// No goal (v2/18f): the goal sheet, from today's trend.
			{ kind: 'goal', name: 'Set a goal', answer: 'A weight and a date', hold: true }
		]);
	});

	it('draws the two newest as the home’s button rows: a day, a weight, the entry’s id as key', () => {
		expect(screen.weight!.entries).toEqual([
			expect.objectContaining({
				key: '20',
				testid: 'weigh-in',
				name: 'Tuesday 17 November',
				value: kg('80.0'),
				change: null,
				label: `Tuesday 17 November, ${kg('80.0')}`,
				href: null,
				dataValue: 80,
				data: { day: day(-1) }
			}),
			expect.objectContaining({
				key: '19',
				testid: 'weigh-in',
				label: `Monday 16 November, ${kg('80.0')}`,
				data: { day: day(-2) }
			})
		]);
	});

	it('gives its sheets what they start from', () => {
		expect(screen.weight).toMatchObject({
			unit: 'kg',
			today: T,
			range: [25, 350],
			tolerance: 0.5,
			trend: 80,
			goal: null,
			goalName: null,
			phase: null,
			log: 'Log today’s weight'
		});
		expect(screen.weight!.recent).toHaveLength(20);
		expect(screen.weight!.recent[0]).toEqual({ id: 20, day: day(-1), weight: 80 });
	});

	it('explains the trend, with its figures and the table of the chart', () => {
		expect(screen.how.method.map((m) => m.testid)).toEqual(['method-trend']);
		expect(screen.how.lines).toEqual([]);
		const byKey = Object.fromEntries(screen.how.figures.map((f) => [f.testid, f]));
		expect(byKey['figure-weight-trend']).toMatchObject({
			name: 'Trend today',
			value: kg('80.0'),
			dataValue: 80
		});
		expect(byKey['figure-weight-latest']).toMatchObject({
			name: 'Latest weigh-in',
			value: kg('80.0'),
			notes: [{ text: 'Tuesday 17 November' }]
		});
		expect(byKey['figure-weight-highest']).toMatchObject({
			notes: [{ text: 'Thursday 29 October' }]
		});
		expect(byKey['figure-weight-change']).toMatchObject({
			name: 'Change in these weeks',
			value: kg('0.0'),
			dataValue: 0,
			notes: [{ text: 'Since the week of 26 Oct' }]
		});
		expect(Object.keys(byKey)).not.toContain('figure-weight-goal');
		expect(screen.how.twins).toHaveLength(1);
		const twin = screen.how.twins[0]!;
		expect(twin).toMatchObject({
			testid: 'chart-weight',
			title: 'Body weight trend',
			label: 'See the numbers'
		});
		expect(twin.table.rowHeader).toBe('Week');
		expect(twin.table.columns).toEqual([{ label: 'Trend', unit: 'kg' }]);
		expect(twin.table.rows).toHaveLength(13);
		expect(twin.table.rows[0]).toEqual({ label: 'Week of 24 Aug', values: [null] });
		expect(twin.table.rows.at(-1)).toEqual({ label: 'Week of 16 Nov', values: ['80.0'] });
	});

	it('has no two figures with one key', () => {
		const keys = screen.how.figures.map((f) => f.key);
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe('two weigh-ins are two rows in any period, and Earlier entries leads to the rest', () => {
	it('shows the two newest even when the period holds one or none', () => {
		const weighIns: [IsoDate, number][] = [
			[day(-60), 82],
			[day(-50), 81.5],
			[day(-40), 81],
			[day(-3), 80.2]
		];
		for (const period of ['4w', '12w', '26w', 'all'] as const) {
			const rows = weightScreen(viewOf({ weighIns, period })).weight!.rows;
			expect(rows.map((r) => (r.kind === 'entry' ? r.day : r.kind))).toEqual([
				day(-3),
				day(-40),
				'link',
				'goal'
			]);
		}
		const empty = weightScreen(viewOf({ weighIns: E, period: '4w' })).weight!.rows;
		expect(empty.map((r) => r.kind)).toEqual(['entry', 'entry', 'link', 'goal']);
	});

	it('leads to Weigh-ins over the period, the default left out, only past two weigh-ins', () => {
		const three: [IsoDate, number][] = [
			[day(-9), 81],
			[day(-5), 80.5],
			[day(-1), 80]
		];
		const link = (period: Period) =>
			weightScreen(viewOf({ weighIns: three, period })).weight!.rows.find((r) => r.kind === 'link');
		expect(link('12w')).toMatchObject({ href: '/progress/weight', name: 'Earlier entries' });
		expect(link('4w')).toMatchObject({ href: '/progress/weight?period=4w' });
		expect(link('all')).toMatchObject({ href: '/progress/weight?period=all' });
		expect(weighInsHref('26w')).toBe('/progress/weight?period=26w');
		// Two weigh-ins are both shown: there is nothing earlier.
		const two = weightScreen(viewOf({ weighIns: three.slice(1) })).weight!;
		expect(two.rows.map((r) => r.kind)).toEqual(['entry', 'entry', 'goal']);
		expect(two.entries).toHaveLength(2);
		expect(weightScreen(viewOf({ weighIns: [] })).weight!.entries).toEqual([]);
	});

	it('shows one row for one weigh-in, and names a day of another year with its year', () => {
		const screen = weightScreen(viewOf({ weighIns: [['2025-05-01', 85]], period: 'all' }));
		expect(screen.weight!.rows).toEqual([
			{
				kind: 'entry',
				id: 1,
				day: '2025-05-01',
				weight: 85,
				name: 'Thursday 1 May 2025',
				value: kg('85.0')
			},
			{ kind: 'goal', name: 'Set a goal', answer: 'A weight and a date', hold: true }
		]);
	});
});

describe('nothing logged yet (W5)', () => {
	const screen = weightScreen(viewOf({ weighIns: [] }));

	it('is one sentence at the foot, with what to do, and nothing else', () => {
		expect(screen).toMatchObject({
			stage: 'new',
			statement: 'No weight logged yet',
			chart: null,
			rows: [],
			state: {
				kind: 'new',
				statement: 'No weight logged yet',
				lead: 'Weigh in a few mornings a week, before you eat. After a week I can show you a trend.',
				rows: [],
				longer: null,
				testid: 'weight-intro'
			}
		});
		expect(screen.weight).toMatchObject({
			rows: [],
			recent: [],
			trend: null,
			goal: null,
			log: 'Log your first weight'
		});
	});

	it('has nothing to explain', () => {
		expect(screen.how).toEqual({ method: [], figures: [], lines: [], twins: [] });
	});
});

describe('no weigh-in in the period, some before (S3)', () => {
	const view = viewOf({ weighIns: E, period: '4w' });
	const screen = weightScreen(view);

	it('says the period, names the last weigh-in, and offers the next longer one', () => {
		expect(screen).toMatchObject({
			stage: 'new',
			statement: 'No weigh-ins in the last 4 weeks',
			chart: null,
			state: {
				kind: 'empty_period',
				statement: 'No weigh-ins in the last 4 weeks',
				lead: `Your last weigh-in was ${kg('80.0')}, on 9 October.`,
				rows: [],
				longer: { label: 'Look back over 12 weeks', href: '/progress?view=weight' },
				testid: 'weight-intro'
			}
		});
	});

	it('names a longer period in the link, after the default one', () => {
		expect(weightScreen(viewOf({ weighIns: E, period: '12w' })).state).toBeNull();
		const long = weightScreen(viewOf({ weighIns: [[day(-400), 85]], period: '26w' }));
		expect(long.state?.longer).toEqual({
			label: 'Look back over a year',
			href: '/progress?view=weight&period=52w'
		});
		const year = weightScreen(viewOf({ weighIns: [[day(-800), 85]], period: '52w' }));
		expect(year.state?.longer).toEqual({
			label: 'Look back over everything',
			href: '/progress?view=weight&period=all'
		});
	});

	it('keeps the rows, and the trend today for the sheets', () => {
		expect(screen.weight!.rows.map((r) => r.kind)).toEqual(['entry', 'entry', 'link', 'goal']);
		expect(screen.weight!.trend).toBe(80);
		expect(screen.weight!.log).toBe('Log today’s weight');
	});

	it('explains the trend alone, with no figure of the period', () => {
		expect(screen.how.method.map((m) => m.testid)).toEqual(['method-trend']);
		expect(screen.how.figures).toEqual([]);
		expect(screen.how.twins).toEqual([]);
	});

	it('keeps the goal’s figures when a goal is set', () => {
		const goal = { startOn: day(-60), startWeight: 82, targetOn: day(30), targetWeight: 78 };
		const withGoal = weightScreen(viewOf({ weighIns: E, period: '4w', goal }));
		expect(withGoal.statement).toBe('No weigh-ins in the last 4 weeks');
		expect(withGoal.how.figures.map((f) => f.testid)).toContain('figure-weight-goal');
		expect(withGoal.weight!.goal).toEqual({ targetWeight: 78, targetOn: day(30), startWeight: 82 });
	});
});

describe('the first week (C)', () => {
	const view = viewOf({ weighIns: C });
	const screen = weightScreen(view);

	it('counts down to a trend, with no chart and no state block', () => {
		expect(screen).toMatchObject({
			stage: 'first_week',
			statement: 'Five more days and I can show you a trend',
			chart: null,
			state: null
		});
		// The two weigh-ins, and Set a goal (v2/18f).
		expect(screen.weight!.rows.map((r) => r.kind)).toEqual(['entry', 'entry', 'goal']);
	});

	it('explains the trend only, without the goal and the table', () => {
		expect(screen.how.method.map((m) => m.testid)).toEqual(['method-trend']);
		expect(screen.how.twins).toEqual([]);
		expect(screen.how.figures.map((f) => f.testid)).toEqual([
			'figure-weight-trend',
			'figure-weight-latest',
			'figure-weight-highest',
			'figure-weight-lowest'
		]);
		const goal = weightScreen(
			viewOf({
				weighIns: C,
				goal: { startOn: day(-2), startWeight: 80, targetOn: day(80), targetWeight: 78 }
			})
		);
		expect(goal.statement).toBe('Five more days and I can show you a trend');
		expect(goal.how.method.map((m) => m.testid)).toEqual(['method-trend']);
		expect(goal.how.figures.map((f) => f.testid)).not.toContain('figure-weight-goal');
	});

	it('says no figure of a chart in a first week that crosses a Monday either', () => {
		// Sunday 15 November (the week of the 9th) to Tuesday 17th, today Wednesday: two weekly slots
		// hold a point, so a chart would have a line, and the first week draws none.
		const across = weightScreen(
			viewOf({
				weighIns: [
					[day(-3), 80.4],
					[day(-2), 80.2],
					[day(-1), 80.1]
				]
			})
		);
		expect(across.stage).toBe('first_week');
		expect(across.chart).toBeNull();
		expect(across.statement).toBe('Four more days and I can show you a trend');
		const ids = across.how.figures.map((f) => f.testid);
		expect(ids).not.toContain('figure-weight-change');
		expect(ids).toContain('figure-weight-trend');
		// The same weigh-ins a week on are a history, with the figure of the chart.
		const week = weightScreen(
			viewOf({
				weighIns: [
					[day(-9), 80.4],
					[day(-2), 80.2],
					[day(-1), 80.1]
				]
			})
		);
		expect(week.stage).toBe('history');
		expect(week.how.figures.map((f) => f.testid)).toContain('figure-weight-change');
	});

	it('ends the first week on the seventh day', () => {
		const week = (first: number) => weightScreen(viewOf({ weighIns: daily(first, -1) }));
		expect(week(-6).stage).toBe('first_week');
		expect(week(-6).statement).toBe('One more day and I can show you a trend');
		expect(week(-7).stage).toBe('history');
	});
});

describe('a stale weight (D)', () => {
	const view = viewOf({ weighIns: D });
	const screen = weightScreen(view);

	it('says since when, and the line stops at the last weigh-in', () => {
		expect(screen.statement).toBe('You haven’t weighed in since 8 November');
		expect(screen.stage).toBe('history');
		expect(screen.chart).toMatchObject({
			from: `${kg('80.0')} in October`,
			to: `${kg('80.0')} on 8 November`
		});
		// The last weigh-in is Sunday the 8th: the week of 2 Nov reads it, the weeks of the 9th and
		// the 16th have no point.
		const points = trendPoints(view);
		expect(points.slice(-2)).toEqual([null, null]);
		expect(points.slice(-3, -2)).toEqual([80]);
	});

	it('says its summary from its values, with the day of the last weigh-in', () => {
		expect(screen.chart!.summary).toBe(
			`From ${kg('80.0')} in October to ${kg('80.0')} on 8 November`
		);
	});

	it('says a goal’s verdict nowhere: the trend is old', () => {
		const goal = { startOn: day(-40), startWeight: 82, targetOn: day(70), targetWeight: 78 };
		const stale = weightScreen(viewOf({ weighIns: D, goal }));
		expect(stale.statement).toBe('You haven’t weighed in since 8 November');
		expect(stale.chart!.from).toBe(`${kg('80.0')} in October`);
	});

	it('reads the domain’s own rule: a stale trend has the status stale, with no verdict to say', () => {
		const goal = { startOn: day(-40), startWeight: 82, targetOn: day(70), targetWeight: 78 };
		const held = viewOf({ weighIns: D, goal });
		expect(held.goal?.status.verdict).toBe('stale');
		// A fresh trend on the same goal is judged, and says its pace needed in How.
		const fresh = viewOf({ weighIns: daily(-30, -1), goal });
		expect(fresh.goal?.status.verdict).toMatch(/^(on_track|ahead|behind)$/);
	});

	it('judges nothing in How: no pace needed, and no milestone ahead is judged on the old trend', () => {
		const goal = {
			startOn: day(-40),
			startWeight: 82,
			targetOn: day(70),
			targetWeight: 78,
			milestones: [
				{ day: day(-20), weight: 81 },
				{ day: day(10), weight: 80 },
				{ day: day(40), weight: 79 }
			]
		};
		const fresh = weightScreen(viewOf({ weighIns: daily(-20, -1), goal }));
		const stale = weightScreen(viewOf({ weighIns: D, goal }));
		const notes = (s: typeof stale) =>
			s.how.figures.filter((f) => f.testid === 'weight-milestone').map((f) => f.notes![0]!.text);
		// A fresh weight judges the two milestones still ahead, and says the pace it needs.
		expect(fresh.how.figures.map((f) => f.testid)).toContain('figure-weight-needed');
		expect(notes(fresh).slice(1)).not.toContain('Not judged yet');
		// A stale one does neither: the one already past keeps its Hit or Missed.
		expect(stale.how.figures.map((f) => f.testid)).not.toContain('figure-weight-needed');
		expect(notes(stale)[0]).toMatch(/^(Hit|Missed)$/);
		expect(notes(stale).slice(1)).toEqual(['Not judged yet', 'Not judged yet']);
		// The goal itself, which is no verdict, stays.
		expect(stale.how.figures.map((f) => f.testid)).toContain('figure-weight-goal');
	});
});

describe('a stale weight and the milestones whose days fell in the gap', () => {
	// D's last weigh-in is day(-10): the trend is read for a week after it (to day(-3)), and held after.
	const goal = {
		startOn: day(-40),
		startWeight: 82,
		targetOn: day(70),
		targetWeight: 78,
		milestones: [
			{ day: day(-20), weight: 81 },
			{ day: day(-5), weight: 80 },
			{ day: day(-3), weight: 80 },
			{ day: day(-2), weight: 80 },
			{ day: day(10), weight: 79 }
		]
	};
	const notes = weightScreen(viewOf({ weighIns: D, goal })).how.figures.filter(
		(f) => f.testid === 'weight-milestone'
	);

	it('judges a milestone whose day the trend was read for, and none that fell more than a week after the last weigh-in', () => {
		expect(notes.map((f) => [f.name, f.notes![0]!.text])).toEqual([
			[expect.stringContaining('Milestone,'), expect.stringMatching(/^(Hit|Missed)$/)],
			[expect.stringContaining('Milestone,'), expect.stringMatching(/^(Hit|Missed)$/)],
			// The 7th day after the last weigh-in is still read; the 8th is held.
			[expect.stringContaining('Milestone,'), expect.stringMatching(/^(Hit|Missed)$/)],
			[expect.stringContaining('Milestone,'), 'Not judged yet'],
			[expect.stringContaining('Milestone,'), 'Not judged yet']
		]);
	});
});

describe('a goal behind the plan (F)', () => {
	const view = viewOf({ weighIns: A, goal: F });
	const screen = weightScreen(view);

	it('says it is behind, by the goal’s month', () => {
		expect(screen.statement).toBe('You are behind the plan for 78 by January');
	});

	it('names the plan’s weight today at the start of the line', () => {
		expect(screen.chart).toMatchObject({
			from: 'The plan says 78.8 kg by now'.replace(' kg', `${NBSP}kg`),
			to: `${kg('80.0')} now`,
			summary: `From ${kg('80.0')} in November to ${kg('80.0')} now, against your goal’s line`
		});
	});

	it('draws the goal’s line under the trend, from the goal’s start', () => {
		const data = lineOf(view);
		// The goal begins on 28 October: the first slot (26 Oct) reads 1 November's line, the others follow it.
		expect(data.guide).toHaveLength(13);
		expect(data.guide!.slice(0, 9)).toEqual(Array(9).fill(null));
		const guide = data.guide!.slice(9) as number[];
		expect(guide.every((value) => value < 79 && value > 78.7)).toBe(true);
		expect([...guide].sort((a, b) => b - a)).toEqual(guide);
		expect(guide.at(-1)).toBe(78.78);
	});

	it('is null before the goal’s start and for a slot with no point', () => {
		// A goal that began later than the first point leaves the first points without a line.
		const late = viewOf({
			weighIns: A,
			goal: { startOn: day(-8), startWeight: 79, targetOn: day(70), targetWeight: 78 }
		});
		const guide = lineOf(late).guide!;
		const trend = trendPoints(late);
		expect(guide.map((g) => g === null)).toEqual([...Array(11).fill(true), false, false]);
		expect(trend.slice(9)).toEqual([80, 80, 80, 80]);
	});

	it('says the goal’s figures, and each way it is judged', () => {
		const byKey = Object.fromEntries(screen.how.figures.map((f) => [f.testid, f]));
		expect(byKey['figure-weight-goal']).toMatchObject({
			name: 'Goal',
			value: kg('78.0'),
			dataValue: 78,
			notes: [{ text: `By Wednesday 27 January, from ${kg('79.0')} on Wednesday 28 October` }]
		});
		expect(byKey['figure-weight-needed']).toMatchObject({
			name: 'Needed a week',
			value: `−0.2${NBSP}kg`
		});
		expect(screen.how.method.map((m) => m.testid)).toEqual([
			'method-trend',
			'method-on-course',
			'method-milestones'
		]);
		expect(screen.how.twins[0]!.table.columns).toEqual([
			{ label: 'Trend', unit: 'kg' },
			{ label: 'Goal line', unit: 'kg' }
		]);
		const last = screen.how.twins[0]!.table.rows.at(-1) as ChartTableRow;
		expect(last.values).toEqual(['80.0', '78.8']);
		expect(screen.weight!.goal).toEqual({ targetWeight: 78, targetOn: day(70), startWeight: 79 });
		// Goal, named by what it opens on (v2/18f); no row to set one, and no What next.
		expect(screen.weight!.goalName).toBe(`Goal, ${kg('78.0')} by 27 January`);
		expect(screen.weight!.rows.map((r) => r.kind)).toEqual(['entry', 'entry', 'link']);
	});
});

describe('a goal reached (G)', () => {
	const screen = weightScreen(viewOf({ weighIns: A, goal: G }));

	it('says it was reached, and how early', () => {
		expect(screen.statement).toBe('You reached 80, two weeks early');
	});

	it('draws the goal’s line, and the plan’s weight while the trend is past it', () => {
		// The trend (80.0) is further ahead of the line (80.67) than the tolerance: the plan's weight.
		expect(screen.chart!.from).toBe(`The plan says 80.7${NBSP}kg by now`);
		expect(screen.chart!.summary).toContain('against your goal’s line');
	});

	it('has no figure of the rate it no longer needs', () => {
		expect(screen.how.figures.map((f) => f.testid)).not.toContain('figure-weight-needed');
		expect(screen.how.figures.map((f) => f.testid)).toContain('figure-weight-goal');
	});
});

describe('a goal on course or ahead', () => {
	it('says on course when the trend is within the tolerance of the line', () => {
		const screen = weightScreen(
			viewOf({
				weighIns: A,
				goal: { startOn: day(-21), startWeight: 80.2, targetOn: day(70), targetWeight: 79.4 }
			})
		);
		expect(screen.statement).toBe('You are on course for 79.4 by January');
		expect(screen.chart!.from).toBe(`${kg('80.0')} in November`);
	});

	it('says ahead of the plan, and names the plan’s weight', () => {
		const screen = weightScreen(
			viewOf({
				weighIns: A,
				goal: { startOn: day(-21), startWeight: 84, targetOn: day(70), targetWeight: 78 }
			})
		);
		expect(screen.statement).toBe('You are ahead of the plan for 78 by January');
		expect(screen.chart!.from).toMatch(/^The plan says \d+\.\d.kg by now$/);
	});
});

describe('a goal with no verdict', () => {
	it('is the weight’s own sentence, and the goal stays in the sheets’ start', () => {
		// The goal starts more than 30 days after the last weigh-in: nothing to judge it on.
		const goal = { startOn: day(40), startWeight: 80, targetOn: day(120), targetWeight: 78 };
		const screen = weightScreen(viewOf({ weighIns: A, goal }));
		expect(screen.statement).toBe(`Your weight has held at ${kg('80.0')} since November`);
		expect(screen.weight!.goal).toEqual({ targetWeight: 78, targetOn: day(120), startWeight: 80 });
		expect(screen.chart!.from).toBe(`${kg('80.0')} in November`);
		// Its figures still say the goal, and no verdict is said of it.
		expect(screen.how.figures.map((f) => f.testid)).toContain('figure-weight-goal');
		expect(screen.how.figures.map((f) => f.testid)).not.toContain('figure-weight-needed');
	});
});

describe('the weight’s own change, down and up', () => {
	const falling: [IsoDate, number][] = Array.from({ length: 40 }, (_, i) => [
		day(-40 + i),
		85 - i * 0.1
	]);

	it('says down by the chart’s first and last points', () => {
		const view = viewOf({ weighIns: falling });
		const points = trendPoints(view).filter((p) => p !== null) as number[];
		const change = Math.abs(points.at(-1)! - points[0]!).toFixed(1);
		expect(weightScreen(view).statement).toMatch(
			new RegExp(`^You are down ${change}.kg since (September|October)$`)
		);
	});

	it('says up for a rising weight, and the figure of the change is the sentence’s own', () => {
		const rising = falling.map(([d, v]): [IsoDate, number] => [d, 160 - v]);
		const screen = weightScreen(viewOf({ weighIns: rising }));
		const change = screen.how.figures.find((f) => f.testid === 'figure-weight-change')!;
		expect(screen.statement).toMatch(/^You are up /);
		expect(change.value).toMatch(/^\+/);
		expect(screen.statement).toContain(change.value!.slice(1));
	});
});

describe('the weight in pounds', () => {
	const lb = (weighIns: [IsoDate, number][], extra: Partial<Setup> = {}) =>
		weightScreen(viewOf({ weighIns, unit: 'lb', ...extra }));
	const steady = daily(-20, -1, 176);

	it('says every figure in pounds, and the sheets’ range and tolerance in pounds', () => {
		const screen = lb(steady);
		expect(screen.statement).toBe(`Your weight has held at 176.0${NBSP}lb since November`);
		expect(screen.chart!.to).toBe(`176.0${NBSP}lb now`);
		expect(screen.weight).toMatchObject({ unit: 'lb', range: [55, 770], tolerance: 1 });
		expect(screen.weight!.rows[0]).toMatchObject({ value: `176.0${NBSP}lb` });
		expect(lineOf(viewOf({ weighIns: steady, unit: 'lb' })).unit).toBe('lb');
		expect(screen.how.twins[0]!.table.columns[0]).toEqual({ label: 'Trend', unit: 'lb' });
	});

	it('judges a goal within a pound, and says so in How', () => {
		const screen = lb(steady, {
			goal: { startOn: day(-21), startWeight: 177, targetOn: day(70), targetWeight: 172 }
		});
		expect(screen.how.method.find((m) => m.testid === 'method-on-course')!.text).toContain(
			`within 1${NBSP}lb of that line`
		);
		expect(screen.statement).toBe('You are on course for 172 by January');
	});
});

describe('the chart with too little to draw', () => {
	it('has none with one point, however old its weigh-in', () => {
		// Eight days of weigh-ins reach two weeks: two points, a chart.
		expect(weightScreen(viewOf({ weighIns: daily(-8, -1) })).chart).not.toBeNull();
		// One weigh-in 8 days ago is a history of one point, stale: the sentence says since when.
		const view = viewOf({ weighIns: [[day(-8), 80]] });
		const screen = weightScreen(view);
		expect(screen.stage).toBe('history');
		expect(screen.chart).toBeNull();
		expect(screen.statement).toBe('You haven’t weighed in since 10 November');
		// The table twin is the chart's numbers: with no chart there is no table (one point is one row
		// of "See the numbers" beside a screen that draws nothing).
		expect(screen.how.twins).toEqual([]);
	});

	it('says the weight itself with one point and no goal', () => {
		// One weigh-in a week ago is not stale yet, and one point is no line.
		const screen = weightScreen(viewOf({ weighIns: [[day(-7), 80]], period: '4w' }));
		expect(screen.chart).toBeNull();
		expect(screen.statement).toBe(`Your weight is ${kg('80.0')}`);
	});
});

describe('Everything over more than two years', () => {
	// One weigh-in a week, on Mondays, from 2023-10-02 to this week.
	const mondays: [IsoDate, number][] = [];
	for (let d = '2023-10-02'; d <= '2026-11-16'; d = addDays(d, 7)) mondays.push([d, 80]);
	const view = viewOf({ weighIns: mondays, period: 'all' });
	const screen = weightScreen(view);

	it('is by month, a point a month, the line ending in this month', () => {
		const data = lineOf(view);
		expect(data.slots[0]).toMatchObject({ tick: 'Oct', label: 'Oct 2023' });
		expect(data.slots.at(-1)).toMatchObject({ label: 'Nov 2026' });
		expect(data.slots).toHaveLength(38);
		const points = trendPoints(view);
		expect(points.every((p) => p === 80)).toBe(true);
		expect(screen.how.twins[0]!.table.rowHeader).toBe('Month');
	});

	it('names the first month with its year, and says the change since the month', () => {
		expect(screen.chart!.from).toBe(`${kg('80.0')} in October 2023`);
		expect(screen.statement).toBe(`Your weight has held at ${kg('80.0')} since October 2023`);
		const change = screen.how.figures.find((f) => f.testid === 'figure-weight-change')!;
		expect(change.notes).toEqual([{ text: 'Since Oct 2023' }]);
	});
});

describe('milestones and the figures about the goal', () => {
	const goal = {
		startOn: day(-40),
		startWeight: 84,
		targetOn: day(80),
		targetWeight: 78,
		milestones: [
			{ day: day(-20), weight: 82 },
			{ day: day(40), weight: 80 }
		]
	};
	const screen = weightScreen(viewOf({ weighIns: daily(-30, -1, 81.4), goal }));

	it('lists each milestone with its weight and how it stands', () => {
		const rows = screen.how.figures.filter((f) => f.testid === 'weight-milestone');
		expect(rows.map((r) => [r.name, r.value, r.notes![0]!.text])).toEqual([
			[`Milestone, Thursday 29 October`, kg('82.0'), expect.stringMatching(/^(Hit|Missed)$/)],
			[`Milestone, Monday 28 December`, kg('80.0'), expect.any(String)]
		]);
		expect(rows[0]!.dataValue).toBe(82);
	});

	it('keeps each figure’s test id and the order the spec lists them in', () => {
		const ids = screen.how.figures.map((f) => f.testid);
		expect(ids.slice(0, 2)).toEqual(['figure-weight-trend', 'figure-weight-latest']);
		expect(ids.indexOf('figure-weight-goal')).toBeGreaterThan(ids.indexOf('figure-weight-change'));
		expect(ids.filter((id) => id === 'weight-milestone')).toHaveLength(2);
		const keys = screen.how.figures.map((f) => f.key);
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe('the sheets’ start and the phase', () => {
	it('passes the profile’s phase, and the trend today', () => {
		const screen = weightScreen(viewOf({ weighIns: A, phase: 'maintenance' }));
		expect(screen.weight).toMatchObject({ phase: 'maintenance', trend: 80 });
	});

	it('gives the weight view’s own link, the default period left out', () => {
		expect(weightHref('12w')).toBe('/progress?view=weight');
		expect(weightHref('4w')).toBe('/progress?view=weight&period=4w');
		expect(weightHref('all')).toBe('/progress?view=weight&period=all');
	});
});

describe('the goal’s way on: Goal, Set a goal and What next (v2/18f)', () => {
	const kinds = (screen: ReturnType<typeof weightScreen>) => screen.weight!.rows.map((r) => r.kind);
	const goalRow = (screen: ReturnType<typeof weightScreen>) =>
		screen.weight!.rows.find((r) => r.kind === 'goal');

	it('offers Set a goal with no goal, and no Goal', () => {
		const screen = weightScreen(viewOf({ weighIns: A }));
		expect(goalRow(screen)).toEqual({
			kind: 'goal',
			name: 'Set a goal',
			answer: 'A weight and a date',
			hold: true
		});
		expect(screen.weight!.goalName).toBeNull();
	});

	it('gives the home the rows after the entries as ListRow’s props', () => {
		expect(weightScreen(viewOf({ weighIns: A })).weight!.more).toEqual([
			{ title: 'Earlier entries', href: '/progress/weight', 'data-testid': 'weight-earlier' },
			{
				title: 'Set a goal',
				value: 'A weight and a date',
				'aria-haspopup': 'dialog',
				'data-testid': 'weight-goal-row'
			}
		]);
		// Behind the goal: Earlier entries alone.
		expect(weightScreen(viewOf({ weighIns: A, goal: F })).weight!.more).toEqual([
			{ title: 'Earlier entries', href: '/progress/weight', 'data-testid': 'weight-earlier' }
		]);
	});

	it('offers What next once the goal is reached, beside Goal', () => {
		const screen = weightScreen(viewOf({ weighIns: A, goal: G }));
		expect(screen.statement).toBe('You reached 80, two weeks early');
		expect(goalRow(screen)).toEqual({
			kind: 'goal',
			name: 'What next',
			answer: 'Hold here or a new goal',
			hold: true
		});
		expect(screen.weight!.goalName).toBe(`Goal, ${kg('80.0')} by 8 December`);
		expect(screen.weight!.more.at(-1)).toMatchObject({
			title: 'What next',
			value: 'Hold here or a new goal'
		});
	});

	it('offers no What next while the sentence does not say reached: stale, or its first week', () => {
		// The weight stopped ten days ago at the goal's weight: the sentence says since when.
		const stale = weightScreen(viewOf({ weighIns: D, goal: { ...G, startOn: day(-45) } }));
		expect(stale.statement).toMatch(/^You haven’t weighed in since/);
		expect(kinds(stale)).toEqual(['entry', 'entry', 'link']);
		expect(stale.weight!.goalName).toBe(`Goal, ${kg('80.0')} by 8 December`);
		const first = weightScreen(
			viewOf({
				weighIns: C,
				goal: { startOn: day(-2), startWeight: 82, targetOn: day(20), targetWeight: 80 }
			})
		);
		expect(kinds(first)).toEqual(['entry', 'entry']);
	});

	it('keeps Goal, and offers nothing new, in an empty period with a goal', () => {
		const goal = { startOn: day(-60), startWeight: 82, targetOn: day(30), targetWeight: 78 };
		const screen = weightScreen(viewOf({ weighIns: E, period: '4w', goal }));
		expect(kinds(screen)).toEqual(['entry', 'entry', 'link']);
		expect(screen.weight!.goalName).toBe(`Goal, ${kg('78.0')} by 18 December`);
	});

	it('draws nothing of the goal with no weigh-in, a goal or none', () => {
		const none = weightScreen(viewOf({ weighIns: [] }));
		expect(none.weight!.rows).toEqual([]);
		expect(none.weight!.more).toEqual([]);
		expect(none.weight!.goalName).toBeNull();
		const kept = weightScreen(viewOf({ weighIns: [], goal: F }));
		expect(kept.weight!.goalName).toBeNull();
		expect(kept.weight!.more).toEqual([]);
	});

	it('names Goal in the owner’s unit, with the year of a far day', () => {
		const lb = weightScreen(
			viewOf({
				weighIns: daily(-20, -1, 176),
				unit: 'lb',
				goal: { startOn: day(-21), startWeight: 180, targetOn: '2028-03-28', targetWeight: 170 }
			})
		);
		expect(lb.weight!.goalName).toBe(`Goal, 170.0${NBSP}lb by 28 March 2028`);
	});
});
