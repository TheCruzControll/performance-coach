/**
 * Progress → Strength as one screen (screens/strength.ts, spec v2/14 6.1 and 7), built from a
 * hand-made strength dashboard in kg: the sentence from the strength verdict over the key lifts,
 * the lead lift's plain line and its ends in words, the first five lifts as rows with their kept
 * hooks, Look closer (muscle groups, weekly volume, effort, new records, all lifts) with their
 * answers and twins, How it's worked out, and the states: nothing yet, the first week and an empty
 * period. The verdict is the domain's own (disciplineVerdict), as the overview builds it.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { MetricId } from '#lib/domain/analytics/metrics.ts';
import { periodWindow, trendWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { TrendFigures, TrendResult } from '#lib/domain/analytics/trend.ts';
import { convertWeight, roundEstimate } from '#lib/domain/units.ts';
import type {
	Figure,
	GroupWeekFigure,
	KeyLiftFigure,
	ShownPoint,
	StrengthDashboard
} from '#lib/server/services/analytics/strength.ts';
import ProgressScreenView from '../ProgressScreen.svelte';
import type { Closer, ProgressScreen, Twin } from '../screen.ts';
import { LIFT_ROWS, strengthScreen } from './strength.ts';

/** A Wednesday: Monday to Wednesday are the week in progress. */
const TODAY = '2026-11-04';
const TODAY_MONDAY = '2026-11-02';
const FIRST = '2025-01-06';
const N = '\u00a0';

const FIGURES: TrendFigures = {
	method: 'theil-sen+mann-kendall/1',
	n: 12,
	spanDays: 77,
	slopePerWeek: 1,
	change: 7,
	changePct: 5,
	noise: 1,
	minChange: 2,
	p: 0.01,
	outliers: []
};
const rising: TrendResult = { verdict: 'real_trend', direction: 'up', good: true, ...FIGURES };
const steady: TrendResult = { verdict: 'normal_variation', ...FIGURES };
const short = (have: number): TrendResult => ({
	verdict: 'insufficient_data',
	required: { points: 6, days: 21 },
	needs: { points: 6 - have, days: 0 },
	...FIGURES,
	n: have
});

const addWeeks = (monday: string, n: number) =>
	new Date(Date.parse(`${monday}T00:00:00Z`) + n * 7 * 86_400_000).toISOString().slice(0, 10);

/**
 * The period's complete weeks, then this week, flagged; text as the service gives it (kg).
 * `values` ends with this week; the last of its complete weeks are the period's.
 */
function weekly(period: Period, values: (number | null)[], unit = 'kg'): ShownPoint[] {
	const window = periodWindow(TODAY, period, FIRST);
	const count = window.weeks!.count;
	const complete = values.slice(0, -1).slice(-count);
	const weeks = [...Array<number | null>(count - complete.length).fill(null), ...complete];
	const text = (value: number | null) => (value === null ? null : `${value}${N}${unit}`);
	return [
		...weeks.map((value, i) => ({
			at: addWeeks(window.weeks!.from, i),
			value,
			text: text(value),
			inProgress: false
		})),
		{
			at: window.inProgress.weekStart,
			value: values.at(-1) ?? null,
			text: text(values.at(-1) ?? null),
			inProgress: true
		}
	];
}

function figure(period: Period, metric: MetricId, parts: Partial<Figure> = {}): Figure {
	const window = periodWindow(TODAY, period, FIRST);
	return {
		metric,
		label: metric,
		kind: metric === 'e1rm' ? 'estimated' : 'calculated',
		method: `How ${metric} is worked out.`,
		caveat: null,
		availability: { ready: true },
		value: null,
		comparison: {
			metric,
			value: null,
			previous: null,
			delta: null,
			pct: null,
			change: null,
			words: ''
		},
		trend: { metric, window: trendWindow(window), result: rising },
		goodness: null,
		series: weekly(period, Array(13).fill(null)),
		...parts
	};
}

