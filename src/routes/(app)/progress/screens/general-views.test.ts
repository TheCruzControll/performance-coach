/**
 * Progress → Muay Thai, Training load, Consistency and Recovery as screens of their own
 * (screens/muay-thai.ts, load.ts, consistency.ts, recovery.ts; spec v2/14 6.3 to 6.6 and 7), each
 * built from one hand-made general dashboard, the one the general service gives all four: the
 * sentence and its cases, the plain chart and its ends in words, the rows with their kept hooks,
 * Look closer (Recovery's notes), How it's worked out with every twin General drew, each once, and
 * the states: nothing yet, the first week and an empty period, each of the view's own first.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { periodWindow, trendWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { TrendFigures, TrendResult } from '#lib/domain/analytics/trend.ts';
import { byMonth } from '#lib/domain/analytics/series.ts';
import type { SeriesPoint } from '#lib/domain/analytics/types.ts';
import {
	ACWR_CAVEAT,
	LOAD_STACK,
	type AcwrZone,
	type LoadGroup,
	type MuayThaiFigure,
	type WeekLoad
} from '#lib/domain/analytics/workload.ts';
import type { Discipline } from '#lib/domain/profile/catalog.ts';
import {
	GENERAL_METRICS,
	type GeneralDashboard,
	type GeneralFigure,
	type GeneralMetric
} from '#lib/server/services/analytics/general.ts';
import { NO_NOTES } from '../general-data.ts';
import CloserPage from '../CloserPage.svelte';
import { detailId, summaryOf } from '../detail.ts';
import ProgressScreenView from '../ProgressScreen.svelte';
import type { FigureRow, ProgressScreen } from '../screen.ts';
import { consistencyScreen } from './consistency.ts';
import { GROUP_ROWS, loadScreen } from './load.ts';
import { muayThaiScreen } from './muay-thai.ts';
import { recoveryScreen } from './recovery.ts';

/** A Wednesday: Monday to Wednesday are the week in progress. */
const TODAY = '2026-11-04';
const THIS_MONDAY = '2026-11-02';
const FIRST = '2025-01-06';
const N = ' ';
const MARKUP = '<b>Legs</b> heavy <img src=x onerror=alert(1)>';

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
const real = (direction: 'up' | 'down', good: boolean | null): TrendResult => ({
	verdict: 'real_trend',
	direction,
	good,
	...FIGURES
});
const steady: TrendResult = { verdict: 'normal_variation', ...FIGURES };
const short: TrendResult = {
	verdict: 'insufficient_data',
	required: { points: 6, days: 21 },
	needs: { points: 4, days: 0 },
	...FIGURES,
	n: 2
};

const addWeeks = (monday: string, n: number) =>
	new Date(Date.parse(`${monday}T00:00:00Z`) + n * 7 * 86_400_000).toISOString().slice(0, 10);

/** The day it is and the owner's first workout: the file's own, or another for a longer history. */
interface Clock {
	today: string;
	first: string;
}
const NOW: Clock = { today: TODAY, first: FIRST };

function build(period: Period, clock: Clock = NOW) {
	const window = periodWindow(clock.today, period, clock.first);
	const count = window.weeks!.count;
	const starts = [...Array(count + 1).keys()].map((i) => addWeeks(window.weeks!.from, i));
	/** Complete weeks from `of`, then this week from `now`. */
	const weekly = <T>(of: (i: number) => T, now: T) => ({
		weeks: starts.slice(0, -1).map((weekStart, i) => ({
			weekStart,
			inProgress: false as const,
			...of(i)
		})),
		inProgress: { weekStart: starts.at(-1)!, inProgress: true as const, ...now }
	});
	/** The period's complete weeks, then this week: `values` holds `count + 1`. */
	const points = (values: (number | null)[]): SeriesPoint[] =>
		values.map((value, i) => ({ at: starts[i]!, value, inProgress: i === count }));
	return { window, count, starts, weekly, points };
}

const mt = (sessions: number, rounds: number | null, minutes: number | null = sessions * 90) =>
	({
		sessions,
		minutes,
		load: sessions * 630,
		unknown: [],
		hard: sessions,
		rounds: { total: rounds, byKind: rounds === null ? {} : { class: rounds } },
		ignoredKeys: [],
		malformed: []
	}) satisfies MuayThaiFigure;

const counts = (completed: number, planned: number, missed = 0, pending = 0) => ({
	planned,
	completed,
	skipped: planned - completed - missed - pending,
	missed,
	pending,
	moved: 0,
	pct: planned - pending > 0 ? (completed / (planned - pending)) * 100 : null,
	noRate: null,
	extra: 0
});

/**
 * Every week of the period: 2 strength sessions (2 h), 2 runs (1 h 30) and a 90-minute Muay Thai
 * class with 6 rounds, a note a week; 5 of 5 sessions done but the last complete week (2 of 5);
 * this week 1 strength and 1 run so far. In kg and km; the ratio typical; Muay Thai's load rising.
 */
