/**
 * Progress → Running as one screen (screens/running.ts, spec v2/14 6.2 and 7), built from a
 * hand-made running dashboard, in km and in miles: the sentence (distance, then the first pace with
 * a real trend), weekly distance as plain bars with its ends in words, the long run, the paces and
 * runs a week as rows with their kept hooks, Look closer (best efforts and races, heart rate, pace
 * by run type), How it's worked out with every twin the old view drew, and the states.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { MetricId } from '#lib/domain/analytics/metrics.ts';
import { periodWindow, trendWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { TrendFigures, TrendResult } from '#lib/domain/analytics/trend.ts';
import type { SeriesPoint } from '#lib/domain/analytics/types.ts';
import type { SessionType } from '#lib/domain/training/vocabulary.ts';
import type {
	MileageWeek,
	RunningDashboard,
	ShownEffort,
	TypePaceFigure
} from '#lib/server/services/analytics/running.ts';
import HowPage from '../HowPage.svelte';
import CloserPage from '../CloserPage.svelte';
import { closerDetail, detailId, summaryOf } from '../detail.ts';
import ProgressScreenView from '../ProgressScreen.svelte';
import type { Closer, FigureRow, ProgressScreen } from '../screen.ts';
import { MAX_ROWS, runningScreen } from './running.ts';

/** A Wednesday: Monday to Wednesday are the week in progress. */
const TODAY = '2026-11-04';
const FIRST = '2025-01-06';
const N = ' ';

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
const faster: TrendResult = { verdict: 'real_trend', direction: 'down', good: true, ...FIGURES };
const steady: TrendResult = { verdict: 'normal_variation', ...FIGURES };

const addWeeks = (monday: string, n: number) =>
	new Date(Date.parse(`${monday}T00:00:00Z`) + n * 7 * 86_400_000).toISOString().slice(0, 10);

function build(period: Period) {
	const window = periodWindow(TODAY, period, FIRST);
	const count = window.weeks!.count;
	/** The period's complete weeks (the last `count` of `values` but one), then this week. */
	const points = (values: (number | null)[]): SeriesPoint[] => {
		const complete = values.slice(0, -1).slice(-count);
		const weeks = [...Array<number | null>(count - complete.length).fill(null), ...complete];
		return [
			...weeks.map((value, i) => ({
				at: addWeeks(window.weeks!.from, i),
				value,
				inProgress: false
			})),
			{ at: window.inProgress.weekStart, value: values.at(-1) ?? null, inProgress: true }
		];
	};
	const trend = (metric: MetricId, result = rising) => ({
		metric,
		window: trendWindow(window),
		result
	});
	const kpi = (metric: MetricId, value: number | null, previous: number | null) => ({
		metric,
		value,
		previous,
		delta: value !== null && previous !== null ? value - previous : null,
		pct: null,
		change: value !== null && previous !== null ? ('better' as const) : null,
		words: ''
	});
	return { window, count, points, trend, kpi };
}

/** A run type's pace (s/km) over the period, judged faster against the weeks before. */
function pace(
	period: Period,
	sessionType: SessionType,
	metric: MetricId | null,
	secondsPerKm: number | null,
	text: string
): TypePaceFigure {
	const { points, trend, kpi } = build(period);
	return {
		sessionType,
		about: null,
		period: secondsPerKm === null ? null : { text, value: secondsPerKm },
		points: points([...Array(12).fill(secondsPerKm), null]),
		kpi: metric
			? kpi(metric, secondsPerKm, secondsPerKm === null ? null : secondsPerKm + 12)
			: null,
		trend: metric ? trend(metric, faster) : null
	};
}

const TEMPO = (period: Period) => pace(period, 'tempo_run', 'pace_tempo', 288, `4:48${N}/km`);
const RECOVERY = (period: Period) => pace(period, 'recovery_run', null, 360, `6:00${N}/km`);