interface LiftInput {
	id: string;
	name: string;
	values: (number | null)[];
	trend?: TrendResult;
}

const LIFTS: LiftInput[] = [
	{
		id: 'squat',
		name: 'Back squat',
		values: [100, 102.5, null, 105, 107.5, 110, 112.5, 115, 117.5, 120, 125, 130, 140]
	},
	{
		id: 'bench',
		name: 'Bench press',
		values: [80, 80, 80, 80, 80, 80, 80, 80, 80, 80, 80, 80, null],
		trend: steady
	}
];

function liftOf(period: Period, input: LiftInput): KeyLiftFigure {
	const series = weekly(period, input.values);
	const done = series.filter((p) => !p.inProgress && p.value !== null).map((p) => p.value!);
	return {
		...figure(period, 'e1rm', {
			value: done.length ? { text: `${Math.max(...done)}${N}kg`, value: Math.max(...done) } : null,
			series,
			trend: {
				metric: 'e1rm',
				window: trendWindow(periodWindow(TODAY, period, FIRST)),
				result: input.trend ?? rising
			}
		}),
		exerciseId: input.id,
		name: input.name,
		baselineLift: null,
		markers: []
	};
}

function groupWeek(period: Period, i: number, inProgress = false): GroupWeekFigure {
	const window = periodWindow(TODAY, period, FIRST);
	return {
		weekStart: inProgress ? window.inProgress.weekStart : addWeeks(window.weeks!.from, i),
		inProgress,
		source: 'block',
		label: 'From the profile this block was planned with',
		band: 'the 10–20 that suits building muscle',
		volumeFactor: i === 7 ? 0.6 : 1,
		groups: [
			{ group: 'chest', sets: 12, target: [10, 20], status: 'within', planned: 12, goodness: null },
			{ group: 'quads', sets: 8, target: [10, 20], status: 'below', planned: 10, goodness: null },
			{ group: 'biceps', sets: 6, target: null, status: 'no_target', planned: 6, goodness: null }
		]
	};
}

/** Twelve weeks of lifting in kg; `lifts` the key lifts, in the service's order. */
function dashboard(
	parts: Partial<StrengthDashboard> = {},
	period: Period = '12w',
	lifts: LiftInput[] = LIFTS
): StrengthDashboard {
	const window = periodWindow(TODAY, period, FIRST);
	const weekly13 = (values: (number | null)[]) => weekly(period, values);
	const tonnage = (values: (number | null)[], soFar: number | null) => ({
		...figure(period, 'tonnage', {
			label: 'Tonnage',
			series: weekly13(values),
			value: { text: `1,000${N}kg`, value: 1000 },
			comparison: {
				metric: 'tonnage',
				value: 1000,
				previous: 900,
				delta: 100,
				pct: 11,
				change: 'better',
				words: ''
			}
		}),
		soFar: { metric: 'tonnage' as const, value: soFar, lastWeek: null, text: '' }
	});
	return {
		window,
		firstActivity: FIRST,
		firstOf: FIRST,
		trendWindow: trendWindow(window),
		units: { weight: 'kg', distance: 'km' },
		keyLifts: lifts.map((lift) => liftOf(period, lift)),
		tonnage: tonnage([...Array(12).fill(1000), 400], 400),
		hardSets: {
			...figure(period, 'hard_sets', {
				series: weekly(period, [...Array(12).fill(16.5), 6], 'sets'),
				value: { text: `16.5${N}sets`, value: 16.5 }
			}),
			soFar: { metric: 'hard_sets', value: 6, lastWeek: null, text: '' }
		},
		muscleGroups: {
			...figure(period, 'group_sets'),
			weeks: [
				...Array.from({ length: window.weeks!.count }, (_, i) => groupWeek(period, i)),
				groupWeek(period, 0, true)
			]
		},
		rpe: {
			average: figure(period, 'avg_rpe', { value: { text: `RPE${N}8`, value: 8 } }),
			deviation: figure(period, 'rpe_deviation', {
				value: { text: `+0.5${N}RPE`, value: 0.5 },
				goodness: { level: 'good', words: 'On target' }
			}),
			byLift: [
				{
					...{ exerciseId: 'squat', name: 'Back squat', rated: 36 },
					average: { text: '7.8', value: 7.8 },
					deviation: { text: '+0.5', value: 0.5 },
					deviations: 36,
					againstTarget: { actual: 8.5, target: 8 }
				},
				{
					...{ exerciseId: 'curl', name: 'Dumbbell curl', rated: 30 },
					average: { text: '8', value: 8 },
					deviation: null,
					deviations: 0,
					againstTarget: null
				}
			]
		},
		prs: {
			total: 11,
			items: [
				{
					...{ kind: 'rep_max', label: 'Rep max', workoutId: 'w-12', on: '2026-10-26' },
					...{ setId: 's-1', reps: 5, value: 127.5, estimated: false },
					previous: { value: 125, on: '2026-10-19', workoutId: 'w-11' },
					...{ exerciseId: 'squat', name: 'Back squat' },
					...{ text: `127.5${N}kg`, previousText: `125${N}kg` }
				}
			] as StrengthDashboard['prs']['items']
		},
		...parts
	};
}