function dashboard(
	parts: Partial<GeneralDashboard> = {},
	period: Period = '12w',
	results: Partial<Record<GeneralMetric, TrendResult>> = {},
	clock: Clock = NOW
): GeneralDashboard {
	const { window, count, weekly, points } = build(period, clock);
	const figure = (
		metric: GeneralMetric,
		value: number | null,
		shown: string | null,
		week: (number | null)[] = [...Array(count).fill(value), value]
	): GeneralFigure => ({
		metric,
		label: METRICS[metric].label,
		kind: METRICS[metric].kind,
		method: METRICS[metric].method,
		caveat: METRICS[metric].caveat,
		value,
		shown,
		series: points(week),
		comparison: { metric, value, previous: null, delta: null, pct: null, change: null, words: '' },
		trend: { metric, window: trendWindow(window), result: results[metric] ?? steady },
		soFar: null,
		availability: { ready: true }
	});
	const figures = Object.fromEntries(
		GENERAL_METRICS.map((id) => [id, figure(id, 6, '6')])
	) as Record<GeneralMetric, GeneralFigure>;
	figures.sessions = figure('sessions', 5 * count, `${5 * count}${N}sessions`, [
		...Array(count).fill(5),
		2
	]);
	figures.sessions.soFar = { metric: 'sessions', value: 2, lastWeek: 3, text: '' };
	figures.training_time = figure('training_time', 18_000 * count, `${5 * count}${N}h`, [
		...Array(count).fill(18_000),
		6300
	]);
	// The last complete week 2 of 5, this week 2 of 3 so far (counts below): 40 and 66.7.
	figures.adherence = figure('adherence', 95, '95%', [...Array(count - 1).fill(100), 40, 66.7]);
	figures.muay_thai_load = figure('muay_thai_load', 630 * count, `${630 * count}${N}AU`, [
		...Array(count).fill(630),
		0
	]);
	figures.monotony = figure('monotony', 1.4, '1.4');
	figures.energy = figure('energy', 3.5, `3.5${N}/${N}5`, [
		3,
		...Array(count - 2).fill(3.5),
		4,
		null
	]);
	figures.sleep = figure('sleep', 7.5, `7.5${N}h`);
	figures.soreness = figure('soreness', 2, `2${N}/${N}5`);
	figures.stress = figure('stress', 2, `2${N}/${N}5`);
	for (const [id, result] of Object.entries(results) as [GeneralMetric, TrendResult][])
		figures[id] = { ...figures[id], trend: { ...figures[id].trend, result } };
	const loadOf = (values: Partial<Record<LoadGroup, number>>) => ({
		load: Object.values(values).reduce((a, b) => a + b, 0),
		byGroup: LOAD_STACK.map((group) => ({ group, load: values[group] ?? 0 })),
		sessions: 5,
		unknown: []
	});
	const seconds: Partial<Record<Discipline, number | null>> = {
		strength: 7200,
		running: 5400,
		muay_thai: 5400,
		athletic: null
	};
	const recoveryWeek = {
		notes: 1,
		sleepHours: { mean: 7.5, count: 1 },
		soreness: { mean: 2, count: 1 },
		energy: { mean: 3.5, count: 1 },
		stress: { mean: 2, count: 1 }
	};
	return {
		period,
		window,
		firstActivity: clock.first,
		firstOf: clock.first,
		trendWindow: trendWindow(window),
		previous: window.previous,
		units: { weight: 'kg', distance: 'km' },
		sessions: {
			...weekly(() => ({ sessions: 5, byDiscipline: { strength: 2, running: 2, muay_thai: 1 } }), {
				sessions: 2,
				byDiscipline: { strength: 1, running: 1, muay_thai: 0 }
			}),
			total: { sessions: 5 * count, byDiscipline: {} }
		},
		time: {
			...weekly(() => ({ seconds: 18_000, byDiscipline: seconds, untimed: [] }), {
				seconds: 6300,
				byDiscipline: { strength: 3600, running: 2700 },
				untimed: []
			}),
			total: {
				seconds: 18_000 * count,
				byDiscipline: {},
				untimed: [{ id: 'w-a', title: 'Athletic', date: '2026-10-28', discipline: 'athletic' }]
			}
		},
		adherence: {
			...weekly((i) => ({ ...counts(i === count - 1 ? 2 : 5, 5), through: '' }), {
				...counts(2, 6, 1, 3),
				through: clock.today
			}),
			total: { ...counts(5 * count - 3, 5 * count), extra: 4 }
		},
		load: {
			...weekly<Omit<WeekLoad, 'weekStart' | 'inProgress'>>(
				() => ({
					...loadOf({ strength: 960, combat: 630, running: 540 }),
					through: '',
					monotony: 1.4,
					strain: 2982
				}),
				{
					...loadOf({ strength: 480, running: 270 }),
					through: clock.today,
					monotony: null,
					strain: null
				}
			),
			total: {
				...loadOf({ strength: 960 * count }),
				unknown: [
					{
						...{ id: 'w-a', title: 'Athletic', date: '2026-10-28', group: 'conditioning' },
						missing: 'duration'
					}
				]
			}
		} as GeneralDashboard['load'],
		daily: [],
		acwr: {
			current: {
				...{ from: '2026-09-09', through: clock.today, days: 56, acute: 300, chronic: 268 },
				...{ ratio: 1.1194, zone: 'typical', unknown: 0, caveat: ACWR_CAVEAT }
			},
			series: points([...Array(count).fill(1.05), 1.1194]),
			placement: 'shown'
		},
		muayThai: { ...weekly(() => mt(1, 6), mt(0, null)), total: mt(count, 6 * count) },
		recovery: {
			...weekly(() => recoveryWeek, { ...recoveryWeek, notes: 0 }),
			total: { ...recoveryWeek, notes: count },
			series: {} as GeneralDashboard['recovery']['series'],
			latest: [
				{ id: 'n-2', notedOn: '2026-10-26', text: { untrusted_text: MARKUP } },
				{ id: 'n-1', notedOn: '2026-10-19', text: { untrusted_text: 'Slept well' } }
			]
		},
		figures,
		...parts
	};
}

/** The dashboard of an owner with nothing of a view's in the period's weeks, `now` this week. */
function quiet(period: Period = '12w') {
	const { weekly, count, points } = build(period);
	const d = dashboard({}, period);
	const zero = (id: GeneralMetric, now = 0) => ({
		...d.figures[id],
		value: null,
		shown: null,
		series: points([...Array(count).fill(0), now])
	});
	return {
		d,
		weekly,
		zero,
		count,
		/** No Muay Thai in the period's weeks; `now` classes this week. */
		muayThai: (now: number, first: string | null) =>
			dashboard(
				{
					firstOf: first,
					muayThai: { ...weekly(() => mt(0, null, 0), mt(now, null)), total: mt(0, null, 0) }
				},
				period
			),
		/** Nothing logged in the period's weeks; `now` sessions this week. */
		general: (now: number, first: string | null) =>
			dashboard(
				{
					firstActivity: first,
					figures: { ...d.figures, sessions: zero('sessions', now) },
					sessions: {
						...weekly(() => ({ sessions: 0, byDiscipline: {} }), {
							sessions: now,
							byDiscipline: now ? { strength: now } : {}
						}),
						total: { sessions: 0, byDiscipline: {} }
					}
				},
				period
			),
		/** No note in the period's weeks; `now` notes this week. */
		recovery: (now: number, first: string | null) => {
			const none = {
				notes: 0,
				...Object.fromEntries(
					['sleepHours', 'soreness', 'energy', 'stress'].map((m) => [m, { mean: null, count: 0 }])
				)
			} as unknown as GeneralDashboard['recovery']['total'];
			return dashboard(
				{
					firstOf: first,
					recovery: {
						...weekly(() => none, { ...none, notes: now }),
						total: none,
						series: d.recovery.series,
						latest: now ? d.recovery.latest.slice(0, 1) : []
					}
				},
				period
			);
		}
	};
}

const SCREENS = [
	['muay-thai', muayThaiScreen],
	['load', loadScreen],
	['consistency', consistencyScreen],
	['recovery', recoveryScreen]
] as const;

/** Every twin on a screen: How's and each Look closer's. */
const twinsOf = (screen: ProgressScreen) => [
	...screen.how.twins,
	...(screen.more?.closers.flatMap((c) => c.twins) ?? [])
];
const byTestid = (rows: FigureRow[], testid: string) => rows.filter((r) => r.testid === testid);

describe('the four views, alike', () => {
	it.each(SCREENS)('%s names itself and draws no twin title or closer key twice', (view, build) => {
		for (const period of ['4w', '12w', 'all'] as const) {
			const screen = build(dashboard({}, period));
			expect(screen).toMatchObject({ view, stage: 'history', recent: [], state: null });
			const titles = twinsOf(screen).map((t) => t.title);
			expect(new Set(titles).size, `${view} ${period}: ${titles.join(' · ')}`).toBe(titles.length);
			const keys = screen.more?.closers.map((c) => c.key) ?? [];
			expect(new Set(keys).size).toBe(keys.length);
			// At most five rows on a view (3), and no row key a home row's (v2/14g puts both on a page).
			expect(screen.rows.length).toBeLessThanOrEqual(5);
			for (const row of screen.rows)
				expect([
					'strength',
					'running',
					'muay-thai',
					'load',
					'consistency',
					'recovery'
				]).not.toContain(row.key);
		}
	});

	it.each(SCREENS)(
		'%s says the same to a pound and mile owner: no figure of its own is a weight or a distance',
		(_view, build) => {
			const metric = build(dashboard());
			const imperial = build(dashboard({ units: { weight: 'lb', distance: 'mi' } }));
			expect(imperial.statement).toBe(metric.statement);
			expect(imperial.rows).toEqual(metric.rows);
			expect(imperial.chart).toEqual(metric.chart);
		}
	);

	it.each(SCREENS)('%s renders on the server named for its view', (view, build) => {
		const { body } = render(ProgressScreenView, {
			props: { period: '12w', screen: summaryOf(build(dashboard()), '12w') }
		});
		const label = {
			'muay-thai': 'Muay Thai',
			load: 'Training load',
			consistency: 'Consistency',
			recovery: 'Recovery'
		}[view];
		expect(body).toContain(`<span class="visually-hidden">${label}: </span>`);
		expect(body).toContain('data-testid="progress-chart"');
		expect(body).toContain('data-testid="progress-rows"');
		expect(body).toContain('data-testid="how-worked-out"');
		expect(body).not.toMatch(/<details[^>]*\sopen[\s>]/);
	});
});