/** Twelve weeks of 16 km, a plan of 20 km and 3 runs a week, in km. */
function dashboard(parts: Partial<RunningDashboard> = {}, period: Period = '12w') {
	const { window, count, points, trend, kpi } = build(period);
	const metres = [...Array(12).fill(16_000), 8_000];
	const week = (i: number, inProgress = false): MileageWeek => ({
		weekStart: inProgress ? window.inProgress.weekStart : addWeeks(window.weeks!.from, i),
		inProgress,
		distance: { text: '', value: 16_000 },
		runs: 3,
		longest: { text: '', value: 10_000 },
		planned: { text: '', value: 20_000 },
		plannedByTime: 0
	});
	const effort = (parts: Partial<ShownEffort>): ShownEffort => ({
		id: 'w-1',
		label: 'best_effort',
		kind: 'measured',
		on: new Date('2026-10-04T15:00:00Z'),
		day: '2026-10-04',
		distanceMetres: 10_000,
		durationSeconds: 3300,
		paceSecondsPerKm: 330,
		eventName: null,
		pace: { text: `5:30${N}/km`, value: 330 },
		time: '55:00',
		...parts
	});
	const board: RunningDashboard = {
		period,
		window,
		firstActivity: FIRST,
		firstOf: FIRST,
		trendWindow: trendWindow(window),
		units: { weight: 'kg', distance: 'km' },
		mileage: {
			about: null as never,
			weeks: Array.from({ length: count }, (_, i) => week(i)),
			inProgress: week(0, true),
			points: points(metres),
			mean: { text: `16${N}km`, value: 16_000 },
			longestRun: { text: `10${N}km`, value: 10_000 },
			kpi: kpi('mileage', 16_000, 14_000),
			soFar: {
				metric: 'mileage',
				value: 8_000,
				lastWeek: 6_000,
				text: 'This week so far: 8 km · 6 km by Wednesday last week'
			},
			trend: trend('mileage')
		},
		pace: [TEMPO(period), RECOVERY(period)],
		longRuns: {
			about: null as never,
			weeks: [
				{
					...{ weekStart: addWeeks(window.weeks!.from, 4), inProgress: false, run: null },
					...{ found: 'long_run_session', previousMetres: 12_000, changePct: 16.7, jump: true },
					distance: { text: `14${N}km`, value: 14_000 }
				}
			],
			points: points([...Array(12).fill(12_000), null]),
			trend: trend('long_run')
		},
		efforts: [
			{
				...{ distance: '10k', label: '10K', metres: 10_000 },
				best: effort({}),
				efforts: [effort({})],
				reported: [
					effort({
						...{ id: 'race-1', label: 'reported', kind: 'reported', on: null, day: null },
						...{ eventName: 'Riverside 10K', durationSeconds: 2880, time: '48:00' }
					})
				]
			}
		],
		frequency: {
			...{ runs: 36, perWeek: 3, byType: {}, inProgress: 1 },
			about: null as never,
			points: points([...Array(12).fill(3), 1]),
			kpi: kpi('run_frequency', 3, 3),
			trend: trend('run_frequency')
		},
		heartRate: {
			tracked: true,
			text: 'Average heart rate by run type, from the runs that carry one',
			byType: [
				{ sessionType: 'long_run', tracked: 8, availability: { ready: true }, avgHr: 146.4 },
				{
					sessionType: 'tempo_run',
					tracked: 2,
					availability: { ready: false, have: 2, need: 4, unit: 'runs' },
					avgHr: null
				}
			]
		},
		...parts
	};
	return board;
}

const closer = (screen: ProgressScreen, key: string): Closer =>
	screen.more!.closers.find((c) => c.key === key)!;

/** Every row on the screen that carries `testid`: the rows, and each Look closer's. */
const hooked = (screen: ProgressScreen, testid: string): FigureRow[] =>
	[...screen.rows, ...(screen.more?.closers.flatMap((c) => c.rows) ?? [])].filter(
		(row) => row.testid === testid
	);