const closer = (screen: ProgressScreen, key: string): Closer =>
	screen.more!.closers.find((c) => c.key === key)!;

/** Every twin on the screen: How's and each Look closer's. */
const allTwins = (screen: ProgressScreen): Twin[] => [
	...screen.how.twins,
	...(screen.more?.closers.flatMap((c) => c.twins) ?? [])
];

describe('strengthScreen, a history', () => {
	const screen = strengthScreen(dashboard());

	it('says the strength verdict over the key lifts: one up, one stalled', () => {
		expect(screen).toMatchObject({ view: 'strength', stage: 'history', label: 'Strength' });
		expect(screen.statement).toBe('One of your two main lifts is up, and the other is holding');
		expect(screen.state).toBeNull();
		expect(screen.window).toBeNull();
	});

	it('draws the lead lift’s complete estimates as a plain line, its ends named and in words', () => {
		const chart = screen.chart!;
		expect(chart.body).toBe('line');
		expect(chart.title).toBe('Back squat, estimated max');
		expect(chart.from).toBe(`Back squat, 100${N}kg in August`);
		expect(chart.to).toBe(`130${N}kg now`);
		expect(chart.data.plain).toBe(true);
		// Twelve complete weeks, the missed one a gap, and no week in progress.
		expect(chart.data.slots).toHaveLength(12);
		expect(chart.data.slots.some((slot) => slot.inProgress)).toBe(false);
	});

	it('says the lead lift as numbers: every slot newest first, this week strong, a missed week a gap', () => {
		const numbers = screen.numbers!;
		expect(numbers.title).toBe('Week by week');
		expect(numbers.lead).toBe('Your estimated back squat max each week');
		// Twelve complete weeks, then this one: the chart's twin's slots, not the plain line's.
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows.every((r) => r.testid === 'numbers-row')).toBe(true);
		const [now, last, ...older] = numbers.rows;
		expect(now).toMatchObject({
			name: 'This week',
			value: `140${N}kg`,
			label: `This week, 140${N}kg`,
			dataValue: 140,
			strong: true,
			data: { 'in-progress': 'true' }
		});
		// Last week's Monday, as '26 October' (the period stays in one year).
		expect(last).toMatchObject({ name: '26 October', value: `130${N}kg`, dataValue: 130 });
		expect(last!.strong).toBeUndefined();
		expect(older.some((r) => r.strong || r.data)).toBe(false);
		// The missed week says what did not happen, quietly, and has no number.
		const gap = numbers.rows.find((r) => r.dataValue === null)!;
		expect(gap).toMatchObject({
			name: '24 August',
			value: 'No back squat this week',
			valueTone: 'quiet'
		});
		// Each number is the twin's cell for that week, oldest first there.
		const twin = screen.how.twins[0]!.table.rows;
		expect(twin).toHaveLength(13);
		[...numbers.rows].reverse().forEach((r, i) => {
			const cell = twin[i]!.values[0];
			expect(r.dataValue === null ? null : String(r.dataValue), r.name).toBe(
				cell === null || cell === undefined ? null : cell.replace(/,.*$/, '')
			);
		});
	});

	it('lists each key lift as a link with its best and its change, under the kept hooks', () => {
		expect(screen.wide).toBe(false);
		const [squat, bench] = screen.rows;
		expect(squat).toMatchObject({
			testid: 'key-lift',
			valueTestid: 'best-e1rm',
			name: 'Back squat',
			value: `130${N}kg`,
			change: '+30',
			label: `Back squat, best 130${N}kg, up 30${N}kg`,
			href: '/progress/exercises/squat',
			dataValue: 130,
			data: { exercise: 'squat' }
		});
		expect(bench).toMatchObject({ change: 'level', label: `Bench press, best 80${N}kg, level` });
	});

	it('says too soon for a lift without a trend yet', () => {
		const lifts = [{ ...LIFTS[0]!, trend: short(2) }];
		const [squat] = strengthScreen(dashboard({}, '12w', lifts)).rows;
		expect(squat!.change).toBe('too soon');
		expect(strengthScreen(dashboard({}, '12w', lifts)).statement).toBe(
			'Four more weeks and your back squat has a trend'
		);
	});

	it('looks closer at muscle groups, weekly volume, effort and new records, in Paper’s order', () => {
		expect(screen.more?.closers.map((c) => [c.key, c.testid, c.answer])).toEqual([
			['muscle-groups', 'strength-groups', 'Quads is low'],
			['volume', 'strength-volume', '16.5 hard sets'],
			['effort', 'strength-rpe', 'On target'],
			['records', 'strength-prs', '11 in 12 weeks'],
			// The period's other lift (its RPE was read), under All lifts.
			['all-lifts', undefined, null]
		]);
	});

	it('gives each closer its figures, lines and twins under their kept test ids', () => {
		const groups = closer(screen, 'muscle-groups');
		expect(groups.rows.map((r) => [r.name, r.value, r.change])).toEqual([
			['Chest', `12${N}sets`, 'Within range'],
			['Quads', `8${N}sets`, 'Below range']
		]);
		expect(groups.lines.map((l) => l.text)).toContain(
			'Week of 26 Oct · From the profile this block was planned with'
		);
		expect(groups.lines.map((l) => l.text)).toContain(`No range: Biceps 6 sets`);
		expect(groups.twins.map((t) => t.testid)).toEqual(['chart-groups', 'range-weeks']);

		const volume = closer(screen, 'volume');
		expect(volume.rows.map((r) => [r.testid, r.dataValue])).toEqual([
			['tile-tonnage', 1000],
			['tile-hard_sets', 16.5]
		]);
		expect(volume.twins.map((t) => t.testid)).toEqual(['chart-tonnage', 'chart-hard_sets']);
		expect(volume.twins[0]!.table.rows).toHaveLength(13);

		const effort = closer(screen, 'effort');
		expect(effort.rows.map((r) => r.testid)).toEqual(['tile-avg-rpe', 'tile-rpe-deviation']);
		expect(effort.twins.map((t) => t.testid)).toEqual(['chart-rpe']);

		const records = closer(screen, 'records');
		expect(records.rows).toHaveLength(1);
		expect(records.rows[0]).toMatchObject({
			testid: 'strength-pr',
			name: 'Back squat · Rep max · 5',
			value: `127.5${N}kg`,
			dataValue: 127.5,
			href: '/progress/exercises/squat',
			notes: [{ text: `was 125${N}kg · 26 Oct` }]
		});
		expect(records.lines).toEqual([
			{ text: 'The latest 1 of 11 records in these weeks', testid: 'strength-pr-total' }
		]);
	});

	it('works it out: the method, each lift’s verdict, the context, and every lift’s twin', () => {
		expect(screen.how.method.map((m) => m.term)).toEqual([
			'Up, level or down',
			'Estimated max',
			'Hard sets',
			'Weekly tonnage',
			'Hard sets per muscle group',
			'Average RPE',
			'RPE against target'
		]);
		expect(screen.how.figures.map((f) => [f.name, f.value])).toEqual([
			['Strength', 'Holding steady'],
			['Back squat', 'Real improvement'],
			['Bench press', 'Normal variation']
		]);
		expect(screen.how.lines).toEqual([
			{
				text: 'Last 12 weeks · Compared with the 12 weeks before',
				testid: 'strength-context'
			}
		]);
		expect(screen.how.twins.map((t) => [t.testid, t.label])).toEqual([
			['chart-lift', 'Back squat · estimated 1RM, as numbers'],
			['chart-lift', 'Bench press · estimated 1RM, as numbers']
		]);
	});

	it('never repeats a column label in a twin, which ChartTable keys its columns by', () => {
		for (const twin of allTwins(screen)) {
			const labels = twin.table.columns.map((c) => c.label);
			expect(new Set(labels).size, twin.title).toBe(labels.length);
		}
	});
});