describe('muayThaiScreen (6.3)', () => {
	it('says the classes a week, then the load as effort: harder, lighter, steady, or nothing yet', () => {
		const said = (result: TrendResult) =>
			muayThaiScreen(dashboard({}, '12w', { muay_thai_load: result })).statement;
		expect(said(real('up', null))).toBe('One class a week, and they are getting harder');
		expect(said(real('down', null))).toBe('One class a week, and they are getting lighter');
		expect(said(steady)).toBe('One class a week, at a steady effort');
		expect(said(short)).toBe('One class a week');
		const twice = dashboard({ muayThai: { ...dashboard().muayThai, total: mt(18, null) } });
		expect(muayThaiScreen(twice).statement).toBe('1.5 classes a week, at a steady effort');
	});

	it('says the classes a week over the weeks since the owner’s first workout, as the home’s row', () => {
		// The first workout in the period's tenth week, a class in each of the three weeks since:
		// one a week, not the 0.3 that dividing by all 12 weeks of the period said.
		const { starts } = build('12w');
		const three = dashboard({
			firstActivity: starts[9]!,
			muayThai: { ...dashboard().muayThai, total: mt(3, 18) }
		});
		expect(muayThaiScreen(three).statement).toBe('One class a week, at a steady effort');
	});

	it('draws the minutes of the classes its rows count (typed Muay Thai), not the combat discipline’s time', () => {
		// A 45-minute conditioning session logged each week under a Muay Thai program is combat time
		// by discipline, but no class: the line, as Classes and Time on the mat, leaves it out.
		const d = dashboard();
		const extra = (w: (typeof d.time.weeks)[number]) => ({
			...w,
			byDiscipline: { ...w.byDiscipline, muay_thai: 5400 + 2700 }
		});
		const time = { ...d.time, weeks: d.time.weeks.map(extra) };
		expect(muayThaiScreen({ ...d, time }).chart).toMatchObject({
			from: `1${N}h 30 a week in August`,
			to: `1${N}h 30 last week`
		});
	});

	it('draws the minutes a week as a plain line, complete weeks only, its ends in hours', () => {
		const chart = muayThaiScreen(dashboard()).chart!;
		expect(chart).toMatchObject({
			body: 'line',
			title: 'Muay Thai minutes a week',
			from: `1${N}h 30 a week in August`,
			to: `1${N}h 30 last week`
		});
		expect(chart.data.plain).toBe(true);
		expect(chart.data.slots).toHaveLength(12);
		expect(chart.data.slots.some((s) => s.inProgress)).toBe(false);
		expect(chart.data.unit).toBe('min');
	});

	it('says the minutes as numbers: this week with nothing yet, then each week in hours', () => {
		const screen = muayThaiScreen(dashboard());
		const numbers = screen.numbers!;
		expect(numbers.title).toBe('Week by week');
		expect(numbers.lead).toBe('Your Muay Thai minutes each week');
		// Every week the chart draws, and this one so far: the twin's thirteen.
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			name: 'This week',
			value: 'Nothing yet',
			valueTone: 'quiet',
			strong: true,
			dataValue: null
		});
		expect(numbers.rows[1]).toMatchObject({
			name: '26 October',
			value: `1${N}h 30`,
			label: `26 October, 1${N}h 30`,
			dataValue: 90
		});
		expect(screen.how.twins[0]!.table.rows).toHaveLength(13);
	});

	it('lists the classes, the time on the mat, the hard ones and the rounds, two columns, under mt-count', () => {
		const { rows } = muayThaiScreen(dashboard());
		expect(rows.map((r) => [r.name, r.value, r.change, r.data, r.dataValue])).toEqual([
			['Classes', '12', null, { key: 'sessions' }, 12],
			['Time on the mat', `18${N}h`, null, { key: 'minutes' }, 1080],
			['Hard classes', '12 of 12', null, { key: 'hard' }, 12],
			['Rounds', '72', null, { key: 'rounds' }, 72]
		]);
		expect(byTestid(rows, 'mt-count')).toHaveLength(4);
		expect(rows[2]!.label).toBe('Hard classes, rated 7 or more, 12 of 12');
		// No duration and no rounds recorded: those rows are left out, not drawn as 0.
		const bare = muayThaiScreen(
			dashboard({ muayThai: { ...dashboard().muayThai, total: mt(12, null, null) } })
		);
		expect(bare.rows.map((r) => r.data?.['key'])).toEqual(['sessions', 'hard']);
	});

	it('works it out: the load in AU as a figure, hard classes, and the minutes twin', () => {
		const { how } = muayThaiScreen(dashboard());
		expect(how.method.map((m) => m.term)).toEqual([
			'Up, level or down',
			'Muay Thai load',
			'Hard classes'
		]);
		expect(how.method[2]!.text).toBe('Hard means a class you rated 7 or more.');
		expect(how.figures.map((f) => f.testid)).toEqual(['tile-muay-thai']);
		expect(how.lines.map((l) => l.testid)).toEqual(['muay-thai-context']);
		expect(how.twins.map((t) => [t.testid, t.label])).toEqual([
			['chart-muay-thai', 'Muay Thai minutes a week, as numbers']
		]);
		// Every week of the period and this one so far.
		expect(how.twins[0]!.table.rows).toHaveLength(13);
	});

	describe('its states', () => {
		const q = quiet('12w');
		it('says the first week of Muay Thai is under way, with the classes so far', () => {
			// The first class is this week's (Monday's).
			const screen = muayThaiScreen(q.muayThai(1, THIS_MONDAY));
			expect(screen.stage).toBe('first_week');
			expect(screen.state).toMatchObject({
				kind: 'first_week',
				statement: 'Your first week of Muay Thai is under way',
				testid: 'muay-thai-intro'
			});
			expect(screen.state!.rows.map((r) => [r.name, r.value])).toEqual([
				['Classes so far', '1'],
				['Time on the mat so far', `1${N}h 30`]
			]);
			expect([screen.chart, screen.numbers, screen.rows, screen.how.twins]).toEqual([
				null,
				null,
				[],
				[]
			]);
		});

		it('says no Muay Thai in the period, not a first week, to an owner back after a longer break', () => {
			// Classes long before these 12 weeks, none in them, one this week.
			const screen = muayThaiScreen(q.muayThai(1, FIRST));
			expect(screen.stage).toBe('first_week');
			expect(screen.state).toMatchObject({
				kind: 'empty_period',
				statement: 'No Muay Thai in the last 12 weeks',
				lead: 'Your earlier training is still here.',
				longer: { href: '/progress?view=muay-thai&period=26w' }
			});
			expect(screen.statement).not.toContain('first week');
			expect(screen.state!.rows.map((r) => [r.name, r.value])).toEqual([
				['Classes so far', '1'],
				['Time on the mat so far', `1${N}h 30`]
			]);
		});

		it('says no Muay Thai in the period after earlier classes, with the next longer period', () => {
			expect(muayThaiScreen(q.muayThai(0, FIRST)).state).toMatchObject({
				kind: 'empty_period',
				statement: 'No Muay Thai in the last 12 weeks',
				lead: 'Your earlier training is still here.',
				longer: { label: 'Look back over 6 months', href: '/progress?view=muay-thai&period=26w' }
			});
		});

		it('says no Muay Thai yet at every period to an owner who trains but never took a class', () => {
			for (const period of ['4w', '12w', '26w', '52w', 'all'] as const) {
				const screen = muayThaiScreen(quiet(period).muayThai(0, null));
				expect(screen.state, period).toMatchObject({
					kind: 'new',
					statement: 'No Muay Thai yet',
					lead: 'Log a class and it shows here.',
					longer: null
				});
			}
		});
	});
});

