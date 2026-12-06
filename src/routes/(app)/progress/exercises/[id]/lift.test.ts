/**
 * One lift's screen (lift.ts) on a hand-built analytics result: a case for each row of the spec's
 * state table (v2/15 9.2) and for the rules of its rows (9.1), the best set of each week (10.2),
 * all records (10.3), the recent sessions (10.4) and How (10.1).
 */
import { describe, expect, it } from 'vitest';
import { mondayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { periodWindow, trendWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { TrendResult } from '#lib/domain/analytics/trend.ts';
import type {
	ExerciseAnalytics,
	ExercisePr,
	RepMaxRow,
	ShownTopSet
} from '#lib/server/services/analytics/exercise.ts';
import type { Figure } from '#lib/server/services/analytics/strength.ts';
import {
	brokenRows,
	bestSet,
	estimatesOf,
	liftLeadLine,
	liftScreen,
	liftState,
	liftStatement,
	recordRows,
	weekTopSets
} from './lift.ts';
import type { LiftScreen } from './lift-screen.ts';

const NB = ' ';
const kg = (value: number) => `${value}${NB}kg`;

/** A Wednesday; the 12 complete weeks run Mon 10 Aug to Sun 1 Nov, this week from Mon 2 Nov. */
const TODAY = '2026-11-04';
const FIRST = '2026-01-05';

const BACK_SQUAT = {
	id: 'ex-squat',
	key: 'back_squat',
	name: 'Back squat',
	pattern: 'squat',
	primaryMuscles: ['quads', 'glutes', 'hamstrings'],
	measure: 'reps',
	loadType: 'external',
	custom: false,
	retired: false
};
const PULL_UP = {
	...BACK_SQUAT,
	id: 'ex-pull-up',
	key: 'pull_up',
	name: 'Pull-up',
	pattern: 'vertical_pull',
	primaryMuscles: ['lats'],
	loadType: 'bodyweight'
};

const rising = { verdict: 'real_trend', direction: 'up', good: true, n: 6 } as TrendResult;
const falling = { verdict: 'real_trend', direction: 'down', good: false, n: 6 } as TrendResult;
const level = { verdict: 'normal_variation', n: 6 } as TrendResult;
const waiting = (points: number) =>
	({
		verdict: 'insufficient_data',
		n: 6 - points,
		required: { points: 6, days: 21 },
		needs: { points, days: 0 }
	}) as TrendResult;

/** The 12 complete weeks of a 12-week period (Monday of each), then the week in progress. */
const MONDAYS = Array.from({ length: 12 }, (_, i) => {
	const day = new Date(Date.UTC(2026, 7, 10 + 7 * i));
	return day.toISOString().slice(0, 10) as IsoDate;
});

/** A weekly series: `done` fills the last weeks (null a gap), `now` is the week in progress. */
function weekly(done: (number | null)[], now: number | null = null, unit = 'kg') {
	const start = MONDAYS.length - done.length;
	return [
		...MONDAYS.map((at, i) => {
			const value = done[i - start] ?? null;
			return {
				at,
				value,
				inProgress: false,
				text: value === null ? null : `${value}${NB}${unit}`
			};
		}),
		{
			at: '2026-11-02' as IsoDate,
			value: now,
			inProgress: true,
			text: now === null ? null : `${now}${NB}${unit}`
		}
	];
}

function figure(
	period: Period,
	series: ReturnType<typeof weekly>,
	result: TrendResult,
	metric: 'e1rm' | 'rpe_deviation' = 'e1rm',
	delta: number | null = null
): Figure {
	const window = periodWindow(TODAY, period, FIRST);
	const best = series.reduce<number | null>(
		(top, p) => (p.inProgress || p.value === null ? top : Math.max(top ?? p.value, p.value)),
		null
	);
	return {
		metric,
		label: metric === 'e1rm' ? 'Estimated 1RM' : 'RPE against target',
		kind: metric === 'e1rm' ? 'estimated' : 'calculated',
		method: 'How it is worked out.',
		caveat: null,
		availability: { ready: true },
		value: best === null ? null : { text: kg(best), value: best },
		comparison: {
			metric,
			value: best,
			previous: delta === null || best === null ? null : best - delta,
			delta,
			pct: null,
			change: delta === null ? null : delta > 0 ? 'better' : 'worse',
			words: ''
		},
		trend: { metric, window: trendWindow(window), result },
		goodness: null,
		series
	} as unknown as Figure;
}

interface Parts {
	period?: Period;
	exercise?: Record<string, unknown>;
	series?: ReturnType<typeof weekly>;
	trend?: TrendResult;
	delta?: number | null;
	markers?: unknown[];
	tops?: Partial<ShownTopSet>[];
	repMaxes?: RepMaxRow[];
	prs?: Partial<ExerciseAnalytics['prs']>;
	recent?: unknown[];
	units?: ExerciseAnalytics['units'];
}

/** A lift's analytics: a rising squat over the 12 weeks unless said otherwise. */
function analytics(parts: Parts = {}): ExerciseAnalytics {
	const period = parts.period ?? '12w';
	const window = periodWindow(TODAY, period, FIRST);
	const series = parts.series ?? weekly([95, 97.5, 100, 102.5], 105);
	const e1rm = figure(period, series, parts.trend ?? rising, 'e1rm', parts.delta ?? 2.5);
	return {
		window,
		trendWindow: trendWindow(window),
		units: parts.units ?? { weight: 'kg', distance: 'km' },
		exercise: { ...BACK_SQUAT, ...parts.exercise },
		availability: { ready: true },
		e1rm: { ...e1rm, markers: parts.markers ?? [] },
		topSets: {
			...e1rm,
			sessions: (parts.tops ?? []).map((top, i) => ({
				workoutId: `w${i}`,
				on: '2026-10-26',
				inProgress: false,
				kg: 100,
				reps: 5,
				text: `${top.kg ?? 100}${NB}kg × ${top.reps ?? 5}`,
				...top
			}))
		},
		repMaxes: parts.repMaxes ?? [],
		prs: { e1rm: [], volume: [], repMax: [], mostReps: [], ...parts.prs },
		rpeDeviation: figure(period, weekly([]), level, 'rpe_deviation'),
		recent: parts.recent ?? []
	} as unknown as ExerciseAnalytics;
}

const set = (weightKg: number | null, reps: number | null, rest: object = {}) => ({
	isWarmup: false,
	isSkipped: false,
	weightKg,
	reps,
	...rest
});
const session = (on: IsoDate, sets: object[], id = `s-${on}`) => ({
	workoutId: `row-${id}`,
	clientId: id,
	title: 'Strength A',
	status: 'completed',
	startedAt: new Date(`${on}T15:00:00Z`),
	on,
	sets
});

const pr = (kind: ExercisePr['kind'], on: IsoDate, value: number, previous: number, more = {}) =>
	({
		kind,
		label: kind,
		workoutId: `w-${kind}-${on}`,
		on,
		setId: null,
		reps: null,
		value,
		previous: { value: previous, on: '2026-09-01', workoutId: 'w0' },
		estimated: kind === 'e1rm',
		text: kind === 'most_reps' ? `${value} reps` : kg(value),
		previousText: kind === 'most_reps' ? `${previous} reps` : kg(previous),
		...more
	}) as ExercisePr;

/** The main screen of a ready/new/empty state, narrowed. */
const screenOf = (parts: Parts = {}, today: IsoDate = TODAY): LiftScreen =>
	liftScreen(analytics(parts), today);

describe('the state (9.2)', () => {
	it('is ready from two complete estimates, with the chart and no lead', () => {
		const screen = screenOf();
		expect(screen.state).toBe('ready');
		expect(screen.lead).toBeNull();
		expect(screen.longer).toBeNull();
		expect(screen.chart).toMatchObject({
			body: 'line',
			title: 'Back squat, estimated max',
			from: `95${NB}kg in October`,
			to: `102.5${NB}kg now`
		});
	});

	it('is new with fewer than two, with a lead and no chart', () => {
		const screen = screenOf({ series: weekly([100]), trend: waiting(5) });
		expect(screen.state).toBe('new');
		expect(screen.chart).toBeNull();
		expect(screen.longer).toBeNull();
		expect(screen.lead).not.toBeNull();
	});

	it('is empty when the period holds none of the lift’s sessions though earlier ones exist', () => {
		const earlier = [session('2026-03-02', [set(100, 5)])];
		const screen = screenOf({ series: weekly([]), trend: waiting(6), recent: earlier });
		expect(screen.state).toBe('empty');
		expect(screen.chart).toBeNull();
		expect(screen.longer).toEqual({ label: `Look back over 6 months`, period: '26w' });
	});

	it('is never empty over everything, nor when the period has a session of its own', () => {
		const earlier = [session('2026-03-02', [set(100, 5)])];
		const bare = { series: weekly([]), trend: waiting(6), recent: earlier };
		expect(liftState(analytics({ ...bare, period: 'all' }))).toBe('new');
		// One estimate in the period and sessions before it: "No back squat in the last 12 weeks" would be false.
		const one = { series: weekly([100]), trend: waiting(5), recent: earlier, tops: [{}] };
		expect(liftState(analytics(one))).toBe('new');
	});

	it('is no_estimate for a lift done without a load, whatever its sessions say', () => {
		const screen = screenOf({
			exercise: PULL_UP,
			series: weekly([]),
			trend: waiting(6),
			tops: [{ kg: null, reps: 12, text: '12 reps' }],
			recent: [session('2026-11-02', [set(null, 12)])]
		});
		expect(screen.state).toBe('no_estimate');
		expect(screen.statement).toBe('No estimate for the pull-up: it’s done without a load');
		expect(screen.chart).toBeNull();
		expect(screen.lead).toBeNull();
		expect(screen.longer).toBeNull();
	});

	it('reads the complete estimates in the owner’s unit, a gap and the week in progress left out', () => {
		const a = analytics({ series: weekly([100, null, 110], 112) });
		expect(estimatesOf(a)).toEqual([
			{ at: '2026-10-12', value: 100, text: kg(100) },
			{ at: '2026-10-26', value: 110, text: kg(110) }
		]);
		const lb = analytics({
			units: { weight: 'lb', distance: 'mi' },
			series: weekly([100], null, 'lb')
		});
		// An estimate to the pound: 100 kg is 220.46 lb.
		expect(estimatesOf(lb)).toEqual([{ at: '2026-10-26', value: 220, text: `100${NB}lb` }]);
	});
});

describe('a lift whose trend reads more weeks than the period (4 weeks reads 12)', () => {
	const earlier = [session('2026-09-01', [set(100, 5)]), session('2026-08-25', [set(100, 5)])];
	/** One complete estimate in the 4 weeks, sessions in the weeks before, the top set in the period. */
	const oneInFour = { period: '4w' as Period, series: weekly([100]), recent: earlier, tops: [{}] };

	it('is thin, not new, when the trend already has a verdict: its sentence and nothing to wait for', () => {
		for (const [trend, statement] of [
			[rising, 'Your back squat is up over the last 12 weeks'],
			[level, `Your back squat is holding at 100${NB}kg over the last 12 weeks`]
		] as const) {
			const screen = screenOf({ ...oneInFour, trend });
			expect(screen.state).toBe('thin');
			expect(screen.statement).toBe(statement);
			expect(screen.lead).toBeNull();
			expect(screen.longer).toBeNull();
			expect(screen.chart).toBeNull();
			// The period's estimate and best set are still the page's rows.
			expect(screen.rows.map((r) => [r.name, r.value])).toEqual([
				['Best set', `100${NB}kg × 5`],
				['Estimated max', kg(100)],
				['Last lifted', 'Tue 1 Sep']
			]);
		}
	});

	it('is new, with the trend’s counts, when the trend has too little: they add up to what it needs', () => {
		const screen = screenOf({ ...oneInFour, trend: waiting(2) });
		expect(screen.state).toBe('new');
		expect(screen.statement).toBe('Two more weeks and your back squat has a trend');
		// Four weeks it has, two more it needs: six. Not the one estimate of the period.
		expect(screen.lead).toBe(
			'I wait for six weeks of a lift before I say which way it is going. So far you have four.'
		);
		// It has earlier sessions, so its best set is the period's, not 'so far'.
		expect(screen.rows[0]).toMatchObject({ name: 'Best set', value: `100${NB}kg × 5` });
	});

	it('counts the trend’s weeks over everything by month, where the period counts months', () => {
		const a = analytics({ period: 'all', trend: waiting(3), tops: [{}] });
		a.window = periodWindow(TODAY, 'all', '2023-01-02');
		expect(a.window.bucket).toBe('month');
		// A lift begun three weeks ago: one month with an estimate, the trend's three weeks.
		a.e1rm.series = [
			{ at: '2026-10-01', value: 100, inProgress: false, text: kg(100) },
			{ at: '2026-11-02', value: null, inProgress: true, text: null }
		] as ExerciseAnalytics['e1rm']['series'];
		const screen = liftScreen(a, TODAY);
		expect(screen.state).toBe('new');
		expect(screen.statement).toBe('Three more weeks and your back squat has a trend');
		expect(screen.lead).toBe(
			'I wait for six weeks of a lift before I say which way it is going. So far you have three.'
		);
	});

	it('is empty when the period holds none of its sessions, whatever the trend says', () => {
		const screen = screenOf({
			period: '4w',
			series: weekly([]),
			trend: rising,
			recent: earlier
		});
		expect(screen.state).toBe('empty');
		expect(screen.statement).toBe('No back squat in the last 4 weeks');
	});

	it('keeps what a thin lift says to it: no wait, no chart, no way back', () => {
		const { state, lead, longer, chart } = screenOf({ ...oneInFour, trend: rising });
		expect([state, lead, longer, chart]).toEqual(['thin', null, null, null]);
	});
});

describe('a lift with no estimated max says why (D12)', () => {
	const CARRY = {
		...BACK_SQUAT,
		id: 'ex-carry',
		name: 'Farmer’s carry',
		measure: 'distance',
		loadType: 'external'
	};
	const PLANK = {
		...BACK_SQUAT,
		id: 'ex-plank',
		name: 'Plank',
		measure: 'time',
		loadType: 'none'
	};
	const carry = {
		exercise: CARRY,
		series: weekly([]),
		trend: waiting(6),
		tops: [{ kg: 40, reps: null, text: `40${NB}kg` }],
		recent: [session('2026-11-02', [set(40, null)])]
	};

	it('says a loaded lift measured in distance is measured so, not that it has no load', () => {
		const screen = screenOf(carry);
		expect(screen.state).toBe('no_estimate');
		expect(screen.statement).toBe(
			'No estimate for the farmer’s carry: it’s measured in distance, not reps'
		);
	});

	it('says a timed lift is measured in time', () => {
		const screen = screenOf({ ...carry, exercise: PLANK });
		expect(screen.state).toBe('no_estimate');
		expect(screen.statement).toBe('No estimate for the plank: it’s measured in time, not reps');
	});

	it('has no Best set row, since its sets have no reps to say ("0 reps")', () => {
		const plank = screenOf({
			...carry,
			exercise: PLANK,
			tops: [{ kg: null, reps: null, text: '0 reps' }],
			recent: [session('2026-11-02', [set(null, null)])]
		});
		expect(plank.rows.map((r) => r.name)).toEqual(['Last lifted']);
		expect(screenOf(carry).rows.map((r) => r.name)).toEqual(['Last lifted']);
	});

	it('explains no best set, words its numbers by the lift, and promises no record it cannot hold', () => {
		const plank = screenOf({ ...carry, exercise: PLANK });
		expect(plank.how.method.map((m) => m.term)).not.toContain('Best set');
		expect(plank.numbers.lead).toBe('Your plank each week');
		expect(plank.records).toEqual({
			kind: 'none',
			lead: 'Your plank records',
			line: 'The plank keeps no records.'
		});
	});

	it('says a week’s load, or only that it was done, and a session’s sets without a best of none', () => {
		const week = (exercise: Record<string, unknown>, tops: Partial<ShownTopSet>[]) =>
			weekTopSets(analytics({ exercise, tops })).find((r) => r.data?.week === '2026-10-26')!.value;
		expect(week(CARRY, [{ on: '2026-10-27', kg: 40, reps: null, text: `40${NB}kg` }])).toBe(
			`40${NB}kg`
		);
		expect(week(PLANK, [{ on: '2026-10-27', kg: null, reps: null, text: '0 reps' }])).toBe('Done');
		// A reps lift without a load still says its reps.
		expect(week(PULL_UP, [{ on: '2026-10-27', kg: null, reps: 12, text: '12 reps' }])).toBe(
			'12 reps'
		);
		const sessions = screenOf({
			exercise: PLANK,
			recent: [session('2026-11-02', [set(null, null), set(null, null)])]
		}).sessions;
		expect(sessions.kind === 'some' && sessions.rows[0]!.summary).toBe('2 sets');
		const loaded = screenOf({
			exercise: CARRY,
			recent: [session('2026-11-02', [set(40, null)])]
		}).sessions;
		expect(loaded.kind === 'some' && loaded.rows[0]!.summary).toBe(`1 set · best 40${NB}kg`);
	});
});

describe('the sentence (9.2, a case for each row of its table)', () => {
	const say = (parts: Parts) => screenOf(parts).statement;

	it('is up, with the chart’s change, and still climbing when the last estimate is the highest', () => {
		expect(say({})).toBe(`Your back squat is up 7.5${NB}kg and still climbing`);
	});

	it('does not say still climbing when an earlier estimate was higher', () => {
		expect(say({ series: weekly([95, 105, 100]) })).toBe(`Your back squat is up 5${NB}kg`);
	});

	it('is holding at the last estimate', () => {
		expect(say({ trend: level })).toBe(`Your back squat is holding at 102.5${NB}kg`);
	});

	it('is down, with the change', () => {
		expect(say({ series: weekly([105, 102.5, 100]), trend: falling })).toBe(
			`Your back squat is down 5${NB}kg`
		);
	});

	it('says how many weeks more it needs when the trend has too little, beside its chart', () => {
		const screen = screenOf({ series: weekly([100, 102.5]), trend: waiting(2) });
		expect(screen.state).toBe('ready');
		expect(screen.statement).toBe('Two more weeks and your back squat has a trend');
	});

	it('names the weeks the verdict reads, and no number, when they are not the period’s', () => {
		expect(say({ period: '4w' })).toBe(
			'Your back squat is up over the last 12 weeks and still climbing'
		);
		expect(say({ period: '4w', trend: level })).toBe(
			`Your back squat is holding at 102.5${NB}kg over the last 12 weeks`
		);
	});

	it('does not say the change when the chart goes the other way', () => {
		expect(say({ series: weekly([105, 100]), trend: rising })).toBe('Your back squat is up');
	});

	it('is the not-enough-data form for a new lift, in weeks', () => {
		expect(
			say({ exercise: { name: 'Split squat' }, series: weekly([100]), trend: waiting(5) })
		).toBe('Five more weeks and your split squat has a trend');
	});

	it('is "No back squat in the last 12 weeks" for an empty period', () => {
		const earlier = [session('2026-03-02', [set(100, 5)])];
		expect(say({ series: weekly([]), trend: waiting(6), recent: earlier })).toBe(
			'No back squat in the last 12 weeks'
		);
		expect(say({ series: weekly([]), trend: waiting(6), recent: earlier, period: '4w' })).toBe(
			'No back squat in the last 4 weeks'
		);
	});

	it('keeps a name with a second capital as it is, and lowers the rest', () => {
		expect(say({ exercise: { name: 'RDL' }, trend: level })).toContain('Your RDL is holding');
	});

	it('says what is missing when a judged trend has no estimate to name', () => {
		expect(
			liftStatement({
				name: 'Back squat',
				trend: level,
				window: { sameAsPeriod: true, weeks: 12 },
				done: [],
				latest: null,
				unit: 'kg',
				chart: false
			})
		).toBe('Not enough data yet for your back squat');
	});
});

describe('the line under the sentence (9.2)', () => {
	it('is a new lift’s wait, with the weeks it has so far', () => {
		const line = (weeks: number, started = true) =>
			liftLeadLine({ state: 'new', weeks, started, required: 6 });
		expect(line(2)).toBe(
			'I wait for six weeks of a lift before I say which way it is going. So far you have two.'
		);
		expect(line(1)).toContain('So far you have one.');
		expect(line(0)).toContain('So far you have none.');
		expect(line(0, false)).toBe('You haven’t done it yet.');
	});

	it('is an empty period’s reassurance, and nothing for a ready or no-estimate lift', () => {
		const rest = { weeks: 0, started: true, required: 6 };
		expect(liftLeadLine({ ...rest, state: 'empty' })).toBe('Your earlier sessions are still here.');
		expect(liftLeadLine({ ...rest, state: 'ready' })).toBeNull();
		expect(liftLeadLine({ ...rest, state: 'no_estimate' })).toBeNull();
	});

	it('counts the wait from the trend’s points, so the two lines add up', () => {
		const screen = screenOf({ series: weekly([100]), trend: waiting(5) });
		expect(screen.lead).toBe(
			'I wait for six weeks of a lift before I say which way it is going. So far you have one.'
		);
		const none = screenOf({ series: weekly([], 100), trend: waiting(6) });
		expect(none.lead).toBe('You haven’t done it yet.');
		const started = screenOf({
			series: weekly([], 100),
			trend: waiting(6),
			recent: [session('2026-11-02', [set(100, 5)])]
		});
		expect(started.lead).toContain('So far you have none.');
	});

	it('counts a lift’s first week, which the service gives the trend no points for, from its estimate', () => {
		// One session in the trend's weeks is under e1RM's two-session minimum, so the service feeds
		// the trend nothing (n 0, six more needed); the lift still has that week's estimate.
		const screen = screenOf({ series: weekly([100]), trend: waiting(6) });
		expect(screen.state).toBe('new');
		expect(screen.statement).toBe('Five more weeks and your back squat has a trend');
		expect(screen.lead).toBe(
			'I wait for six weeks of a lift before I say which way it is going. So far you have one.'
		);
	});
});

describe('the main screen’s rows (9.1)', () => {
	const tops = [
		{ kg: 100, reps: 5, text: `100${NB}kg × 5`, on: '2026-10-12' as IsoDate },
		{ kg: 102.5, reps: 3, text: `102.5${NB}kg × 3`, on: '2026-10-19' as IsoDate },
		{ kg: 102.5, reps: 5, text: `102.5${NB}kg × 5`, on: '2026-10-26' as IsoDate }
	];
	const recent = [session('2026-11-02', [set(100, 5)]), session('2026-10-26', [set(102.5, 5)])];

	it('gives Best set (heaviest, then most reps), Estimated max and Last lifted', () => {
		const { rows } = screenOf({ tops, recent });
		expect(rows.map((r) => [r.testid, r.name, r.value])).toEqual([
			['best-set', 'Best set', `102.5${NB}kg × 5`],
			['exercise-e1rm', 'Estimated max', kg(102.5)],
			['last-lifted', 'Last lifted', 'Mon 2 Nov']
		]);
		expect(rows[0]).toMatchObject({ dataValue: 102.5, data: { reps: '5' } });
		expect(rows[1]).toMatchObject({ dataValue: 102.5, change: null, href: null });
		expect(rows.every((r) => r.label.startsWith(r.name))).toBe(true);
	});

	it('counts the week in progress, and says reps alone without a load', () => {
		const reps = screenOf({
			exercise: PULL_UP,
			series: weekly([]),
			trend: waiting(6),
			tops: [
				{ kg: null, reps: 10, text: '10 reps' },
				{ kg: null, reps: 12, text: '12 reps', inProgress: true }
			]
		});
		expect(reps.rows).toEqual([
			expect.objectContaining({
				name: 'Best set',
				value: '12 reps',
				dataValue: null,
				data: { reps: '12' }
			})
		]);
	});

	it('leaves out a row with no value', () => {
		expect(screenOf({ series: weekly([]), trend: waiting(6) }).rows).toEqual([]);
		const bare = screenOf({ tops, series: weekly([100, 102.5]), trend: waiting(2) });
		expect(bare.rows.map((r) => r.name)).toEqual(['Best set', 'Estimated max']);
		// No estimate: no Estimated max, and a lift whose weeks hold none.
		const none = analytics({ tops });
		none.e1rm.value = null;
		expect(liftScreen(none, TODAY).rows.map((r) => r.name)).toEqual(['Best set']);
	});

	it('says "so far" for a new lift: its heaviest working set across the recent sessions', () => {
		const sets = [
			set(60, 5, { isWarmup: true }),
			set(140, 5, { isSkipped: true }),
			set(24, 8),
			set(24, 6)
		];
		const screen = screenOf({
			series: weekly([100]),
			trend: waiting(5),
			recent: [session('2026-11-02', sets)]
		});
		expect(screen.state).toBe('new');
		expect(screen.rows.map((r) => [r.name, r.value])).toEqual([
			['Best set so far', `24${NB}kg × 8`],
			['Last lifted', 'Mon 2 Nov']
		]);
		expect(bestSet(analytics({ recent: [session('2026-11-02', sets)] }), 'empty')?.name).toBe(
			'Best set so far'
		);
	});

	it('says the load in the owner’s unit', () => {
		const lb = screenOf({
			units: { weight: 'lb', distance: 'mi' },
			series: weekly([100]),
			trend: waiting(5),
			recent: [session('2026-11-02', [set(100, 5)])]
		});
		expect(lb.rows[0]!.value).toBe(`220.5${NB}lb × 5`);
	});
});

describe('week by week (10.2)', () => {
	const tops = [
		// Week of 12 Oct: two sessions, the heavier wins.
		{ on: '2026-10-12' as IsoDate, kg: 100, reps: 5, text: `100${NB}kg × 5` },
		{ on: '2026-10-15' as IsoDate, kg: 102.5, reps: 5, text: `102.5${NB}kg × 5` },
		{ on: '2026-10-16' as IsoDate, kg: 102.5, reps: 3, text: `102.5${NB}kg × 3` },
		// Week of 26 Oct, then this week's.
		{ on: '2026-10-27' as IsoDate, kg: 105, reps: 3, text: `105${NB}kg × 3` },
		{ on: '2026-11-02' as IsoDate, kg: 107.5, reps: 2, text: `107.5${NB}kg × 2`, inProgress: true }
	];

	it('lists the period’s weeks newest first, a week with no set quiet, this week strong', () => {
		const rows = weekTopSets(analytics({ tops, series: weekly([95, 97.5, 100, 102.5]) }));
		expect(rows).toHaveLength(13);
		expect(rows.map((r) => r.name).slice(0, 5)).toEqual([
			'This week',
			'26 October',
			'19 October',
			'12 October',
			'5 October'
		]);
		const [now, lastWeek, gap, heavy] = rows;
		expect(now).toMatchObject({
			testid: 'top-set',
			value: `107.5${NB}kg × 2`,
			strong: true,
			dataValue: 107.5,
			data: { week: '2026-11-02', reps: '2' }
		});
		expect(lastWeek).toMatchObject({ value: `105${NB}kg × 3`, dataValue: 105 });
		expect(lastWeek!.strong).toBeUndefined();
		expect(gap).toMatchObject({
			value: 'No back squat this week',
			valueTone: 'quiet',
			dataValue: null,
			testid: 'top-set',
			data: { week: '2026-10-19' }
		});
		expect(gap!.data).not.toHaveProperty('reps');
		// The heavier set of the week, then the one with more reps.
		expect(heavy).toMatchObject({
			value: `102.5${NB}kg × 5`,
			label: `12 October, 102.5${NB}kg × 5`
		});
		expect(rows.every((r) => r.label.startsWith(r.name))).toBe(true);
	});

	it('says "No back squat this week" for this week with no set', () => {
		const rows = weekTopSets(analytics({ tops: [] }));
		expect(rows[0]).toMatchObject({
			name: 'This week',
			value: 'No back squat this week',
			valueTone: 'quiet',
			strong: true
		});
	});

	it('names the year when the period spans two', () => {
		const a = analytics({ tops: [] });
		a.window = periodWindow('2026-01-14', '12w', FIRST);
		a.e1rm.series = [
			{ at: '2025-12-29', value: null, inProgress: false, text: null },
			{ at: '2026-01-12', value: null, inProgress: true, text: null }
		];
		expect(weekTopSets(a).map((r) => r.name)).toEqual(['This week', '29 December 2025']);
	});

	it('is by month for a long period, a week counted in the month of its Thursday', () => {
		const a = analytics({
			tops: [
				{ on: '2026-08-05' as IsoDate, kg: 100, reps: 5, text: `100${NB}kg × 5` },
				// Monday 31 Aug: its week's Thursday is 3 Sep, so September's.
				{ on: '2026-08-31' as IsoDate, kg: 105, reps: 5, text: `105${NB}kg × 5` },
				{ on: '2026-11-03' as IsoDate, kg: 110, reps: 1, text: `110${NB}kg × 1`, inProgress: true }
			]
		});
		a.window = periodWindow(TODAY, 'all', '2023-01-02');
		expect(a.window.bucket).toBe('month');
		a.e1rm.series = [
			{ at: '2026-08-01', value: 100, inProgress: false, text: kg(100) },
			{ at: '2026-09-01', value: 105, inProgress: false, text: kg(105) },
			{ at: '2026-10-01', value: null, inProgress: false, text: null },
			{ at: '2026-11-02', value: null, inProgress: true, text: null }
		] as ExerciseAnalytics['e1rm']['series'];
		const rows = weekTopSets(a);
		expect(rows.map((r) => [r.name, r.value])).toEqual([
			['This week', `110${NB}kg × 1`],
			['October 2026', 'No back squat this month'],
			['September 2026', `105${NB}kg × 5`],
			['August 2026', `100${NB}kg × 5`]
		]);
		expect(rows[2]!.data).toEqual({ week: '2026-09-01', reps: '5' });
		const screen = liftScreen(a, TODAY);
		expect(screen.numbers).toMatchObject({
			title: 'Month by month',
			lead: 'Your best back squat set each month'
		});
	});

	it('dates a profile max in the month of its week’s Thursday, and this week’s in this week', () => {
		const a = analytics({
			markers: [
				// Mon 31 Aug: its week’s Thursday is 3 Sep, so September’s slot, not August’s.
				{ kind: 'measured', label: 'Measured', on: '2026-08-31', kg: 120, text: kg(120) },
				// Thu 5 Nov, with this week from Mon 16 Nov: November’s complete slot, not this week’s.
				{ kind: 'measured', label: 'Measured', on: '2026-11-05', kg: 125, text: kg(125) },
				{ kind: 'measured', label: 'Measured', on: '2026-11-17', kg: 130, text: kg(130) }
			]
		});
		a.window = periodWindow('2026-11-18', 'all', '2023-01-02');
		a.e1rm.series = [
			{ at: '2026-08-01', value: 100, inProgress: false, text: kg(100) },
			{ at: '2026-09-01', value: 105, inProgress: false, text: kg(105) },
			{ at: '2026-11-01', value: 110, inProgress: false, text: kg(110) },
			{ at: '2026-11-16', value: null, inProgress: true, text: null }
		] as ExerciseAnalytics['e1rm']['series'];
		const { rows } = liftScreen(a, '2026-11-18').numbers.twin!.table;
		expect(rows.map((r) => r.values[1])).toEqual([
			null,
			'120, measured',
			'125, measured',
			'130, measured'
		]);
	});

	it('is titled and led as Paper has it, with its estimated-max twin under it', () => {
		const screen = screenOf({
			tops,
			markers: [
				{ kind: 'measured', label: 'Measured', on: '2026-10-29', kg: 120, text: kg(120) },
				{
					kind: 'estimated',
					label: 'Estimated · from your profile',
					on: null,
					kg: 125,
					text: kg(125)
				}
			]
		});
		expect(screen.numbers).toMatchObject({
			title: 'Week by week',
			lead: 'Your best back squat set each week'
		});
		const twin = screen.numbers.twin!;
		expect(twin).toMatchObject({
			testid: 'chart-e1rm',
			title: 'Back squat · estimated 1RM',
			label: 'Back squat · estimated 1RM, as numbers'
		});
		expect(twin.table.rowHeader).toBe('Week');
		expect(twin.table.columns.map((c) => c.label)).toEqual(['Estimated 1RM', 'Profile 1RM']);
		expect(twin.table.rows).toHaveLength(13);
	});

	it('has no twin without an estimate in these weeks', () => {
		expect(screenOf({ series: weekly([]), trend: waiting(6) }).numbers.twin).toBeNull();
	});
});

describe('all records (10.3)', () => {
	const record = (reps: number, value: number, on: IsoDate): RepMaxRow => ({
		reps,
		record: { value, on, text: kg(value), workoutId: `w${reps}`, setId: `s${reps}` },
		previous: null
	});
	const none = (reps: number): RepMaxRow => ({ reps, record: null, previous: null });
	const repMaxes = [
		record(1, 112.5, '2026-11-02'),
		none(2),
		record(3, 107.5, '2026-10-19'),
		none(4),
		record(5, 102.5, '2026-10-14')
	];

	it('lists only the rep counts with a record, the newest strong, a day this week by its weekday', () => {
		const rows = recordRows(analytics({ repMaxes }), TODAY);
		expect(rows.map((r) => [r.name, r.value, r.change, r.strong ?? false])).toEqual([
			['1 rep', kg(112.5), 'Monday', true],
			['3 reps', kg(107.5), '19 Oct', false],
			['5 reps', kg(102.5), '14 Oct', false]
		]);
		expect(rows[0]).toMatchObject({
			testid: 'rep-max',
			dataValue: 112.5,
			data: { reps: '1' },
			label: `1 rep, ${kg(112.5)}, Monday`
		});
		expect(mondayOf(TODAY)).toBe('2026-11-02');
	});

	it('sets the lowest rep count apart when several records are as new', () => {
		const same = [record(3, 107.5, '2026-10-19'), record(5, 102.5, '2026-10-19')];
		const rows = recordRows(analytics({ repMaxes: same }), TODAY);
		expect(rows.map((r) => r.strong ?? false)).toEqual([true, false]);
	});

	it('lists every record broken, newest first, with each kind’s words and test id', () => {
		const rows = brokenRows(
			analytics({
				prs: {
					e1rm: [pr('e1rm', '2026-10-26', 110, 107.5)],
					repMax: [pr('rep_max', '2026-10-26', 102.5, 100, { reps: 5 })],
					volume: [
						pr('volume', '2026-10-19', 2450, 2300, {
							text: `2,450${NB}kg`,
							previousText: `2,300${NB}kg`
						})
					],
					mostReps: [pr('most_reps', '2026-10-12', 12, 10)]
				}
			})
		);
		expect(rows.map((r) => [r.testid, r.name, r.value])).toEqual([
			['pr-rep-max', 'Mon 26 Oct', `102.5${NB}kg × 5, was 100`],
			['pr-e1rm', 'Mon 26 Oct', `Estimated max 110${NB}kg, was 107.5`],
			['pr-volume', 'Mon 19 Oct', `Session volume 2,450${NB}kg, was 2,300`],
			['pr-most-reps', 'Mon 12 Oct', '12 reps, was 10']
		]);
		expect(rows.map((r) => r.dataValue)).toEqual([102.5, 110, 2450, 12]);
		expect(rows.every((r) => r.valueTone === 'note')).toBe(true);
		// An estimate says so in its accessible name, and the others do not.
		expect(rows[1]!.label).toBe(`Mon 26 Oct, Estimated max 110${NB}kg, was 107.5, estimated`);
		expect(rows[0]!.label).toBe(`Mon 26 Oct, 102.5${NB}kg × 5, was 100`);
	});

	it('says "was" bare of its unit in pounds too', () => {
		const rows = brokenRows(
			analytics({
				prs: {
					repMax: [
						pr('rep_max', '2026-10-26', 100, 90, {
							reps: 5,
							text: `225${NB}lb`,
							previousText: `200${NB}lb`
						})
					]
				}
			})
		);
		expect(rows[0]!.value).toBe(`225${NB}lb × 5, was 200`);
	});

	it('is none, with its line, when no record has been set, and some with only PRs or only rep maxes', () => {
		expect(screenOf({}).records).toEqual({
			kind: 'none',
			lead: 'Your heaviest back squat by reps',
			line: 'No record set yet. Each one shows here with its date.'
		});
		const lifted = screenOf({ repMaxes }).records;
		expect(lifted).toMatchObject({ kind: 'some', lead: 'Your heaviest back squat by reps' });
		if (lifted.kind === 'some') {
			expect(lifted.repMaxes).toHaveLength(3);
			expect(lifted.broken).toEqual([]);
		}
		const broken = screenOf({ prs: { mostReps: [pr('most_reps', '2026-10-12', 12, 10)] } }).records;
		expect(broken.kind).toBe('some');
		if (broken.kind === 'some') expect(broken.repMaxes).toEqual([]);
	});
});

describe('what the records page says it lists, and when', () => {
	it('leads a bodyweight lift by its most reps, over no rep-max list', () => {
		const { records } = screenOf({
			exercise: PULL_UP,
			series: weekly([]),
			trend: waiting(6),
			prs: { mostReps: [pr('most_reps', '2026-10-12', 12, 10)] }
		});
		expect(records).toMatchObject({
			kind: 'some',
			lead: 'Your most pull-up reps in a set',
			repMaxes: []
		});
		if (records.kind === 'some')
			expect(records.broken.map((r) => r.testid)).toEqual(['pr-most-reps']);
	});

	it('leads a lift with no records to hold by what it lists', () => {
		const assisted = screenOf({
			exercise: { ...PULL_UP, name: 'Assisted pull-up', loadType: 'assisted' },
			series: weekly([]),
			trend: waiting(6)
		});
		expect(assisted.records).toMatchObject({ kind: 'none', lead: 'Your assisted pull-up records' });
	});

	it('names the year of a record or a record broken that is not this year’s', () => {
		const old = { reps: 5, record: { value: 112.5, on: '2025-11-02', text: kg(112.5) } };
		const rows = recordRows(
			analytics({
				repMaxes: [
					{ ...old, previous: null, record: { ...old.record, workoutId: 'w', setId: 's' } },
					{
						reps: 3,
						record: { value: 107.5, on: '2026-10-19', text: kg(107.5), workoutId: 'v', setId: 't' },
						previous: null
					}
				]
			}),
			TODAY
		);
		expect(rows.map((r) => r.change)).toEqual(['2 Nov 2025', '19 Oct']);
		expect(rows[0]!.label).toBe(`5 reps, ${kg(112.5)}, 2 Nov 2025`);
		const broken = brokenRows(
			analytics({
				prs: {
					repMax: [
						pr('rep_max', '2025-11-03', 100, 95, { reps: 5 }),
						pr('rep_max', '2026-10-26', 102.5, 100, { reps: 5 })
					]
				}
			})
		);
		expect(broken.map((r) => r.name)).toEqual(['Mon 26 Oct', 'Mon 3 Nov 2025']);
		expect(broken[1]!.label).toBe(`Mon 3 Nov 2025, 100${NB}kg × 5, was 95`);
	});
});

describe('sessions with this lift (10.4)', () => {
	const recent = [
		session(
			'2026-11-02',
			[set(60, 5, { isWarmup: true }), set(100, 5), set(100, 3), set(95, 8)],
			'a'
		),
		session('2026-10-26', [set(102.5, 5)], 'b')
	];

	it('gives each session’s day, its working sets and the best of them', () => {
		const { sessions } = screenOf({ recent });
		expect(sessions).toEqual({
			kind: 'some',
			lead: 'Your last two back squat sessions',
			rows: [
				{ id: 'a', title: 'Mon 2 Nov', on: '2026-11-02', summary: `3 sets · best 100${NB}kg × 5` },
				{ id: 'b', title: 'Mon 26 Oct', on: '2026-10-26', summary: `1 set · best 102.5${NB}kg × 5` }
			]
		});
	});

	it('says one session in the singular, five in words, and none with its line', () => {
		const lead = (n: number) => {
			const s = screenOf({
				recent: Array.from({ length: n }, (_, i) =>
					session(`2026-10-0${i + 1}` as IsoDate, [set(100, 5)])
				)
			}).sessions;
			return s.kind === 'some' ? s.lead : s.line;
		};
		expect(lead(1)).toBe('Your last back squat session');
		expect(lead(5)).toBe('Your last five back squat sessions');
		expect(lead(0)).toBe('No session with this lift yet.');
	});

	it('says a session of reps alone, and of no working set, without a best', () => {
		const { sessions } = screenOf({
			recent: [
				session('2026-11-02', [set(null, 12)], 'a'),
				session('2026-10-26', [set(60, 5, { isWarmup: true })], 'b')
			]
		});
		expect(sessions.kind === 'some' && sessions.rows.map((r) => r.summary)).toEqual([
			'1 set · best 12 reps',
			'0 sets'
		]);
	});
});

describe('how it is worked out (10.1)', () => {
	const markers = [
		{ kind: 'measured', label: 'Measured', on: '2026-10-29', kg: 100, text: kg(100) },
		{ kind: 'estimated', label: 'Estimated · from your profile', on: null, kg: 125, text: kg(125) }
	];

	it('has the lift’s method, its figures with their hooks, and its profile’s maxes', () => {
		const { how } = screenOf({ markers });
		expect(how.method.map((m) => m.term)).toEqual([
			'Estimated max',
			'Up, level or down',
			'Best set',
			'RPE against target'
		]);
		expect(how.figures.map((f) => [f.testid, f.name])).toEqual([
			['figure-e1rm', 'Estimated max'],
			['exercise-rpe', 'RPE against target'],
			['max-marker', 'Measured'],
			['max-marker', 'Estimated · from your profile']
		]);
		const [e1rm, , measured, estimated] = how.figures;
		expect(e1rm).toMatchObject({ value: kg(102.5), change: `+2.5${NB}kg` });
		expect(e1rm!.notes!.map((n) => n.testid)).toEqual([undefined, 'verdict']);
		expect(e1rm!.notes![0]!.text).toContain('the 12 weeks before');
		expect(measured).toMatchObject({
			value: kg(100),
			dataValue: 100,
			data: { kind: 'measured' },
			notes: [{ text: 'Thu 29 Oct' }]
		});
		// A max with no date says no day.
		expect(estimated!.notes).toBeUndefined();
		expect(how.twins).toEqual([]);
	});

	it('says its context, the caveat and the tags', () => {
		const { how } = screenOf({});
		expect(how.lines).toEqual([
			{
				text: 'Last 12 weeks · Compared with the 12 weeks before · Estimated from your sets',
				testid: 'exercise-context'
			},
			{ text: 'An estimate from your sets, not a tested max.' },
			{ text: 'Squat · Quads · Glutes', testid: 'exercise-tags' }
		]);
		const own = screenOf({ period: '4w', exercise: { custom: true, retired: true } }).how.lines;
		expect(own[0]!.text).toBe(
			'Last 4 weeks · Compared with the 4 weeks before · Estimated from your sets · Trend over the last 12 weeks'
		);
		expect(own.at(-1)!.text).toBe('Squat · Quads · Glutes · Your exercise · Retired');
	});

	it('has no estimate to explain for a lift done without a load', () => {
		const { how } = screenOf({ exercise: PULL_UP, series: weekly([]), trend: waiting(6) });
		expect(how.method.map((m) => m.term)).toEqual(['Best set', 'RPE against target']);
		expect(how.figures.map((f) => f.testid)).toEqual(['exercise-rpe']);
		expect(how.lines.map((l) => l.text)).toEqual(['Last 12 weeks', 'Vertical pull · Lats']);
	});
});

describe('the shape', () => {
	it('keeps what a state says to that state', () => {
		const states: LiftScreen[] = [
			screenOf(),
			screenOf({ series: weekly([100]), trend: waiting(5) }),
			screenOf({
				series: weekly([]),
				trend: waiting(6),
				recent: [session('2026-03-02', [set(100, 5)])]
			}),
			screenOf({ exercise: PULL_UP, series: weekly([]), trend: waiting(6) })
		];
		expect(states.map((s) => s.state)).toEqual(['ready', 'new', 'empty', 'no_estimate']);
		expect(states.map((s) => [s.chart !== null, s.lead !== null, s.longer !== null])).toEqual([
			[true, false, false],
			[false, true, false],
			[false, true, true],
			[false, false, false]
		]);
		expect(states.map((s) => [s.id, s.name])).toEqual([
			['ex-squat', 'Back squat'],
			['ex-squat', 'Back squat'],
			['ex-squat', 'Back squat'],
			['ex-pull-up', 'Pull-up']
		]);
	});
});