describe('strengthScreen, more lifts than rows', () => {
	it('draws five lifts as rows and puts a sixth under All lifts, first, keeping its hooks', () => {
		const names = ['Back squat', 'Bench press', 'Deadlift', 'Overhead press', 'Row', 'Split squat'];
		const lifts = names.map((name, i) => ({
			...LIFTS[0]!,
			id: i === 0 ? 'squat' : `lift-${i}`,
			name
		}));
		const screen = strengthScreen(dashboard({}, '12w', lifts));
		expect(screen.rows).toHaveLength(LIFT_ROWS);
		expect(screen.statement).toBe('All six of your main lifts are up');
		const all = closer(screen, 'all-lifts');
		expect(all.rows.map((r) => [r.testid, r.valueTestid, r.name])).toEqual([
			['key-lift', 'best-e1rm', 'Split squat']
		]);
		// The rest of the period's lifts are links to their pages.
		expect(all.links).toEqual([
			{ testid: 'other-lift', title: 'Dumbbell curl', href: '/progress/exercises/curl' }
		]);
	});
});

describe('strengthScreen, a pound owner', () => {
	it('says a lift’s change in lb in its row and in the sentence, its ends and its twin in lb', () => {
		// The service's texts are in the owner's unit and its values in kg; the shaper converts the
		// chart's estimates (to the pound), which the change is worked out from.
		const lb = (kg: number) => roundEstimate(convertWeight(kg, 'kg', 'lb'), 'lb');
		const squat = liftOf('12w', LIFTS[0]!);
		const board = dashboard(
			{
				units: { weight: 'lb', distance: 'mi' },
				keyLifts: [
					{
						...squat,
						value: { text: `${lb(130)}${N}lb`, value: 130 },
						series: squat.series.map((p) => ({
							...p,
							text: p.value === null ? null : `${lb(p.value)}${N}lb`
						}))
					}
				]
			},
			'12w',
			[LIFTS[0]!]
		);
		const screen = strengthScreen(board);
		expect(lb(130) - lb(100)).toBe(67);
		expect(screen.statement).toBe(`Your back squat is up 67${N}lb`);
		expect(screen.rows[0]).toMatchObject({
			value: `287${N}lb`,
			change: '+67',
			label: `Back squat, best 287${N}lb, up 67${N}lb`,
			dataValue: 130
		});
		expect(screen.chart).toMatchObject({
			from: `Back squat, 220${N}lb in August`,
			to: `287${N}lb now`
		});
		expect(screen.how.twins[0]!.table.columns).toEqual([{ label: 'Back squat', unit: 'lb' }]);
		expect(screen.how.twins[0]!.table.rows[0]!.values).toEqual(['220, estimated']);
		// The numbers' rows say the same in the owner's unit, and their data-value is the chart's.
		expect(screen.numbers!.rows[1]).toMatchObject({ value: `287${N}lb`, dataValue: 287 });
	});
});