describe('loadScreen (6.4)', () => {
	const said = (
		parts: Partial<GeneralDashboard> = {},
		period: Period = '12w',
		time: TrendResult = real('up', true)
	) => loadScreen(dashboard(parts, period, { training_time: time })).statement;
	const zone = (z: AcwrZone | null) => {
		const d = dashboard();
		return { acwr: { ...d.acwr, current: z && { ...d.acwr.current!, zone: z } } };
	};

	it('says the time trained by its verdict, then where this week sits against the usual', () => {
		expect(said()).toBe(
			`You’re training more, 5${N}h a week, and still inside what you can handle`
		);
		expect(said({}, '12w', steady)).toBe(
			`You train a steady 5${N}h a week, and still inside what you can handle`
		);
		expect(said({}, '12w', real('down', false))).toBe(
			`You’re training less, 5${N}h a week, and still inside what you can handle`
		);
		expect(said({}, '12w', short)).toBe(
			`You trained 5${N}h a week so far, and still inside what you can handle`
		);
		expect(said(zone('low'))).toBe(
			`You’re training more, 5${N}h a week, and well inside what you can handle`
		);
		expect(said(zone('raised'))).toBe(
			`You’re training more, 5${N}h a week, a little above what you’re used to`
		);
		// Before 28 days there is no ratio: the first clause alone.
		expect(said(zone(null))).toBe(`You’re training more, 5${N}h a week`);
	});

	it('says the mean week over every week since the owner’s first workout, a week off at the start too', () => {
		// Months of training, then the period's first two weeks off and ten of 5 h: 50 h over the
		// 12 weeks is 4 h 10 a week, as the home's Training load row says, not the 5 h of the ten.
		const d = dashboard({}, '12w', { training_time: steady });
		const off = <T extends { seconds: number | null }>(w: T, i: number) =>
			i < 2 ? { ...w, seconds: 0, byDiscipline: {} } : w;
		const time = d.figures.training_time;
		const screen = loadScreen({
			...d,
			time: { ...d.time, weeks: d.time.weeks.map(off) },
			figures: {
				...d.figures,
				training_time: {
					...time,
					value: 18_000 * 10,
					series: time.series.map((p, i) => (i < 2 ? { ...p, value: 0 } : p))
				}
			}
		});
		expect(screen.statement).toBe(
			`You train a steady 4${N}h 10 a week, and still inside what you can handle`
		);
		// The two weeks off are drawn, as 0.
		expect(screen.chart).toMatchObject({ from: `0${N}min a week in August` });
		expect(screen.chart!.data.slots).toHaveLength(13);
	});

	it('leaves the weeks before the owner’s first workout out of the mean and the chart', () => {
		// The first workout in the period's tenth week: three weeks of 5 h are 5 h a week.
		const { starts } = build('12w');
		const d = dashboard({ firstActivity: starts[9]! }, '12w', { training_time: steady });
		const time = d.figures.training_time;
		const before = (i: number) => i < 9;
		const screen = loadScreen({
			...d,
			time: {
				...d.time,
				weeks: d.time.weeks.map((w, i) => (before(i) ? { ...w, seconds: 0, byDiscipline: {} } : w))
			},
			figures: {
				...d.figures,
				training_time: {
					...time,
					value: 18_000 * 3,
					series: time.series.map((p, i) => (before(i) ? { ...p, value: 0 } : p))
				}
			}
		});
		expect(screen.statement).toBe(
			`You train a steady 5${N}h a week, and still inside what you can handle`
		);
		expect(screen.chart!.data.slots.map((s) => s.label)).toEqual([
			'Week of 12 Oct',
			'Week of 19 Oct',
			'Week of 26 Oct',
			'Week of 2 Nov'
		]);
	});

	it('says a sharp rise alone, in place of both clauses', () => {
		expect(said(zone('sharp'))).toBe('This week jumped a lot. Next week should hold level');
	});

	it('says the biggest week when the latest complete one is, in these weeks or ever', () => {
		const bigger = (period: Period) => {
			const d = dashboard({}, period);
			const weeks = d.time.weeks.map((w, i, all) =>
				i === all.length - 1 ? { ...w, seconds: 25_000 } : w
			);
			return { time: { ...d.time, weeks } };
		};
		expect(said(bigger('12w'))).toBe(
			'Your biggest week in these weeks, and still inside what you can handle'
		);
		expect(said(bigger('all'), 'all')).toBe(
			'Your biggest week yet, and still inside what you can handle'
		);
	});

	it('draws training time a week as plain bars, its ends in hours', () => {
		const chart = loadScreen(dashboard()).chart!;
		expect(chart).toMatchObject({
			body: 'bar',
			title: 'Training time a week',
			from: `5${N}h a week in August`,
			to: `5${N}h last week`
		});
		expect(chart.data.plain).toBe(true);
		expect(chart.data.unit).toBe('h');
	});

	it('says the time trained as numbers: this week so far, then each week in hours', () => {
		const numbers = loadScreen(dashboard()).numbers!;
		expect(numbers.lead).toBe('How long you trained each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			name: 'This week',
			value: `1${N}h 45`,
			strong: true,
			dataValue: 1.8,
			data: { 'in-progress': 'true' }
		});
		expect(numbers.rows[1]).toMatchObject({
			name: '26 October',
			value: `5${N}h`,
			dataValue: 5
		});
	});

	it('lists last week by discipline, largest first, then against your usual, two columns', () => {
		const { rows } = loadScreen(dashboard());
		expect(rows.map((r) => [r.name, r.value, r.change])).toEqual([
			['Strength', `2${N}h`, null],
			['Running', `1${N}h 30`, null],
			['Muay Thai', `1${N}h 30`, null],
			['Against your usual', 'Within the typical range', null]
		]);
		expect(rows[0]!.label).toBe(`Strength, 2${N}h last week`);
		expect(rows.at(-1)).toMatchObject({ testid: 'acwr-current', dataValue: 1.1194 });
		expect(rows.length).toBeLessThanOrEqual(GROUP_ROWS + 1);
		// Before the ratio: how alike the days are, in monotony's words.
		const before = loadScreen(dashboard({ acwr: { ...dashboard().acwr, current: null } }));
		expect(before.rows.at(-1)).toMatchObject({
			name: 'Easy and hard days',
			value: 'Varied days',
			dataValue: 1.4
		});
		expect(byTestid(before.rows, 'acwr-current')).toEqual([]);
		// A ratio with no zone (no load to judge it by) says its number.
		const d = dashboard();
		const unzoned = loadScreen({
			...d,
			acwr: { ...d.acwr, current: { ...d.acwr.current!, zone: null } }
		});
		expect(unzoned.rows.at(-1)).toMatchObject({ testid: 'acwr-current', value: '1.12' });
	});

	it('works it out: the ratio with its caveat always, the AU load, monotony, strain and every twin', () => {
		const { how } = loadScreen(dashboard());
		expect(how.method.map((m) => m.term)).toEqual([
			'Up, level or down',
			'Training load',
			'Training time',
			'Against your usual',
			'Monotony',
			'Strain'
		]);
		const caveat = how.method.find((m) => m.testid === 'acwr-caveat')!;
		expect(caveat.text).toContain('not an injury predictor');
		expect(caveat.text).toContain('rules of thumb');
		expect(how.figures.map((f) => [f.testid, f.name])).toEqual([
			['tile-time', 'Training time'],
			['tile-load', 'Training load in AU'],
			['figure-acwr', 'Acute:chronic load'],
			['tile-monotony', 'Monotony'],
			['tile-strain', 'Strain']
		]);
		expect(how.figures[2]).toMatchObject({ value: '1.12', dataValue: 1.1194 });
		expect(how.lines.map((l) => l.testid)).toEqual([
			'load-context',
			'time-missing',
			'load-missing'
		]);
		expect(how.twins.map((t) => [t.testid, t.label, t.note])).toEqual([
			['chart-time', 'Training time by week, as numbers', undefined],
			['chart-load', 'Training load by week, as numbers', undefined],
			['chart-acwr', 'Acute:chronic load, as numbers', 'Typical range 0.8 to 1.3']
		]);
		// The load twin keeps the stack's groups in their one order, then the total.
		expect(how.twins[1]!.table.columns.map((c) => c.label)).toEqual([
			'Strength',
			'Muay Thai',
			'Running',
			'Total'
		]);
	});

	it('leaves the ratio out where the owner dropped it', () => {
		const d = dashboard();
		const screen = loadScreen({ ...d, acwr: { ...d.acwr, placement: 'dropped' } });
		expect(screen.how.method.map((m) => m.testid)).not.toContain('acwr-caveat');
		expect(screen.how.twins.map((t) => t.testid)).not.toContain('chart-acwr');
		expect(screen.rows.at(-1)!.name).toBe('Easy and hard days');
		expect(screen.statement).toBe(`You train a steady 5${N}h a week`);
	});

	describe('its states', () => {
		it('says the first week of training is under way, with the sessions and time so far', () => {
			const screen = loadScreen(quiet().general(2, THIS_MONDAY));
			expect(screen.state).toMatchObject({
				kind: 'first_week',
				statement: 'Your first week of training is under way',
				testid: 'load-intro'
			});
			expect(screen.state!.rows.map((r) => [r.name, r.value])).toEqual([
				['Sessions so far', '2'],
				['Time trained so far', `1${N}h 45`]
			]);
			// The week so far is said under each figure, in How.
			expect(screen.how.figures[0]!.testid).toBe('tile-time');
		});

		it('says nothing logged in the period, with the week so far, to an owner back after a break', () => {
			const screen = loadScreen(quiet('4w').general(2, FIRST));
			expect(screen.state).toMatchObject({
				kind: 'empty_period',
				statement: 'Nothing logged in the last 4 weeks',
				longer: { href: '/progress?view=load' }
			});
			expect(screen.state!.rows.map((r) => r.name)).toEqual([
				'Sessions so far',
				'Time trained so far'
			]);
		});

		it('says nothing logged in the period after earlier training, else nothing logged yet', () => {
			expect(loadScreen(quiet('4w').general(0, FIRST)).state).toMatchObject({
				kind: 'empty_period',
				statement: 'Nothing logged in the last 4 weeks',
				longer: { href: '/progress?view=load' }
			});
			expect(loadScreen(quiet('4w').general(0, null)).state).toMatchObject({
				kind: 'new',
				statement: 'Nothing logged yet',
				lead: 'Finish a session and it shows here.'
			});
			// No chart, so no numbers.
			expect(loadScreen(quiet('4w').general(0, FIRST)).numbers).toBeNull();
		});
	});
});