describe('runningScreen, a history', () => {
	const screen = runningScreen(dashboard());

	it('says the distance, then the first pace with a real trend', () => {
		expect(screen).toMatchObject({ view: 'running', stage: 'history', label: 'Running' });
		expect(screen.statement).toBe(
			`You run 16${N}km a week now, more than before, and your tempo pace is quicker`
		);
		expect(screen.state).toBeNull();
	});

	it('adds no pace clause when no pace has a real trend', () => {
		const tempo = TEMPO('12w');
		const board = dashboard({ pace: [{ ...tempo, trend: { ...tempo.trend!, result: steady } }] });
		expect(runningScreen(board).statement).toBe(`You run 16${N}km a week now, more than before`);
	});

	it('says the service’s mean week, How’s Weekly distance, and draws every week it counts', () => {
		// Months of training, the period's first four weeks without a run, then 16 km a week: the
		// service's mean is over all 12 (10.7 km), which How's figure and the home's row say too,
		// and the chart draws the four weeks as 0, not from the first run.
		const { points } = build('12w');
		const board = dashboard({
			mileage: {
				...dashboard().mileage,
				points: points([0, 0, 0, 0, ...Array(8).fill(16_000), 8_000]),
				mean: { text: `10.7${N}km`, value: 10_667 }
			}
		});
		const screen = runningScreen(board);
		expect(screen.statement).toMatch(new RegExp(`^You run 10\\.7${N}km a week`));
		expect(screen.chart).toMatchObject({ from: `0${N}km a week in August` });
		expect(screen.chart!.data.slots).toHaveLength(13);
		// The numbers say each of those weeks too: the four off are weeks without a run.
		const numbers = screen.numbers!;
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows.filter((r) => r.value === 'No run this week')).toHaveLength(4);
		expect(numbers.rows.filter((r) => r.value === `16${N}km`)).toHaveLength(8);
	});

	it('says the distance as numbers: this week first so far, then each week newest first', () => {
		const numbers = screen.numbers!;
		expect(numbers.title).toBe('Week by week');
		expect(numbers.lead).toBe('How far you ran each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			testid: 'numbers-row',
			name: 'This week',
			strong: true,
			data: { 'in-progress': 'true' }
		});
		// The Monday before this one (2 November) is 26 October.
		expect(numbers.rows[1]).toMatchObject({
			name: '26 October',
			value: `16${N}km`,
			label: `26 October, 16${N}km`,
			dataValue: 16
		});
		// Each is the twin's cell for its week, oldest first there.
		const twin = screen.how.twins[0]!.table.rows;
		expect(twin).toHaveLength(13);
		[...numbers.rows].reverse().forEach((r, i) => {
			const cell = twin[i]!.values[0];
			expect(r.dataValue === null ? null : String(r.dataValue), r.name).toBe(cell ?? null);
		});
	});

	it('draws weekly distance as plain bars, its ends in words', () => {
		const chart = screen.chart!;
		expect(chart.body).toBe('bar');
		expect(chart.title).toBe('Weekly distance');
		expect(chart.from).toBe(`16${N}km a week in August`);
		expect(chart.to).toBe(`16${N}km last week`);
		expect(chart.data.plain).toBe(true);
		// The plan is the twin's: plain bars carry none.
		expect('planned' in chart.data && chart.data.planned).toBeFalsy();
	});

	it('lists the long run, the paces with runs and runs a week, the values 110 px wide', () => {
		expect(screen.wide).toBe(true);
		expect(screen.rows.map((r) => [r.name, r.value, r.change])).toEqual([
			['Long run', `10${N}km`, 'up'],
			['Tempo pace', `4:48${N}per km`, '−0:12'],
			['Runs a week', '3', 'up']
		]);
		const [long, tempo] = screen.rows;
		expect(long).toMatchObject({ valueTestid: 'longest-run', dataValue: 10_000 });
		expect(tempo).toMatchObject({
			testid: 'pace-type',
			valueTestid: 'pace',
			dataValue: 288,
			data: { type: 'tempo_run' },
			label: `Tempo pace, 4:48${N}per km, 12 seconds quicker`
		});
	});

	it('looks closer at best efforts and races, heart rate, and pace by run type', () => {
		expect(screen.more?.closers.map((c) => [c.key, c.testid, c.answer])).toEqual([
			['efforts', 'running-efforts', '10K in 55:00'],
			['heart-rate', 'running-hr', `146${N}bpm, long run`],
			['paces', undefined, null]
		]);
		const efforts = closer(screen, 'efforts');
		// Each distance's best effort, each reported race after them, then the longest run: the
		// best effort's day is the third column, the race has none in this fixture.
		expect(
			efforts.rows.map((r) => [r.testid, r.name, r.value, r.change, r.dataValue, r.data])
		).toEqual([
			['effort', '10K', '55:00', '4 Oct', 3300, { label: 'Best effort' }],
			['effort', '10K race', '48:00', null, 2880, { label: 'Reported' }],
			['efforts-longest', 'Longest run', `10${N}km`, null, 10_000, undefined]
		]);
		expect(efforts.changeWidth).toBe('date');
		expect(efforts.rows[1]!.notes).toEqual([{ text: 'Riverside 10K' }]);
		const hr = closer(screen, 'heart-rate');
		expect(hr.rows.map((r) => [r.name, r.value])).toEqual([
			['Long run', `146${N}bpm`],
			['Tempo run', null]
		]);
	});

	it('finds each run type’s pace once: a row’s in the rows, the rest under Pace by run type', () => {
		const paces = closer(screen, 'paces');
		expect(paces.wide).toBe(true);
		expect(paces.rows.map((r) => r.data?.['type'])).toEqual(['tempo_run', 'recovery_run']);
		expect(hooked(screen, 'pace-type').map((r) => r.data?.['type'])).toEqual([
			'tempo_run',
			'recovery_run'
		]);
		// The row's value cell carries the pace's hook only where its row does.
		expect(paces.rows.map((r) => r.valueTestid)).toEqual([undefined, 'pace']);
		expect(paces.twins.map((t) => t.label)).toEqual([
			'Tempo run pace, as numbers',
			'Recovery run pace, as numbers'
		]);
	});

	it('works it out: the method, the distance and runs figures, the jumps, and every twin', () => {
		expect(screen.how.method.map((m) => m.term)).toEqual([
			'Up, level or down',
			'Weekly distance',
			'Pace',
			'Long run',
			'Runs a week'
		]);
		const pace = screen.how.method.find((m) => m.testid === 'running-pace')!;
		expect(pace.text).toContain('min/km (lower is faster)');
		expect(screen.how.figures.map((f) => [f.testid, f.dataValue])).toEqual([
			['tile-mileage', 16_000],
			['tile-runs', 3]
		]);
		expect(screen.how.figures[0]!.notes?.map((n) => n.testid)).toEqual([
			undefined,
			'verdict',
			'so-far'
		]);
		expect(screen.how.lines.map((l) => l.testid)).toEqual(['running-context', 'long-run-jumps']);
		// The paces' twins are under Pace by run type, which lists every type: each twin once.
		expect(screen.how.twins.map((t) => [t.testid, t.label])).toEqual([
			['chart-mileage', 'Distance by week, as numbers'],
			['chart-long-run', 'Long run by week, as numbers'],
			['chart-runs', 'Runs by week, as numbers']
		]);
		// The distance twin keeps the plan, and every week of the period with this one so far.
		const mileage = screen.how.twins[0]!.table;
		expect(mileage.columns.map((c) => c.label)).toEqual(['Distance', 'Planned']);
		expect(mileage.rows).toHaveLength(13);
	});

	it('never repeats a column label in a twin, which ChartTable keys its columns by', () => {
		const twins = [...screen.how.twins, ...(screen.more?.closers.flatMap((c) => c.twins) ?? [])];
		for (const twin of twins) {
			const labels = twin.table.columns.map((c) => c.label);
			expect(new Set(labels).size, twin.title).toBe(labels.length);
		}
	});

	it('draws each twin once, so no two table regions share a name', () => {
		const twins = [...screen.how.twins, ...(screen.more?.closers.flatMap((c) => c.twins) ?? [])];
		const titles = twins.map((t) => t.title);
		expect(new Set(titles).size, titles.join(' · ')).toBe(titles.length);
		// With every pace in the rows there is no Pace by run type, and How keeps their twins.
		const tempoOnly = runningScreen(dashboard({ pace: [TEMPO('12w')] }));
		expect(tempoOnly.more?.closers.map((c) => c.key)).not.toContain('paces');
		expect(tempoOnly.how.twins.map((t) => t.label)).toContain('Tempo run pace, as numbers');
	});
});