describe('strengthScreen, the states', () => {
	/**
	 * Nothing lifted in the period's weeks, `soFar` this week; `earlier` lifting before it; `first`
	 * the day of the owner's first strength workout (none ever unless there was lifting before),
	 * as the view asks for it (firstOf). Their first workout of any kind is FIRST.
	 */
	const quiet = (
		soFar: number,
		period: Period = '12w',
		earlier = false,
		first: string | null = earlier ? FIRST : null
	) => {
		const d = dashboard({}, period);
		return dashboard(
			{
				firstActivity: FIRST,
				firstOf: first,
				keyLifts: earlier ? d.keyLifts : [],
				tonnage: {
					...d.tonnage,
					value: null,
					comparison: { ...d.tonnage.comparison, previous: earlier ? 900 : null },
					series: weekly(period, [...Array(12).fill(0), soFar]),
					soFar: { ...d.tonnage.soFar, value: soFar }
				},
				hardSets: {
					...d.hardSets,
					value: null,
					series: weekly(period, [...Array(12).fill(0), soFar ? 3 : 0], 'sets'),
					soFar: { ...d.hardSets.soFar, value: soFar ? 3 : 0 }
				}
			},
			period
		);
	};

	it('says the first week of lifting is under way, with the week so far and its volume figures', () => {
		const screen = strengthScreen(quiet(400));
		expect(screen.stage).toBe('first_week');
		expect(screen.statement).toBe('Your first week of lifting is under way');
		expect(screen.state).toMatchObject({
			kind: 'first_week',
			testid: 'strength-intro',
			lead: 'Trends count full weeks, so they start after Sunday. Here is the week so far.'
		});
		expect(screen.state!.rows.map((r) => [r.name, r.dataValue])).toEqual([
			['Tonnage so far', 400],
			['Hard sets so far', 3]
		]);
		expect(screen.chart).toBeNull();
		expect(screen.rows).toEqual([]);
		expect(screen.more?.closers.map((c) => c.key)).toEqual(['volume']);
		expect(closer(screen, 'volume').twins).toEqual([]);
	});

	it('counts a first week’s sets that are none of them hard as 0 hard sets, not as no data', () => {
		// Sets logged this week, none of them hard: the service has no hard set to add (null), and
		// the week's true figure is 0.
		const d = quiet(400);
		const screen = strengthScreen({
			...d,
			hardSets: { ...d.hardSets, soFar: { ...d.hardSets.soFar, value: null } }
		});
		expect(screen.stage).toBe('first_week');
		expect(screen.state!.rows.map((r) => [r.name, r.value, r.dataValue])).toEqual([
			['Tonnage so far', `400${N}kg`, 400],
			['Hard sets so far', `0${N}sets`, 0]
		]);
		const { body } = render(ProgressScreenView, { props: { period: '12w', screen } });
		const hard = /<div[^>]*data-testid="row-hard-sets-so-far"[\s\S]*?<\/li>/.exec(body)![0];
		expect(hard).toContain('data-value="0"');
		expect(hard).not.toContain('No data yet');
	});

	it('draws a figure the first week has none of yet as no data, not as a zero', () => {
		// Hard sets this week with no load on any (bodyweight): no tonnage to add, so it reads "—".
		const d = quiet(400);
		const screen = strengthScreen({
			...d,
			tonnage: { ...d.tonnage, soFar: { ...d.tonnage.soFar, value: null } }
		});
		expect(screen.stage).toBe('first_week');
		expect(screen.state!.rows.map((r) => [r.name, r.value, r.dataValue])).toEqual([
			['Tonnage so far', null, null],
			['Hard sets so far', `3${N}sets`, 3]
		]);
		const { body } = render(ProgressScreenView, { props: { period: '12w', screen } });
		const tonnage = /<div[^>]*data-testid="row-tonnage-so-far"[\s\S]*?<\/li>/.exec(body)![0];
		expect(tonnage).not.toContain('data-value');
		expect(tonnage).toContain('No data yet');
		expect(tonnage).not.toMatch(/>0</);
	});

	it('has no numbers in a state: its chart is the numbers’ subject', () => {
		expect(strengthScreen(quiet(400)).numbers).toBeNull();
		expect(strengthScreen(quiet(0, '12w', true)).numbers).toBeNull();
	});

	it('says no lifting yet to an owner who has never lifted', () => {
		const screen = strengthScreen(quiet(0));
		expect(screen.stage).toBe('new');
		expect(screen.state).toMatchObject({
			kind: 'new',
			statement: 'No lifting yet',
			lead: 'Log a strength session and your lifts show here.',
			testid: 'strength-intro',
			longer: null
		});
		expect(screen.more).toBeNull();
		// An owner whose first strength workout is in the period had none before it either.
		const first = addWeeks(TODAY_MONDAY, -2);
		expect(strengthScreen(quiet(0, '4w', false, first)).state).toMatchObject({
			kind: 'new',
			statement: 'No lifting yet'
		});
	});

	it('says no lifting yet at every period to an owner who trains but has never lifted', () => {
		// Runs and classes since 2025 (their first workout), no strength workout ever.
		for (const period of ['4w', '12w', '26w', '52w', 'all'] as const) {
			const screen = strengthScreen(quiet(0, period, false, null));
			expect(screen.state, period).toMatchObject({
				kind: 'new',
				statement: 'No lifting yet',
				longer: null
			});
		}
	});

	it('says an empty period of itself, and offers the next longer one', () => {
		// A short period with nothing lifted in it, and key lifts from the weeks its trend reads.
		const screen = strengthScreen(quiet(0, '4w', true));
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No lifting in the last 4 weeks',
			lead: 'Your earlier training is still here.',
			longer: { label: 'Look back over 12 weeks', href: '/progress?view=strength' }
		});
	});

	it('tells an owner whose lifting is older than the weeks it reads of the empty period, not that there is none', () => {
		// Nothing in the 12 weeks, the 12 before or the trend's: the owner's lifting began in 2025.
		const screen = strengthScreen(quiet(0, '12w', false, FIRST));
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No lifting in the last 12 weeks',
			lead: 'Your earlier training is still here.',
			longer: { label: 'Look back over 6 months', href: '/progress?view=strength&period=26w' }
		});
		// Over everything, nothing is nothing ever.
		expect(strengthScreen(quiet(0, 'all', false, FIRST)).state).toMatchObject({
			kind: 'new',
			statement: 'No lifting yet'
		});
	});

	it('tells an owner back this week after a longer break of the empty period, with the week so far', () => {
		// Lifting long before these 4 weeks, none in them, 400 kg this week: not their first week.
		const screen = strengthScreen(quiet(400, '4w', true));
		expect(screen.stage).toBe('first_week');
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No lifting in the last 4 weeks',
			longer: { label: 'Look back over 12 weeks', href: '/progress?view=strength' }
		});
		expect(screen.state!.rows.map((r) => r.key)).toEqual(['tonnage-so-far', 'hard-sets-so-far']);
	});

	it('keys its Look closer rows apart at every stage, as the screen keys them (each_key_duplicate)', () => {
		const names = ['Back squat', 'Bench press', 'Deadlift', 'Overhead press', 'Row', 'Split squat'];
		const six = names.map((name, i) => ({ ...LIFTS[0]!, id: `lift-${i}`, name }));
		const boards = [
			dashboard(),
			dashboard({}, '4w'),
			dashboard({}, 'all'),
			dashboard({}, '12w', six),
			quiet(400),
			quiet(0, '12w', true)
		];
		for (const board of boards) {
			const keys = strengthScreen(board).more?.closers.map((c) => c.key) ?? [];
			expect(new Set(keys).size, keys.join(' ')).toBe(keys.length);
		}
	});
});