describe('consistencyScreen (6.5)', () => {
	it('says the sessions done of those due, and every week trained when it was', () => {
		expect(consistencyScreen(dashboard()).statement).toBe(
			'You did 57 of 60 sessions and trained every week'
		);
		const d = dashboard();
		const gap = d.sessions.weeks.map((w, i) => (i === 3 ? { ...w, sessions: 0 } : w));
		expect(consistencyScreen({ ...d, sessions: { ...d.sessions, weeks: gap } }).statement).toBe(
			'You did 57 of 60 sessions'
		);
	});

	it('does not say every week trained when the period opens with a week off after earlier training', () => {
		// Months of training before the period (FIRST), then its first week missed whole: the bars
		// draw it as 0 %, so the sentence must not say every week was trained.
		const d = dashboard();
		const off = (weeks: number[]) => ({
			...d.sessions,
			weeks: d.sessions.weeks.map((w, i) => (weeks.includes(i) ? { ...w, sessions: 0 } : w))
		});
		expect(consistencyScreen({ ...d, sessions: off([0]) }).statement).toBe(
			'You did 57 of 60 sessions'
		);
		// The weeks before the owner's first workout are not weeks off: from it on, every week had one.
		const { starts } = build('12w');
		expect(
			consistencyScreen({ ...d, firstActivity: starts[3]!, sessions: off([0, 1, 2]) }).statement
		).toBe('You did 57 of 60 sessions and trained every week');
	});

	it('says the sessions a week with no plan to count against, and that adherence needs one', () => {
		const d = dashboard();
		const none = { ...counts(0, 0), through: '' };
		const unplanned = dashboard({
			adherence: {
				weeks: d.adherence.weeks.map((w) => ({ ...w, ...none })),
				inProgress: { ...d.adherence.inProgress, ...none },
				total: { ...counts(0, 0), extra: 60 }
			}
		});
		const screen = consistencyScreen(unplanned);
		expect(screen.statement).toBe('You train 5 sessions a week, with no plan to count against');
		expect(screen.rows.map((r) => [r.name, r.value])).toEqual([['Off the plan', '60']]);
		expect(screen.how.lines.find((l) => l.testid === 'general-no-plan')!.text).toContain(
			'Adherence needs a plan'
		);
		expect(screen.how.figures.map((f) => f.testid)).toEqual(['tile-sessions']);
		expect(screen.how.twins.map((t) => t.testid)).toEqual(['chart-sessions']);
		expect(screen.chart).toBeNull();
		// With no chart, only the table twin: the numbers page has the twin alone.
		expect(screen.numbers).toBeNull();
	});

	it('says the sessions a week over the weeks since the owner’s first workout', () => {
		// The first workout in the period's tenth week, 4 sessions in each of the three weeks since,
		// no plan: 4 a week, not the 1 that dividing by all 12 weeks said.
		const { starts } = build('12w');
		const d = dashboard({ firstActivity: starts[9]! });
		const none = { ...counts(0, 0), through: '' };
		const screen = consistencyScreen({
			...d,
			adherence: {
				weeks: d.adherence.weeks.map((w) => ({ ...w, ...none })),
				inProgress: { ...d.adherence.inProgress, ...none },
				total: { ...counts(0, 0), extra: 12 }
			},
			sessions: {
				...d.sessions,
				weeks: d.sessions.weeks.map((w, i) => ({ ...w, sessions: i < 9 ? 0 : 4 }))
			},
			figures: { ...d.figures, sessions: { ...d.figures.sessions, value: 12 } }
		});
		expect(screen.statement).toBe('You train 4 sessions a week, with no plan to count against');
	});

	it('says a plan that starts this week is counted after Sunday, as its rows count it (one answer)', () => {
		// Off the plan for twelve weeks, then a program from this Monday: the rows and How count the
		// plan, so the sentence must not say there is none.
		const d = dashboard();
		const none = { ...counts(0, 0), through: '' };
		const screen = consistencyScreen({
			...d,
			adherence: {
				weeks: d.adherence.weeks.map((w) => ({ ...w, ...none })),
				inProgress: d.adherence.inProgress,
				total: { ...counts(0, 0), extra: 60 }
			}
		});
		expect(screen.statement).toBe(
			'You train 5 sessions a week, and your plan is counted after Sunday'
		);
		expect(screen.rows.map((r) => r.data?.['key'])).toEqual([
			'completed',
			'skipped',
			'missed',
			'moved',
			'extra'
		]);
		expect(screen.how.lines.map((l) => l.testid)).toContain('adherence-so-far');
		expect(screen.how.lines.map((l) => l.testid)).not.toContain('general-no-plan');
	});

	it('draws adherence a week as plain bars, its ends the weeks’ own counts', () => {
		const chart = consistencyScreen(dashboard()).chart!;
		expect(chart).toMatchObject({
			body: 'bar',
			title: 'Adherence a week',
			from: '5 of 5 in August',
			to: '2 of 5 last week'
		});
		expect(chart.data.plain).toBe(true);
		expect(chart.body === 'bar' && chart.data.target).toBeUndefined();
	});

	it('says each week’s sessions done of those planned as numbers, this week so far', () => {
		const numbers = consistencyScreen(dashboard()).numbers!;
		expect(numbers.lead).toBe('Sessions done of those planned, each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			name: 'This week',
			value: `2 of 3`,
			// 2 done of the 3 due so far is the 66.7 the series says for this week.
			dataValue: 66.7,
			strong: true,
			data: { 'in-progress': 'true' }
		});
		// The last complete week's own counts, as the chart's last end says them ('2 of 5').
		expect(numbers.rows[1]).toMatchObject({ name: '26 October', value: '2 of 5', dataValue: 40 });
		expect(numbers.rows[2]).toMatchObject({ name: '19 October', value: '5 of 5', dataValue: 100 });
	});

	it('lists the period’s counts as two columns under adherence-counts, moved among them', () => {
		const screen = consistencyScreen(dashboard());
		expect(screen.rowsTestid).toBe('adherence-counts');
		expect(screen.rows.map((r) => [r.name, r.value, r.change, r.data, r.dataValue])).toEqual([
			['Done', '57', null, { key: 'completed' }, 57],
			['Skipped on purpose', '3', null, { key: 'skipped' }, 3],
			['Missed', '0', null, { key: 'missed' }, 0],
			['Moved to another day', '0', null, { key: 'moved' }, 0],
			['Off the plan', '4', null, { key: 'extra' }, 4]
		]);
	});

	it('works it out: adherence and sessions, this week so far, and both twins', () => {
		const { how } = consistencyScreen(dashboard());
		expect(how.method.map((m) => m.term)).toEqual(['Up, level or down', 'Adherence', 'Sessions']);
		expect(how.figures.map((f) => [f.testid, f.dataValue])).toEqual([
			['tile-adherence', 95],
			['tile-sessions', 60]
		]);
		expect(how.lines).toEqual([
			expect.objectContaining({ testid: 'consistency-context' }),
			{
				text: 'This week so far: 2 of 6 done · 3 to come · 1 missed',
				testid: 'adherence-so-far'
			}
		]);
		expect(how.twins.map((t) => [t.testid, t.label])).toEqual([
			['chart-adherence', 'Adherence by week, as numbers'],
			['chart-sessions', 'Sessions by week, as numbers']
		]);
	});

	describe('its states', () => {
		it('says the first week of training is under way, with what is done of the plan so far', () => {
			const screen = consistencyScreen(quiet().general(2, THIS_MONDAY));
			expect(screen.state).toMatchObject({
				kind: 'first_week',
				statement: 'Your first week of training is under way',
				testid: 'consistency-intro'
			});
			expect(screen.state!.rows.map((r) => [r.name, r.value])).toEqual([['Done so far', '2 of 6']]);
			expect(screen.how.lines.map((l) => l.testid)).toContain('adherence-so-far');
		});

		it('says nothing logged yet to a new owner, and nothing logged in the period after training', () => {
			expect(consistencyScreen(quiet().general(0, null)).state).toMatchObject({
				kind: 'new',
				statement: 'Nothing logged yet'
			});
			expect(consistencyScreen(quiet().general(0, FIRST)).state).toMatchObject({
				kind: 'empty_period',
				statement: 'Nothing logged in the last 12 weeks'
			});
		});
	});
});