describe('runningScreen, more rows than fit', () => {
	it('keeps three paces in the rows and puts the rest under Pace by run type', () => {
		const p = (type: SessionType, metric: MetricId, s: number) =>
			pace(
				'12w',
				type,
				metric,
				s,
				`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}${N}/km`
			);
		const screen = runningScreen(
			dashboard({
				pace: [
					p('long_run', 'pace_long', 330),
					p('interval_run', 'pace_intervals', 250),
					p('easy_run', 'pace_easy', 360),
					TEMPO('12w')
				]
			})
		);
		expect(screen.rows).toHaveLength(MAX_ROWS);
		expect(screen.rows.map((r) => r.name)).toEqual([
			'Long run',
			'Easy pace',
			'Tempo pace',
			'Interval pace',
			'Runs a week'
		]);
		expect(screen.statement).toContain('and your easy pace is quicker');
		expect(hooked(screen, 'pace-type').map((r) => r.data?.['type'])).toEqual([
			'easy_run',
			'tempo_run',
			'interval_run',
			'long_run'
		]);
	});
});

describe('runningScreen, a mile owner', () => {
	it('writes the pace per mile, its change per mile too', () => {
		const board = dashboard({
			units: { weight: 'lb', distance: 'mi' },
			pace: [pace('12w', 'tempo_run', 'pace_tempo', 288, `7:43${N}/mi`)]
		});
		const [, tempo] = runningScreen(board).rows;
		// 12 s/km quicker is 19 s a mile quicker.
		expect(tempo).toMatchObject({ value: `7:43${N}per mile`, change: '−0:19' });
	});

	it('draws the weekly distance in miles, its ends and its twin too, and the week so far', () => {
		const board = dashboard({ units: { weight: 'lb', distance: 'mi' } });
		const screen = runningScreen(board);
		// 16 km a week is 9.9 miles; the bars, their ends and the twin all say miles.
		expect(screen.chart!.data.unit).toBe('mi');
		expect(screen.chart).toMatchObject({
			from: `9.9${N}mi a week in August`,
			to: `9.9${N}mi last week`
		});
		const chart = screen.chart!;
		expect(chart.body === 'bar' && chart.data.series[0]!.values[0]).toMatchObject({ text: '9.9' });
		expect(screen.how.twins[0]!.table.columns[0]).toMatchObject({ label: 'Distance', unit: 'mi' });
		expect(screen.numbers!.rows[1]).toMatchObject({ value: `9.9${N}mi`, dataValue: 9.9 });
		// A first week's distance so far, 5 km, is 3.1 miles.
		const first = runningScreen(
			dashboard({
				units: { weight: 'lb', distance: 'mi' },
				mileage: {
					...board.mileage,
					points: build('12w').points([...Array(12).fill(0), 5_000]),
					mean: null,
					longestRun: null,
					soFar: { ...board.mileage.soFar, value: 5_000 },
					inProgress: { ...board.mileage.inProgress, runs: 1 },
					kpi: { ...board.mileage.kpi, value: null, previous: null, delta: null }
				}
			})
		);
		expect(first.stage).toBe('first_week');
		expect(first.state!.rows[0]).toMatchObject({
			name: 'Distance so far',
			value: `3.1${N}mi`,
			dataValue: 5_000
		});
	});
});