describe('strengthScreen, a period shorter than its trend', () => {
	it('says the trend’s weeks once, and no change number in a lone lift’s sentence', () => {
		const screen = strengthScreen(dashboard({}, '4w', [LIFTS[0]!]));
		expect(screen.statement).toBe('Your back squat is up over the last 12 weeks');
		expect(screen.window).toBeNull();
		// A sentence that does not name them leaves them to the caption under it.
		const holding = strengthScreen(
			dashboard({}, '4w', [
				{ ...LIFTS[0]!, trend: steady },
				{ ...LIFTS[1]!, trend: steady }
			])
		);
		expect(holding.statement).toBe('Your main lifts are holding steady');
		expect(holding.window).toBe('Trends over the last 12 weeks');
	});
});

describe('the Strength screen as the server renders it', () => {
	it('names the sentence for the view, and draws the lifts and Look closer under their hooks, closed', () => {
		const names = ['Back squat', 'Bench press', 'Deadlift', 'Overhead press', 'Row', 'Split squat'];
		const lifts = names.map((name, i) => ({
			...LIFTS[0]!,
			id: i === 0 ? 'squat' : `lift-${i}`,
			name
		}));
		const { body } = render(ProgressScreenView, {
			props: { period: '12w', screen: strengthScreen(dashboard({}, '12w', lifts)) }
		});
		expect(body).toContain('<span class="visually-hidden">Strength: </span>');
		expect(body).toContain('data-testid="progress-rows"');
		expect(body.match(/data-testid="key-lift"/g)).toHaveLength(6);
		expect(body).toMatch(/data-testid="best-e1rm" data-value="130"/);
		expect(body).toContain('data-testid="progress-look-closer"');
		expect(body).toContain('Look closer');
		for (const id of ['muscle-groups', 'volume', 'effort', 'records', 'all-lifts'])
			expect(body).toContain(`data-testid="closer-${id}"`);
		for (const id of ['strength-groups', 'strength-volume', 'strength-rpe', 'strength-prs'])
			expect(body).toContain(`data-testid="${id}"`);
		for (const id of ['tile-tonnage', 'tile-hard_sets', 'chart-tonnage', 'chart-groups'])
			expect(body).toContain(`data-testid="${id}"`);
		expect(body).toContain('data-testid="other-lift"');
		expect(body).toContain('href="/progress/exercises/curl"');
		expect(body).toContain('Quads is low');
		expect(body).not.toMatch(/<details[^>]*\sopen[\s>]/);
	});

	it('draws an empty period after earlier training as its block, with the next longer period', () => {
		const d = dashboard({}, '4w');
		const empty = strengthScreen({
			...d,
			keyLifts: [],
			tonnage: {
				...d.tonnage,
				series: weekly('4w', Array(13).fill(0)),
				soFar: { ...d.tonnage.soFar, value: 0 }
			},
			hardSets: {
				...d.hardSets,
				series: weekly('4w', Array(13).fill(0), 'sets'),
				soFar: { ...d.hardSets.soFar, value: 0 }
			}
		});
		const { body } = render(ProgressScreenView, { props: { period: '12w', screen: empty } });
		const block = /<section[^>]*data-testid="strength-intro"[\s\S]*?<\/section>/.exec(body)![0];
		expect(block).toContain('Your earlier training is still here.');
		expect(block).toMatch(
			/<a[^>]*href="\/progress\?view=strength"[^>]*data-testid="look-back-longer"/
		);
		expect(block).toContain('Look back over 12 weeks');
		expect(body).toContain('No lifting in the last 4 weeks');
		expect(body).not.toContain('data-testid="progress-look-closer"');
	});
});