describe('recoveryScreen (6.6)', () => {
	const said = (results: Partial<Record<GeneralMetric, TrendResult>>) =>
		recoveryScreen(dashboard({}, '12w', results)).statement;

	it('says the verdict, then up to two measures that moved, better first, as their numbers move', () => {
		expect(said({ energy: real('up', true) })).toBe(
			'You are recovering well. Energy is up and sleep is holding'
		);
		// Soreness that is better is down; stress that is worse is up.
		expect(said({ energy: real('up', true), soreness: real('down', true) })).toBe(
			'You are recovering well. Energy is up and soreness is down'
		);
		expect(said({ stress: real('up', false) })).toBe(
			'Your recovery is mixed. Stress is up and energy is holding'
		);
		expect(said({})).toBe('You are recovering well');
		const all = { energy: real('up', true), sleep: real('up', true), soreness: real('down', true) };
		expect(said(all)).toBe('Your recovery is getting better. Energy is up and sleep is up');
		const slipping = { energy: real('down', false), sleep: real('down', false) };
		expect(said({ ...slipping, soreness: real('up', false), stress: real('up', false) })).toBe(
			'Your recovery is slipping. Energy is down and sleep is down'
		);
		const soon = { energy: short, sleep: short, soreness: short, stress: short };
		expect(said(soon)).toBe('A few more check-ins and your recovery has a trend');
	});

	it('draws the first measure with two weeks as a plain line, its ends named for it', () => {
		const chart = recoveryScreen(dashboard()).chart!;
		expect(chart).toMatchObject({
			body: 'line',
			title: 'Energy',
			from: 'Energy 3 of 5 in August',
			to: '4 of 5 now'
		});
		expect(chart.data.plain).toBe(true);
		// Sleep in hours when it leads.
		const d = dashboard();
		const sleepFirst = recoveryScreen({
			...d,
			figures: {
				...d.figures,
				energy: { ...d.figures.energy, series: build('12w').points(Array(13).fill(null)) }
			}
		}).chart!;
		expect(sleepFirst).toMatchObject({
			title: 'Sleep',
			from: 'Sleep 7.5 h in August',
			to: '7.5 h now'
		});
	});

	it('says the first measure as numbers, in its own words, this week with no check-in yet', () => {
		const numbers = recoveryScreen(dashboard()).numbers!;
		expect(numbers.lead).toBe('Your average energy each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			name: 'This week',
			value: 'Nothing yet',
			valueTone: 'quiet',
			strong: true
		});
		expect(numbers.rows[1]).toMatchObject({ name: '26 October', value: '4 of 5', dataValue: 4 });
		expect(numbers.rows[2]).toMatchObject({ value: '3.5 of 5', dataValue: 3.5 });
		// Sleep, when it leads, is in hours and lowered in the lead.
		const d = dashboard();
		const sleep = recoveryScreen({
			...d,
			figures: {
				...d.figures,
				energy: { ...d.figures.energy, series: build('12w').points(Array(13).fill(null)) }
			}
		}).numbers!;
		expect(sleep.lead).toBe('Your average sleep each week');
		expect(sleep.rows[1]!.value).toBe('7.5 h');
		expect(sleep.rows.find((r) => r.dataValue === null && !r.strong)).toBeUndefined();
	});

	it('lists the four measures with their means and the way each moved', () => {
		const { rows } = recoveryScreen(
			dashboard({}, '12w', {
				energy: real('up', true),
				soreness: real('down', true),
				stress: short
			})
		);
		expect(rows.map((r) => [r.name, r.value, r.change])).toEqual([
			['Energy', `3.5${N}/${N}5`, 'up'],
			['Sleep', `7.5${N}h`, 'steady'],
			['Soreness', `2${N}/${N}5`, 'down'],
			['Stress', `2${N}/${N}5`, 'too soon']
		]);
		expect(rows[2]!.label).toBe(`Soreness, 2${N}/${N}5, down`);
	});

	it('looks closer at the notes: the check-ins counted, and the latest written ones as text', () => {
		const screen = recoveryScreen(dashboard());
		// Twelve check-ins, two of them with words: the answer counts what it says it counts.
		expect(screen.more?.closers.map((c) => [c.key, c.title, c.answer, c.testid])).toEqual([
			['notes', 'Your notes', '12 check-ins', 'recovery-notes']
		]);
		expect(screen.more!.closers[0]!.statement).toBe('12 check-ins in the last 12 weeks');
		// Each note as its owner wrote it, its day apart: the page draws the day under the words.
		expect(screen.more!.closers[0]!.lines).toEqual([
			{ text: MARKUP, day: 'Mon 26 Oct', testid: 'recovery-note' },
			{ text: 'Slept well', day: 'Mon 19 Oct', testid: 'recovery-note' }
		]);
	});

	it('says the check-ins of the period over its words, one in the singular, and everything at All', () => {
		const statement = (d: ReturnType<typeof dashboard>) =>
			recoveryScreen(d).more!.closers[0]!.statement;
		const base = dashboard();
		// Twelve in the period's twelve weeks and one this week: thirteen check-ins.
		expect(statement(dashboard({}, '4w'))).toMatch(/^\w+ check-ins in the last 4 weeks$/);
		const only = (total: number, now: number) => ({
			...base,
			recovery: {
				...base.recovery,
				total: { ...base.recovery.total, notes: total },
				inProgress: { ...base.recovery.inProgress, notes: now }
			}
		});
		expect(statement(only(0, 1))).toBe('One check-in in the last 12 weeks');
		expect(statement(only(11, 1))).toBe('12 check-ins in the last 12 weeks');
		expect(statement(dashboard({}, 'all'))).toMatch(/ in everything you’ve logged$/);
	});

	it('draws the notes row as a link to its page, and prints a note with markup as text, never as markup, on the server', () => {
		const screen = recoveryScreen(dashboard());
		const row = render(ProgressScreenView, {
			props: { period: '12w', screen: summaryOf(screen, '12w') }
		}).body;
		expect(row).toMatch(/<a[^>]*href="\/progress\/recovery\/notes"[^>]*data-testid="closer-notes"/);
		expect(detailId('recovery', 'notes')).toBe('notes');
		expect(row).not.toContain('recovery-note');
		const { body } = render(CloserPage, {
			props: {
				detail: 'notes',
				closer: screen.more!.closers[0]!,
				state: null,
				back: { href: '/progress?view=recovery', label: 'Recovery' },
				period: '12w'
			}
		});
		expect(body).toContain('data-testid="recovery-notes"');
		expect(body).not.toContain('<b>Legs</b>');
		expect(body).not.toContain('<img');
		expect(body).toContain('&lt;b>Legs&lt;/b> heavy &lt;img src=x onerror=alert(1)>');
	});

	it('works it out: each measure’s method, its mean, change and verdict, and the four twins', () => {
		const { how } = recoveryScreen(dashboard());
		expect(how.method.map((m) => m.term)).toEqual([
			'Up, level or down',
			'Energy',
			'Sleep',
			'Soreness',
			'Stress'
		]);
		expect(how.figures.map((f) => f.testid)).toEqual([
			'figure-energy',
			'figure-sleep',
			'figure-soreness',
			'figure-stress'
		]);
		expect(how.figures[0]!.notes?.map((n) => n.testid)).toEqual([undefined, 'verdict']);
		expect(how.twins.map((t) => [t.testid, t.label])).toEqual([
			['chart-recovery-energy', 'Energy, as numbers'],
			['chart-recovery-sleep', 'Sleep, as numbers'],
			['chart-recovery-soreness', 'Soreness, as numbers'],
			['chart-recovery-stress', 'Stress, as numbers']
		]);
	});

	describe('its states', () => {
		it('says no recovery notes yet in General’s words, at every period, to an owner who never wrote one', () => {
			for (const period of ['4w', '12w', 'all'] as const) {
				const screen = recoveryScreen(quiet(period).recovery(0, null));
				expect(screen.numbers, period).toBeNull();
				expect(screen.state, period).toMatchObject({
					kind: 'new',
					statement: 'No recovery notes yet',
					lead: NO_NOTES.description,
					testid: 'recovery-intro'
				});
				expect(screen.more).toBeNull();
			}
		});

		it('says no notes in the period after earlier ones, and the first week of notes', () => {
			expect(recoveryScreen(quiet().recovery(0, FIRST)).state).toMatchObject({
				kind: 'empty_period',
				statement: 'No recovery notes in the last 12 weeks',
				longer: { href: '/progress?view=recovery&period=26w' }
			});
			const first = recoveryScreen(quiet().recovery(1, THIS_MONDAY));
			expect(first.state).toMatchObject({
				kind: 'first_week',
				statement: 'Your first week of recovery notes is under way'
			});
			expect(first.state!.rows.map((r) => [r.name, r.value])).toEqual([['Check-ins so far', '1']]);
			// This week's note is under Your notes already.
			expect(first.more?.closers.map((c) => c.answer)).toEqual(['1 check-in']);
			// Notes long before the period, none in it, one this week: back, not a first week.
			expect(recoveryScreen(quiet().recovery(1, FIRST)).state).toMatchObject({
				kind: 'empty_period',
				statement: 'No recovery notes in the last 12 weeks',
				rows: [expect.objectContaining({ name: 'Check-ins so far', value: '1' })]
			});
		});
	});
});