describe('runningScreen, the states', () => {
	/**
	 * No run in the period's weeks; `runs` this week; `earlier` runs before the period; `first` the
	 * day of the owner's first run (none ever unless there were runs before), as the view asks for
	 * it (firstOf). Their first workout of any kind is FIRST.
	 */
	const quiet = (
		runs: number,
		period: Period = '12w',
		earlier = false,
		efforts = true,
		first: string | null = earlier ? FIRST : null
	) => {
		const { points } = build(period);
		const base = dashboard({}, period);
		return dashboard(
			{
				firstActivity: FIRST,
				firstOf: first,
				mileage: {
					...base.mileage,
					points: points([...Array(12).fill(0), runs ? 5_000 : 0]),
					mean: null,
					longestRun: null,
					inProgress: { ...base.mileage.inProgress, runs },
					kpi: { ...base.mileage.kpi, value: null, previous: earlier ? 14_000 : null, delta: null }
				},
				efforts: efforts ? base.efforts.map((x) => ({ ...x, best: null, efforts: [] })) : []
			},
			period
		);
	};

	it('says the first week of running is under way, with the week so far', () => {
		const screen = runningScreen(quiet(1, '12w', false, false));
		expect(screen.stage).toBe('first_week');
		expect(screen.statement).toBe('Your first week of running is under way');
		expect(screen.state).toMatchObject({ kind: 'first_week', testid: 'running-intro' });
		expect(screen.state!.rows.map((r) => [r.name, r.dataValue])).toEqual([
			['Distance so far', 8_000],
			['Runs so far', 1]
		]);
		expect(screen.chart).toBeNull();
		expect(screen.rows).toEqual([]);
		expect(screen.more).toBeNull();
		// The week so far is said under the distance figure, in How.
		expect(screen.how.figures[0]!.testid).toBe('tile-mileage');
		expect(screen.how.twins).toEqual([]);
		expect(screen.numbers).toBeNull();
	});

	it('says no runs yet, and keeps a reported race under Look closer', () => {
		const screen = runningScreen(quiet(0));
		expect(screen.state).toMatchObject({
			kind: 'new',
			statement: 'No runs yet',
			lead: 'Log a run and your distance and pace show here.'
		});
		expect(screen.more?.closers.map((c) => [c.key, c.answer])).toEqual([
			['efforts', 'None in these weeks']
		]);
		expect(closer(screen, 'efforts').rows.map((r) => r.name)).toEqual(['10K race']);
		expect(runningScreen(quiet(0, '12w', false, false)).more).toBeNull();
	});

	it('says an empty period of itself, and offers the next longer one', () => {
		const screen = runningScreen(quiet(0, '4w', true, false));
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No runs in the last 4 weeks',
			longer: { label: 'Look back over 12 weeks', href: '/progress?view=running' }
		});
	});

	it('tells an owner back running this week after a longer break of the empty period, with the week so far', () => {
		// Runs long before these 4 weeks, none in them, one this week: not their first week of running.
		const screen = runningScreen(quiet(1, '4w', true, false));
		expect(screen.stage).toBe('first_week');
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No runs in the last 4 weeks',
			longer: { label: 'Look back over 12 weeks', href: '/progress?view=running' }
		});
		expect(screen.state!.rows.map((r) => r.name)).toEqual(['Distance so far', 'Runs so far']);
	});

	it('tells an owner whose runs are older than the weeks it reads of the empty period, not that there are none', () => {
		// No run in the 4 weeks or the 4 before: the owner's training began in 2025.
		const screen = runningScreen(quiet(0, '4w', false, false, FIRST));
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'No runs in the last 4 weeks',
			lead: 'Your earlier training is still here.',
			longer: { label: 'Look back over 12 weeks', href: '/progress?view=running' }
		});
		// A first run in the period means none before it: no runs yet.
		const lately = runningScreen(
			quiet(0, '12w', false, false, addWeeks(build('12w').window.weeks!.from, 3))
		);
		expect(lately.state).toMatchObject({ kind: 'new', statement: 'No runs yet' });
		// Over everything, nothing is nothing ever.
		expect(runningScreen(quiet(0, 'all', false, false, FIRST)).state).toMatchObject({
			kind: 'new',
			statement: 'No runs yet'
		});
	});

	it('says no runs yet at every period to an owner who trains but has never run', () => {
		// Lifting since 2025 (their first workout), no run ever.
		for (const period of ['4w', '12w', '26w', '52w', 'all'] as const) {
			const screen = runningScreen(quiet(0, period, false, false, null));
			expect(screen.state, period).toMatchObject({
				kind: 'new',
				statement: 'No runs yet',
				longer: null
			});
		}
	});

	it('keys its Look closer rows apart at every stage, as the screen keys them (each_key_duplicate)', () => {
		const boards = [dashboard(), dashboard({}, '4w'), dashboard({}, 'all'), quiet(1), quiet(0)];
		for (const board of boards) {
			const keys = runningScreen(board).more?.closers.map((c) => c.key) ?? [];
			expect(new Set(keys).size, keys.join(' ')).toBe(keys.length);
		}
	});
});