describe('a chart as numbers, by month (everything past two years) and at its edges', () => {
	// A Wednesday in 2028: its Monday, 11 December, is the week in progress. 4 December is the one
	// complete week whose Thursday is in December; every week before it has its Thursday in November
	// or earlier.
	const clock: Clock = { today: '2028-12-13', first: '2026-01-05' };

	/** The month dashboard: the weekly facts as given, the series as the service buckets them. */
	function monthly() {
		const { weekly, points, count } = build('all', clock);
		const base = dashboard({}, 'all', {}, clock);
		expect(base.window.bucket).toBe('month');
		return { base, weekly, points, count };
	}

	it('counts the week in progress alone, and a complete month its own complete weeks', () => {
		const { base, weekly, points, count } = monthly();
		// 5 of 5 every week but the last complete one (3 of 5); this week 2 of 3 so far.
		const rates = [...Array(count - 1).fill(100), 60, 200 / 3];
		const d: GeneralDashboard = {
			...base,
			adherence: {
				...base.adherence,
				...weekly((i) => ({ ...counts(i === count - 1 ? 3 : 5, 5), through: '' }), {
					...counts(2, 6, 1, 3),
					through: clock.today
				})
			},
			figures: {
				...base.figures,
				adherence: { ...base.figures.adherence, series: byMonth(points(rates)) }
			}
		};
		const screen = consistencyScreen(d);
		const numbers = screen.numbers!;
		expect(numbers.title).toBe('Month by month');
		expect(numbers.lead).toBe('Sessions done of those planned, each month');
		// One row for each slot of the twin, the week in progress first, named for what it is.
		expect(numbers.rows).toHaveLength(d.figures.adherence.series.length);
		expect(numbers.rows).toHaveLength(screen.how.twins[0]!.table.rows.length);
		expect(numbers.rows.slice(0, 3).map((r) => [r.name, r.value, r.dataValue])).toEqual([
			['This week', '2 of 3', 200 / 3],
			['December 2028', '3 of 5', 60],
			['November 2028', '25 of 25', 100]
		]);
		expect(numbers.rows[0]).toMatchObject({ strong: true, data: { 'in-progress': 'true' } });
		// A row's words and its number are the same weeks, in week and in month.
		expect(numbers.rows.filter((r) => r.valueTone === 'quiet')).toHaveLength(0);
	});

	it('says a week in progress with nothing due as nothing yet, not as the month before it', () => {
		const { base, weekly, points, count } = monthly();
		const d: GeneralDashboard = {
			...base,
			adherence: {
				...base.adherence,
				...weekly(() => ({ ...counts(5, 5), through: '' }), {
					...counts(0, 0),
					through: clock.today
				})
			},
			figures: {
				...base.figures,
				adherence: {
					...base.figures.adherence,
					series: byMonth(points([...Array(count).fill(100), null]))
				}
			}
		};
		const [now, december] = consistencyScreen(d).numbers!.rows;
		expect(now).toMatchObject({ name: 'This week', value: 'Nothing yet', dataValue: null });
		expect(december).toMatchObject({ name: 'December 2028', value: '5 of 5', dataValue: 100 });
	});

	it('gives a sum its in-progress week as its own row and each complete month its mean week', () => {
		const { base, points, count } = monthly();
		// 5 h every week but the last complete one (2 h); this week 1 h so far.
		const seconds = [...Array(count - 1).fill(18_000), 7200, 3600];
		const d: GeneralDashboard = {
			...base,
			figures: {
				...base.figures,
				training_time: { ...base.figures.training_time, series: byMonth(points(seconds)) }
			}
		};
		const numbers = loadScreen(d).numbers!;
		expect(numbers.title).toBe('Month by month');
		expect(numbers.rows.slice(0, 3).map((r) => [r.name, r.value, r.dataValue])).toEqual([
			['This week', `1${N}h`, 1],
			['December 2028', `2${N}h`, 2],
			['November 2028', `5${N}h`, 5]
		]);
	});

	it('says a week with sessions but no recorded time apart from a week with no session', () => {
		const { starts, points, count } = build('12w');
		const base = dashboard();
		// Week 3 had sessions without a duration (null); week 4 had none at all (0); so has this one.
		const seconds: (number | null)[] = [...Array(count).fill(18_000), 3600];
		seconds[3] = null;
		seconds[4] = 0;
		const time = loadScreen({
			...base,
			figures: {
				...base.figures,
				training_time: { ...base.figures.training_time, series: points(seconds) }
			}
		}).numbers!;
		const row = (i: number) => time.rows[count - i]!;
		expect(row(3)).toMatchObject({
			value: 'No time recorded',
			dataValue: null,
			valueTone: 'quiet'
		});
		expect(row(3).label).toMatch(/, No time recorded$/);
		expect(row(4)).toMatchObject({ value: 'No training this week', valueTone: 'quiet' });
		expect(row(5)).toMatchObject({ value: `5${N}h` });
		expect(starts).toHaveLength(count + 1);

		// The same for Muay Thai's minutes, this week included.
		const { weekly } = build('12w');
		const classes = muayThaiScreen({
			...base,
			muayThai: {
				...base.muayThai,
				...weekly(
					(i) => (i === 3 ? mt(1, null, null) : i === 4 ? mt(0, null, 0) : mt(1, 6)),
					mt(2, null, null)
				)
			}
		}).numbers!;
		expect(classes.rows[0]).toMatchObject({ name: 'This week', value: 'No time recorded' });
		expect(classes.rows[count - 3]).toMatchObject({ value: 'No time recorded', dataValue: null });
		expect(classes.rows[count - 4]).toMatchObject({ value: 'No class this week' });
	});

	it('lists every slot of Muay Thai’s twin, the weeks before its first workout too', () => {
		// The first workout was five weeks before today: the chart draws those weeks, the twin all 13.
		const first = '2026-09-28';
		const screen = muayThaiScreen(dashboard({}, '12w', {}, { today: TODAY, first }));
		expect(screen.chart!.data.slots.length).toBeLessThan(13);
		expect(screen.numbers!.rows).toHaveLength(13);
		expect(screen.numbers!.rows).toHaveLength(screen.how.twins[0]!.table.rows.length);
	});

	it('lists every slot of Consistency’s twin, the weeks with nothing due before the first included', () => {
		const { weekly, points, count } = build('12w');
		const base = dashboard();
		const d: GeneralDashboard = {
			...base,
			adherence: {
				...base.adherence,
				...weekly((i) => ({ ...(i < 3 ? counts(0, 0) : counts(5, 5)), through: '' }), {
					...counts(2, 6, 1, 3),
					through: TODAY
				})
			},
			figures: {
				...base.figures,
				adherence: {
					...base.figures.adherence,
					series: points([null, null, null, ...Array(count - 3).fill(100), 200 / 3])
				}
			}
		};
		const screen = consistencyScreen(d);
		expect(screen.chart!.data.slots).toHaveLength(10);
		expect(screen.numbers!.rows).toHaveLength(13);
		expect(screen.numbers!.rows).toHaveLength(screen.how.twins[0]!.table.rows.length);
		expect(screen.numbers!.rows.at(-1)).toMatchObject({
			name: '10 August',
			value: 'Nothing planned this week',
			dataValue: null,
			valueTone: 'quiet'
		});
	});
});