describe('the Running screen as the server renders it', () => {
	it('draws each kept hook once, the paces 110 px wide, and each Look closer row as a link', () => {
		const screen = runningScreen(dashboard());
		const { body } = render(ProgressScreenView, {
			props: { period: '12w', screen: summaryOf(screen, '12w') }
		});
		expect(body).toContain('<span class="visually-hidden">Running: </span>');
		// The rows' paces: one run type's row (the tempo's); the other is under Pace by run type.
		expect(body.match(/data-testid="pace-type"/g)).toHaveLength(1);
		expect(body.match(/data-testid="pace"/g)).toHaveLength(1);
		expect(body).toMatch(/data-testid="longest-run" data-value="10000"/);
		for (const id of ['efforts', 'heart-rate', 'paces'])
			expect(body).toMatch(
				new RegExp(`<a[^>]*href="/progress/running/${id}"[^>]*data-testid="closer-${id}"`)
			);
		// Its bodies are the pages': nothing of them is on the screen, and nothing is a disclosure.
		for (const id of ['running-efforts', 'running-hr', 'effort'])
			expect(body, id).not.toContain(`data-testid="${id}"`);
		expect(body).not.toContain('<details');
		// How it's worked out is a link to its page; its hooks are the page's (HowPage).
		expect(body).toContain('href="/progress/running/how"');
		const { twins: _twins, ...how } = screen.how;
		const page = render(HowPage, { props: { how, numbersHref: '/progress/running/numbers' } }).body;
		for (const id of ['tile-mileage', 'tile-runs', 'running-pace'])
			expect(page).toContain(`data-testid="${id}"`);
	});

	it('draws each closer’s page with its kept hooks, the paces 110 px wide', () => {
		const screen = runningScreen(dashboard());
		const page = (key: string) =>
			render(CloserPage, {
				props: {
					detail: closerDetail(key) as 'efforts',
					closer: closer(screen, key),
					state: null,
					back: { href: '/progress?view=running', label: 'Running' },
					period: '12w'
				}
			}).body;
		const efforts = page('efforts');
		expect(efforts).toContain('data-testid="running-efforts"');
		expect(efforts.match(/data-testid="effort"/g)).toHaveLength(2);
		expect(efforts).toMatch(
			/<h2[^>]*data-testid="detail-statement"[^>]*>Your fastest 10K came last month</
		);
		expect(page('heart-rate')).toContain('data-testid="running-hr"');
		expect(page('heart-rate')).toMatch(
			new RegExp(`<h2[^>]*data-testid="detail-statement"[^>]*>Your long runs average 146${N}bpm<`)
		);
		const paces = page('paces');
		expect(paces).toMatch(
			/<h2[^>]*data-testid="detail-statement"[^>]*>Your tempo pace is quicker</
		);
		expect(paces).toMatch(/<ul class="rows[^"]*\swide[\s"]/);
		expect(paces.match(/data-testid="pace-type"/g)).toHaveLength(1);
		expect(paces.match(/data-testid="pace"/g)).toHaveLength(1);
		expect(paces).toContain('data-testid="chart-pace"');
	});

	it('gives every Look closer row a page of its own, a detail Running has', () => {
		for (const c of runningScreen(dashboard()).more!.closers)
			expect(detailId('running', closerDetail(c.key)), c.key).not.toBeNull();
	});
});

describe('Running’s Look closer pages in words (v2/15 7.3)', () => {
	const base = dashboard();
	const shape = base.efforts[0]!;
	/** A reported race of the same 10K on `day`, 48:00, and the best effort of 4 Oct. */
	const race = (day: string | null, extra: Partial<ShownEffort> = {}): ShownEffort => ({
		...shape.reported[0]!,
		day,
		on: day,
		...extra
	});
	const withEfforts = (efforts: RunningDashboard['efforts']) => dashboard({ efforts });
	const effortRows = (screen: ProgressScreen) =>
		closer(screen, 'efforts').rows.filter((r) => r.testid === 'effort');

	it('says the newest best effort or race by day: its row is in 600, its day the third column', () => {
		// Tuesday of this week (Monday 2 Nov is its start): a race, newer than 4 Oct's best effort.
		const screen = runningScreen(withEfforts([{ ...shape, reported: [race('2026-11-03')] }]));
		const efforts = closer(screen, 'efforts');
		expect(efforts.statement).toBe('You raced a 10K this month');
		expect(efforts.answer).toBe('10K in 48:00');
		const [best, reported] = effortRows(screen);
		expect(reported).toMatchObject({ change: 'Tuesday', strong: true });
		expect(best).toMatchObject({ change: '4 Oct' });
		expect(best!.strong).toBeUndefined();
		// Its name carries the day for a screen reader, in order.
		expect(reported!.label).toBe('10K race, 48:00, Tuesday');
	});

	it('says the best effort when it is the newest, and its month when it is further back', () => {
		const screen = runningScreen(withEfforts([{ ...shape, reported: [race('2026-09-01')] }]));
		expect(closer(screen, 'efforts').statement).toBe('Your fastest 10K came last month');
		expect(effortRows(screen).map((r) => [r.name, r.strong ?? false])).toEqual([
			['10K', true],
			['10K race', false]
		]);
		const older = runningScreen(
			withEfforts([{ ...shape, best: { ...shape.best!, day: '2026-09-20' }, reported: [] }])
		);
		expect(closer(older, 'efforts').statement).toBe('Your fastest 10K came in September');
	});

	it('names the year in the sentence when the period spans two', () => {
		const board = dashboard({}, '52w');
		const screen = runningScreen({
			...board,
			efforts: [{ ...shape, best: { ...shape.best!, day: '2025-12-14' }, reported: [] }]
		});
		expect(closer(screen, 'efforts').statement).toBe('Your fastest 10K came in December 2025');
	});

	it('says the race line, tertiary, only when no race is reported in the period', () => {
		const none = runningScreen(withEfforts([{ ...shape, reported: [] }]));
		expect(closer(none, 'efforts').lines).toEqual([
			{ text: 'No race in these weeks. Log one as a run and it shows here.', tone: 'note' }
		]);
		expect(closer(runningScreen(base), 'efforts').lines).toEqual([]);
	});

	it('says none with no effort, and still lists the longest run', () => {
		const screen = runningScreen(
			withEfforts([{ ...shape, best: null, efforts: [], reported: [] }])
		);
		const efforts = closer(screen, 'efforts');
		expect(efforts.statement).toBe('No best effort in the last 12 weeks');
		expect(efforts.answer).toBe('None in these weeks');
		expect(efforts.rows.map((r) => r.testid)).toEqual(['efforts-longest']);
	});

	it('lists the easy heart rate when easy runs have an average, with no day', () => {
		const withEasy = dashboard({
			heartRate: {
				...base.heartRate,
				byType: [
					{ sessionType: 'easy_run', tracked: 9, availability: { ready: true }, avgHr: 146.4 },
					...base.heartRate.byType
				]
			}
		});
		const rows = closer(runningScreen(withEasy), 'efforts').rows;
		expect(rows.at(-1)).toMatchObject({
			testid: 'efforts-hr',
			name: 'Easy heart rate',
			value: `146${N}bpm`,
			change: null,
			dataValue: 146.4
		});
		// The fixture has no easy average: no row.
		expect(closer(runningScreen(base), 'efforts').rows.map((r) => r.testid)).not.toContain(
			'efforts-hr'
		);
		// The same words say it on Heart rate's page.
		expect(closer(runningScreen(withEasy), 'heart-rate').statement).toBe(
			`Your easy runs average 146${N}bpm`
		);
	});

	it('says Heart rate’s sentence from the first run type with an average, and when none is tracked', () => {
		expect(closer(runningScreen(base), 'heart-rate').statement).toBe(
			`Your long runs average 146${N}bpm`
		);
		const untracked = dashboard({
			heartRate: {
				tracked: false,
				text: 'Log a run with its average heart rate and it shows here by run type',
				// The service says tracked when any run type carries a heart rate, so none is no rows.
				byType: []
			}
		});
		const hr = closer(runningScreen(untracked), 'heart-rate');
		expect(hr.statement).toBe('Heart rate isn’t tracked on your runs yet');
		expect(hr.answer).toBe('Not tracked');
		expect(hr.rows).toEqual([]);
		expect(hr.lines.map((l) => l.testid)).toEqual(['hr-hint']);
	});

	it('lists each distance’s best effort first, then each reported race after them', () => {
		const five = { ...shape, distance: '5k' as const, label: '5K', metres: 5_000 };
		const screen = runningScreen(
			withEfforts([
				{ ...five, reported: [race('2026-10-10')] },
				{ ...shape, reported: [] }
			])
		);
		expect(effortRows(screen).map((r) => r.name)).toEqual(['5K', '10K', '5K race']);
	});

	it('reads a race still to come as its date, and not as the newest', () => {
		// Wednesday 4 Nov is today: a race entered for 14 Mar 2027 is neither a weekday nor "this month".
		const screen = runningScreen(withEfforts([{ ...shape, reported: [race('2027-03-14')] }]));
		const rows = effortRows(screen);
		expect(rows.map((r) => [r.name, r.change])).toEqual([
			['10K', '4 Oct'],
			['10K race', '14 Mar']
		]);
		expect(closer(screen, 'efforts').statement).toBe('Your fastest 10K came last month');
		expect(rows.map((r) => r.strong ?? false)).toEqual([true, false]);
		// Later this week is still a day to come, not a weekday.
		const later = runningScreen(withEfforts([{ ...shape, reported: [race('2026-11-06')] }]));
		expect(effortRows(later)[1]!.change).toBe('6 Nov');
	});

	it('says an undated race when it is all there is, not that there is no best effort', () => {
		const screen = runningScreen(
			dashboard({ efforts: [{ ...shape, best: null, efforts: [], reported: [race(null)] }] }, 'all')
		);
		const efforts = closer(screen, 'efforts');
		expect(efforts.statement).toBe('You raced a 10K');
		expect(efforts.answer).toBe('10K in 48:00');
		expect(effortRows(screen).map((r) => r.name)).toEqual(['10K race']);
	});

	it('names the pace the view names, then the first that moved', () => {
		const long = pace('12w', 'long_run', 'pace_long', 330, `5:30${N}/km`);
		const slowLong = { ...long, trend: { ...long.trend!, result: { ...faster, good: false } } };
		// The service lists the long run before the tempo; the view's clause rows the tempo first.
		const board = dashboard({ pace: [slowLong, TEMPO('12w'), RECOVERY('12w')] });
		const screen = runningScreen(board);
		expect(screen.statement).toMatch(/your tempo pace is quicker$/);
		expect(closer(screen, 'paces').statement).toBe('Your tempo pace is quicker');
		// A type the view has no row for (a recovery run) is named when it is the only one that moved.
		const only = dashboard({
			pace: [
				{ ...TEMPO('12w'), trend: { ...TEMPO('12w').trend!, result: steady } },
				{ ...RECOVERY('12w'), trend: { ...TEMPO('12w').trend!, result: faster } }
			]
		});
		expect(closer(runningScreen(only), 'paces').statement).toBe(
			'Your recovery run pace is quicker'
		);
	});

	it('says Pace by run type’s sentence from the first pace that moved, else that the paces hold', () => {
		expect(closer(runningScreen(base), 'paces').statement).toBe('Your tempo pace is quicker');
		const slower = dashboard({
			pace: [
				{ ...TEMPO('12w'), trend: { ...TEMPO('12w').trend!, result: { ...faster, good: false } } },
				RECOVERY('12w')
			]
		});
		expect(closer(runningScreen(slower), 'paces').statement).toBe('Your tempo pace is slower');
		const holding = dashboard({
			pace: [
				{ ...TEMPO('12w'), trend: { ...TEMPO('12w').trend!, result: steady } },
				RECOVERY('12w')
			]
		});
		expect(closer(runningScreen(holding), 'paces').statement).toBe('Your paces are holding');
	});
});
