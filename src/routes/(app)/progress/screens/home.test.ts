/**
 * The Progress home built from fixtures (screens/home.ts): history, a first week, a new owner, an
 * empty period, one discipline only, a stale weight and no weight, each in kg and lb, km and mi.
 * The overview is composed the way the service composes it, from the domain's own functions
 * (kpi, trendOf, disciplineVerdict, headline) over literal weekly figures, so every trend and
 * comparison is the real one. Figures are canonical (kg, metres, seconds, counts); the words are
 * formatted in the owner's units by formatIn, as the service's dashboards format them.
 */
import { describe, expect, it } from 'vitest';
import type {
	AdherenceCounts,
	PeriodAdherence,
	WeekAdherence
} from '#lib/domain/analytics/adherence.ts';
import { METRICS, type MetricId } from '#lib/domain/analytics/metrics.ts';
import {
	disciplineVerdict,
	headline,
	kpi,
	trendOf,
	type Evidence,
	type SoFarLine
} from '#lib/domain/analytics/overview.ts';
import {
	countedWeeks,
	periodWindow,
	trendWindow,
	weekStarts,
	type Period,
	type PeriodWindow
} from '#lib/domain/analytics/periods.ts';
import type { MuayThaiFigure } from '#lib/domain/analytics/workload.ts';
import type { WeightStats } from '#lib/domain/analytics/weight.ts';
import { averageOf } from '#lib/domain/analytics/series.ts';
import { formatIn, type DisplayUnits } from '#lib/server/services/analytics/format.ts';
import {
	OVERVIEW_KPIS,
	SECTION_RULES,
	SECTIONS,
	type OverviewKpi,
	type OverviewKpiId,
	type OverviewSection,
	type ProgressOverview,
	type SectionAvailability
} from '#lib/server/services/analytics/overview.ts';
import type { GeneralFigure } from '#lib/server/services/analytics/general.ts';
import { homeData, type HomeInput } from './home.ts';

const TODAY = '2026-11-18';
/** A first workout before every period the tests read. */
const BEFORE = '2025-01-06';
const N = ' ';

/**
 * The period's complete weeks, oldest first, then this week so far. The last `count` of `complete`
 * are the period's; a shorter list is padded with gaps at its start.
 */
function points(window: PeriodWindow, complete: readonly (number | null)[], soFar: number | null) {
	const starts = weekStarts(window.weeks);
	const last = complete.slice(-starts.length);
	const weeks = [...Array<number | null>(starts.length - last.length).fill(null), ...last];
	return [
		...weeks.map((value, i) => ({ at: starts[i]!, value, inProgress: false })),
		{ at: window.inProgress.weekStart, value: soFar, inProgress: true }
	];
}

const WEEK_LOAD = [4200, 4200, 4500, 4500, 4800, 4800, 4800, 5100, 4800, 4900, 5000, 5000];
const ADHERENCE_WEEKS = [80, 82, 84, 86, 88, 90, 92, 94, 95, 96, 97, 98];

/** A figure's weekly numbers: its complete weeks, this week so far, and last period's figure. */
interface Weekly {
	complete: readonly (number | null)[];
	soFar: number | null;
	previous: number | null;
}

const soFarOf = (metric: MetricId, value: number | null): SoFarLine | null =>
	value === null ? null : { metric, value, lastWeek: null, text: `This week so far: ${value}` };

function tileOf(
	id: OverviewKpiId,
	window: PeriodWindow,
	format: ReturnType<typeof formatIn>,
	weekly: Weekly,
	first: string | null = BEFORE
): OverviewKpi {
	const metric = METRICS[id];
	const series = points(window, weekly.complete, weekly.soFar);
	// A mean week over the weeks since the owner's first workout, as the running service's.
	const counted = countedWeeks(window.weeks, first);
	const value = counted ? averageOf(series.filter((p) => p.at >= counted.from)) : null;
	return {
		metric: id,
		label: metric.label,
		kind: metric.kind,
		method: metric.method,
		caveat: metric.caveat,
		value,
		shown: value === null ? null : format(metric, value, 'value'),
		comparison: kpi(
			id,
			{ value, weeks: window.weeks },
			{ value: weekly.previous, weeks: window.previous },
			format
		),
		trend: trendOf(id, series, window),
		soFar: soFarOf(id, weekly.soFar),
		series
	};
}

function generalOf(
	id: 'training_time' | 'muay_thai_load',
	window: PeriodWindow,
	format: ReturnType<typeof formatIn>,
	weekly: Weekly
): GeneralFigure {
	const metric = METRICS[id];
	const series = points(window, weekly.complete, weekly.soFar);
	// The period's own complete weeks: the last `count` of `complete`, as points() reads them.
	const counted = window.weeks === null ? [] : weekly.complete.slice(-window.weeks.count);
	const total = counted.reduce<number | null>(
		(sum, v) => (v === null ? sum : (sum ?? 0) + v),
		null
	);
	return {
		metric: id,
		label: metric.label,
		kind: metric.kind,
		method: metric.method,
		caveat: metric.caveat,
		value: total,
		shown: total === null ? null : format(metric, total, 'value'),
		series,
		comparison: kpi(
			id,
			{ value: total, weeks: window.weeks },
			{ value: weekly.previous, weeks: window.previous },
			format
		),
		trend: trendOf(id, series, window),
		soFar: soFarOf(id, weekly.soFar),
		availability: { ready: true }
	};
}

function countsOf(
	completed: number,
	skipped: number,
	missed: number
): AdherenceCounts & { extra: number } {
	const due = completed + skipped + missed;
	return {
		planned: due,
		completed,
		skipped,
		missed,
		pending: 0,
		moved: 0,
		pct: due === 0 ? null : (completed / due) * 100,
		noRate: due === 0 ? 'nothing_due' : null,
		extra: 0
	} as AdherenceCounts & { extra: number };
}

function adherenceOf(
	window: PeriodWindow,
	total: [number, number, number],
	planned: number
): PeriodAdherence {
	const week = (weekStart: string, inProgress: boolean): WeekAdherence => ({
		...countsOf(0, 0, 0),
		planned,
		weekStart,
		through: TODAY,
		inProgress,
		extra: 0
	});
	return {
		weeks: [],
		inProgress: week(window.inProgress.weekStart, true),
		total: countsOf(...total)
	};
}

const MUAY_THAI_NONE: MuayThaiFigure = {
	sessions: 0,
	minutes: null,
	load: null,
	unknown: [],
	hard: 0,
	rounds: { total: null, byKind: {} },
	ignoredKeys: [],
	malformed: []
};

const sections = (ready: Partial<Record<OverviewSection, boolean>>, on: string | null) =>
	Object.fromEntries(
		SECTIONS.map((section): [OverviewSection, SectionAvailability] => [
			section,
			{
				section,
				...SECTION_RULES[section],
				on,
				ready: ready[section] ?? false
			}
		])
	) as Record<OverviewSection, SectionAvailability>;

/** One scenario's inputs, each a weekly figure or a lift's weekly estimates (kg). */
interface Scenario {
	period?: Period;
	units: DisplayUnits;
	lifts?: { id: string; name: string; complete: (number | null)[]; soFar?: number | null }[];
	/** The weekly tonnage (kg); none lifted unless given. */
	tonnage?: Weekly;
	mileage: Weekly;
	sessions: Weekly;
	time: Weekly;
	adherence: [number, number, number];
	planned: number;
	muayThai?: { sessions: number; minutes: number | null };
	energy?: (number | null)[];
	readySections?: Partial<Record<OverviewSection, boolean>>;
	timelineOn?: string | null;
	/** The day of the owner's first workout; before every period unless given. */
	first?: string | null;
}

const LIFT_BACK_SQUAT = [95, 95.5, 96, 97, 97.5, 98, 99, 99.5, 100, 101, 102, 102.5];
const LIFT_BENCH = [100, 100.5, 99.5, 100, 100, 100.5, 100, 99.5, 100, 100.5, 100, 100.5];
const WEEK_KM = [
	18000, 18000, 19000, 19000, 20000, 20000, 21000, 22000, 22000, 23000, 24000, 24000
];
const WEEK_TIME = [
	27000, 27000, 28800, 28800, 30000, 30000, 30000, 31200, 30000, 30600, 31200, 32400
];
const WEEK_SESSIONS = [3, 3, 4, 4, 4, 4, 4, 5, 4, 4, 4, 4];

/** The overview the service returns for `s`, built from the domain's own functions. */
function overviewOf(s: Scenario): ProgressOverview {
	const period = s.period ?? '12w';
	const window = periodWindow(TODAY, period, null);
	const first = s.first === undefined ? BEFORE : s.first;
	const format = formatIn(s.units);
	const kpis = {
		tonnage: tileOf(
			'tonnage',
			window,
			format,
			s.tonnage ?? { complete: [], soFar: null, previous: null }
		),
		mileage: tileOf('mileage', window, format, s.mileage, first),
		sessions: tileOf('sessions', window, format, s.sessions),
		adherence: tileOf('adherence', window, format, {
			complete: s.adherence[0] + s.adherence[1] + s.adherence[2] > 0 ? ADHERENCE_WEEKS : [],
			soFar: null,
			previous: null
		}),
		srpe_load: tileOf('srpe_load', window, format, { complete: [], soFar: null, previous: null })
	};
	const keyLifts = (s.lifts ?? []).map((lift) => ({
		exerciseId: lift.id,
		name: lift.name,
		points: points(window, lift.complete, lift.soFar ?? null)
	}));
	// A lift's verdict reads trendWindow (12 weeks at least), not the period: a 4-week period is judged on 12.
	const trendBasis = periodWindow(TODAY, period === '4w' ? '12w' : period, null);
	const liftEvidence: Evidence[] = (s.lifts ?? []).map((lift) => ({
		subject: lift.name,
		trend: trendOf('e1rm', points(trendBasis, lift.complete, null), window)
	}));
	const runEvidence: Evidence[] = s.mileage.complete.some((v) => v !== null)
		? [{ subject: METRICS.mileage.label, trend: trendOf('mileage', kpis.mileage.series, window) }]
		: [];
	const generalEvidence: Evidence[] = s.sessions.complete.some((v) => v !== null)
		? [
				{
					subject: METRICS.sessions.label,
					trend: trendOf('sessions', kpis.sessions.series, window)
				}
			]
		: [];
	const recoveryEvidence: Evidence[] = s.energy
		? [
				{
					subject: METRICS.energy.label,
					trend: trendOf('energy', points(window, s.energy, null), window)
				}
			]
		: [];
	const verdicts = (['strength', 'running', 'general', 'recovery'] as const).map((area) => {
		const evidence = {
			strength: liftEvidence,
			running: runEvidence,
			general: generalEvidence,
			recovery: recoveryEvidence
		}[area];
		return { ...disciplineVerdict(area, evidence), window: trendWindow(window) };
	});
	const adherence = adherenceOf(window, s.adherence, s.planned);
	const timeSeries = generalOf('training_time', window, format, s.time);
	const ready = s.readySections ?? {};
	return {
		period,
		window,
		firstActivity: first,
		trendWindow: trendWindow(window),
		units: s.units,
		headline: headline(verdicts),
		verdicts,
		kpis: OVERVIEW_KPIS.map((id) => kpis[id]),
		series: {
			keyLifts,
			load: s.mileage.complete.some((v) => v !== null)
				? [{ group: 'running', points: points(window, WEEK_LOAD, null) }]
				: []
		},
		availability: sections(ready, s.timelineOn ?? null),
		timeline: SECTIONS.map((section) => sections(ready, s.timelineOn ?? null)[section]),
		general: {
			adherence,
			muayThai: {
				total: s.muayThai
					? { ...MUAY_THAI_NONE, sessions: s.muayThai.sessions, minutes: s.muayThai.minutes }
					: MUAY_THAI_NONE
			},
			figures: {
				training_time: timeSeries,
				muay_thai_load: generalOf('muay_thai_load', window, format, {
					complete: [],
					soFar: null,
					previous: null
				})
			}
		}
	};
}

const HISTORY: Scenario = {
	units: { weight: 'kg', distance: 'km' },
	lifts: [
		{ id: 'back-squat', name: 'Back squat', complete: LIFT_BACK_SQUAT },
		{ id: 'bench', name: 'Bench press', complete: LIFT_BENCH }
	],
	mileage: { complete: WEEK_KM, soFar: 24000, previous: 16000 },
	sessions: { complete: WEEK_SESSIONS, soFar: 3, previous: 3 },
	// The previous 12 weeks' total: a mean of 7 h 6 min a week, so this period's mean (8 h 16) is 1 h 10 more.
	time: { complete: WEEK_TIME, soFar: 3600, previous: 306600 },
	adherence: [46, 2, 0],
	planned: 48,
	muayThai: { sessions: 2, minutes: 180 },
	energy: [3, 3, 3.5, 3.5, 4, 4, 4, 4, 4.5, 4, 4, 4.5],
	readySections: { prs: true, e1rm: true, verdicts: true, acwr: true },
	timelineOn: '2026-08-24'
};

const NOTHING: Scenario = {
	units: { weight: 'kg', distance: 'km' },
	mileage: { complete: WEEK_KM.map(() => null), soFar: null, previous: null },
	sessions: { complete: WEEK_KM.map(() => null), soFar: null, previous: null },
	time: { complete: WEEK_KM.map(() => null), soFar: null, previous: null },
	adherence: [0, 0, 0],
	planned: 0
};

const home = (scenario: Scenario, extra: Partial<HomeInput> = {}) =>
	homeData({ overview: overviewOf(scenario), weight: null, review: null, ...extra });

const rowKeys = (rows: { key: string }[]) => rows.map((r) => r.key);

describe('the home of an owner with history', () => {
	it('says the lead lift is up, and that nothing was missed, in kg', () => {
		const { screen } = home(HISTORY);
		expect(screen.stage).toBe('history');
		expect(screen.statement).toBe(
			`Your back squat is up 7.5${N}kg, and you haven’t missed a session`
		);
		expect(screen.label).toBe('Back squat');
		expect(screen.state).toBeNull();
	});

	it('says it in lb, the lead’s change rounded to a pound', () => {
		const { screen } = home({ ...HISTORY, units: { weight: 'lb', distance: 'mi' } });
		expect(screen.statement).toBe(
			`Your back squat is up 17${N}lb, and you haven’t missed a session`
		);
	});

	it('says the lift is up over the 12 weeks its verdict reads, over a 4-week period', () => {
		const lift = [90, 92, 94, 96, 98, 100, 102, 104, 104, 103.5, 103, 102.5];
		const { screen, list } = home({
			...HISTORY,
			period: '4w',
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.statement).toBe(
			`Your back squat is up over the last 12 weeks, and you haven’t missed a session`
		);
		expect(screen.chart).toMatchObject({ from: `104${N}kg in October`, to: `102.5${N}kg now` });
		expect(list.rows.find((r) => r.key === 'strength')).toMatchObject({
			change: 'up',
			label: 'Strength, 1 of 1 main lift up over the last 12 weeks'
		});
	});

	it('says a weekly lead’s more-than-before over the 12 weeks its trend reads, over a 4-week period', () => {
		// Distance rose over 12 weeks, but the last 4 averaged 25 km against 28 km before them.
		const km = [10000, 11000, 12000, 13000, 14000, 15000, 30000, 30000, 25000, 25000, 25000, 25000];
		const o = overviewOf({
			...HISTORY,
			lifts: [],
			period: '4w',
			mileage: { complete: km, soFar: 0, previous: 28000 }
		});
		const w12 = periodWindow(TODAY, '12w', null);
		o.kpis = o.kpis.map((k) =>
			k.metric === 'mileage'
				? { ...k, trend: trendOf('mileage', points(w12, km, null), o.window) }
				: k
		);
		const { screen, list } = homeData({ overview: o, weight: null, review: null });
		expect(screen.statement).toBe(
			`You run 25${N}km a week now, more than before, over the last 12 weeks, and you haven’t missed a session`
		);
		expect(list.rows.find((r) => r.key === 'running')).toMatchObject({
			value: `25${N}km`,
			change: '−3',
			label: `Running, 25${N}km a week, down 3${N}km`
		});
	});

	it('says the Training load of a 4-week period as the mean of its four weeks', () => {
		// The last four complete weeks total 124 200 s: 31 050 s a week, 8 h 38 by the minute.
		const { list } = home({ ...HISTORY, period: '4w' });
		expect(list.rows.find((r) => r.key === 'load')).toMatchObject({
			value: `8${N}h 38 a week`
		});
	});

	it('says the lift is up with no number when the last point is below the first', () => {
		const lift = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 98];
		const { screen } = home({
			...HISTORY,
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.statement).toBe(`Your back squat is up, and you haven’t missed a session`);
		expect(screen.chart).toMatchObject({ from: `100${N}kg in August`, to: `98${N}kg now` });
	});

	it('says the lift is up with no number when the last point is level with the first', () => {
		const lift = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 100];
		const { screen } = home({
			...HISTORY,
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.statement).toBe(`Your back squat is up, and you haven’t missed a session`);
	});

	it('states the lift’s change as the two displayed ends differ, in kg', () => {
		const lift = [95.2, 96, 96.5, 97, 98, 98.5, 99, 100, 100.5, 101, 102, 102.8];
		const { screen } = home({
			...HISTORY,
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.chart).toMatchObject({ from: `95${N}kg in August`, to: `103${N}kg now` });
		expect(screen.statement).toBe(
			`Your back squat is up 8${N}kg, and you haven’t missed a session`
		);
	});

	it('states the lift’s change as the two displayed ends differ, in lb', () => {
		const lift = [99.97, 101, 102, 103, 104, 105, 106, 107, 108, 109, 109.5, 110.04];
		const { screen } = home({
			...HISTORY,
			units: { weight: 'lb', distance: 'mi' },
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.chart).toMatchObject({ from: `220${N}lb in August`, to: `243${N}lb now` });
		expect(screen.statement).toBe(
			`Your back squat is up 23${N}lb, and you haven’t missed a session`
		);
	});

	it('draws the lead lift’s estimated max, with its ends in words', () => {
		const { screen } = home(HISTORY);
		expect(screen.chart).toMatchObject({
			body: 'line',
			title: 'Back squat, estimated max',
			from: `95${N}kg in August`,
			to: `102.5${N}kg now`
		});
	});

	it('says the lead lift as numbers, newest first, each slot of its twin, this week strong', () => {
		const { screen } = home(HISTORY);
		const numbers = screen.numbers!;
		expect(numbers.title).toBe('Week by week');
		expect(numbers.lead).toBe('Your estimated back squat max each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			testid: 'numbers-row',
			name: 'This week',
			strong: true,
			data: { 'in-progress': 'true' }
		});
		// Last week's Monday: the 9th of November, as '9 November'.
		expect(numbers.rows[1]).toMatchObject({
			name: '9 November',
			value: `102.5${N}kg`,
			dataValue: 102.5
		});
		expect(numbers.rows[1]!.strong).toBeUndefined();
		// Each number is the twin's cell for that week.
		const twin = screen.how.twins[0]!.table.rows;
		[...numbers.rows].reverse().forEach((r, i) => {
			const cell = twin[i]!.values[0];
			expect(r.dataValue === null ? null : String(r.dataValue), r.name).toBe(
				cell === null || cell === undefined ? null : cell.replace(/,.*$/, '')
			);
		});
	});

	it('lists the lead lift’s weeks before its first estimate as gaps, as its twin does', () => {
		const lift = [null, null, null, null, 100, 101, 102, 103, 104, 105, 106, 107];
		const { screen } = home({
			...HISTORY,
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		const rows = screen.numbers!.rows;
		expect(rows).toHaveLength(13);
		expect(rows.slice(-4).map((r) => [r.value, r.dataValue])).toEqual(
			Array(4).fill(['No back squat this week', null])
		);
		expect(rows.slice(-4).every((r) => r.valueTone === 'quiet')).toBe(true);
	});

	it('lists the views in order, each with its figure, change and accessible name, in kg and mi', () => {
		const { list } = home(HISTORY);
		expect(rowKeys(list.rows)).toEqual([
			'strength',
			'running',
			'muay-thai',
			'load',
			'consistency',
			'recovery'
		]);
		const running = list.rows.find((r) => r.key === 'running')!;
		expect(running).toMatchObject({ value: `20.8${N}km`, href: '/progress?view=running' });
		const consistency = list.rows.find((r) => r.key === 'consistency')!;
		expect(consistency).toMatchObject({ value: '46 of 48', change: 'up' });
		const imperial = home({ ...HISTORY, units: { weight: 'lb', distance: 'mi' } }).list.rows;
		expect(imperial.find((r) => r.key === 'running')!.value).toBe(`12.9${N}mi`);
	});

	it('opens each row’s own view, keeping the period (v2/14f)', () => {
		const { list } = home(HISTORY);
		const hrefs = Object.fromEntries(list.rows.map((r) => [r.key, r.href]));
		expect(hrefs).toEqual({
			strength: '/progress?view=strength',
			running: '/progress?view=running',
			'muay-thai': '/progress?view=muay-thai',
			load: '/progress?view=load',
			consistency: '/progress?view=consistency',
			recovery: '/progress?view=recovery'
		});
		const four = home({ ...HISTORY, period: '4w' }).list.rows;
		for (const r of four) expect(r.href).toBe(`/progress?view=${r.key}&period=4w`);
	});

	it('says the trends’ window under the sentence when it is not the period’s, unless the sentence says it (A, R13)', () => {
		// At 4 weeks the rising squat's sentence names the 12 weeks its verdict reads: no caption repeats it.
		const named = home({ ...HISTORY, period: '4w' }).screen;
		expect(named.statement).toBe(
			`Your back squat is up over the last 12 weeks, and you haven’t missed a session`
		);
		expect(named.window).toBeNull();
		// A lift too new for a trend names no weeks: the caption says them, for the rows.
		const lift = [...Array<null>(9).fill(null), 100, 101, 102];
		const unnamed = home({
			...HISTORY,
			period: '4w',
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		}).screen;
		expect(unnamed.statement).toBe(
			'Three more weeks and your back squat has a trend, and you haven’t missed a session'
		);
		expect(unnamed.window).toBe('Trends over the last 12 weeks');
		expect(home({ ...HISTORY, period: '12w' }).screen.window).toBeNull();
	});

	it('draws a weekly chart over every week since the owner’s first workout, a week without a run a 0', () => {
		// Twelve weeks of training, the first four with no run: they are weeks the owner trained and
		// did not run, so they are drawn, and the sentence and the row count them (one rule for "a week").
		const km = [0, 0, 0, 0, 10000, 12000, 11000, 13000, 12000, 14000, 13000, 15000];
		const { screen, list } = home({
			...HISTORY,
			lifts: [],
			mileage: { complete: km, soFar: 0, previous: 1 }
		});
		expect(screen.chart).toMatchObject({
			body: 'bar',
			from: `0${N}km a week in August`,
			to: `15${N}km last week`
		});
		expect(screen.chart!.data.slots).toHaveLength(13);
		// 100 km over the 12 weeks: 8.3 km a week, in the sentence and on the row alike.
		expect(screen.statement).toMatch(new RegExp(`^You run 8\\.3${N}km a week`));
		expect(list.rows.find((r) => r.key === 'running')!.value).toBe(`8.3${N}km`);
	});

	it('leaves out of a weekly chart the weeks before the owner’s first workout', () => {
		// The owner's first workout was 26 October, the period's tenth week: three weeks are counted.
		const nulls = (n: number) => Array<null>(n).fill(null);
		const { screen } = home({
			...RUNS_ONLY,
			first: '2026-10-28',
			mileage: { complete: [...nulls(9), 20000, 20000, 20000], soFar: 0, previous: null },
			sessions: { complete: [...nulls(9), 4, 4, 4], soFar: 1, previous: null },
			time: { complete: [...nulls(9), 18000, 18000, 18000], soFar: 3600, previous: null }
		});
		expect(screen.chart!.data.slots.map((slot) => slot.label)).toEqual([
			'Week of 26 Oct',
			'Week of 2 Nov',
			'Week of 9 Nov',
			'Week of 16 Nov'
		]);
		expect(screen.chart).toMatchObject({ from: `20${N}km a week in October` });
	});

	it('writes the Strength row from the verdict, and the subline from the four verdicts', () => {
		const { list } = home(HISTORY);
		const strength = list.rows.find((r) => r.key === 'strength')!;
		// One lift better and one steady is not more than half of the judged: holding, not improving.
		expect(strength.value).toBe('2 lifts');
		expect(strength.change).toBe('steady');
		expect(list.subline).toBe('Nothing has slipped');
	});

	it('keeps the reviews row to the list when no review is due or stored', () => {
		const { list } = home(HISTORY);
		expect(list.reviews).toEqual({ value: null, href: '/progress/reviews' });
		const reviewed = home(HISTORY, {
			review: {
				kind: 'weekly',
				state: 'reviewed',
				title: '',
				summary: '',
				href: '/progress/reviews/abc',
				create: null,
				notReady: ''
			}
		});
		expect(reviewed.list.reviews).toEqual({ value: 'One to read', href: '/progress/reviews/abc' });
	});

	it('carries a finished block’s review for the whole screen (v2/17h), and nothing else’s', () => {
		const ready = { id: 'r-1', lineage: 'b-1', statement: 'Base is finished', lead: 'Four weeks' };
		const review: NonNullable<HomeInput['review']> = {
			...{ kind: 'cycle', state: 'reviewed', title: '', summary: '', notReady: '' },
			...{ href: '/progress/reviews/c-r-1', create: null }
		};
		expect(home(HISTORY, { review: { ...review, ready } }).ready).toEqual(ready);
		// Its row still reads One to read, opening the review.
		expect(home(HISTORY, { review: { ...review, ready } }).list.reviews).toEqual({
			value: 'One to read',
			href: '/progress/reviews/c-r-1'
		});
		expect(home(HISTORY, { review }).ready).toBeNull();
		expect(home(HISTORY).ready).toBeNull();
	});

	it('words each KPI figure’s change against the period before, its verdict and its so far', () => {
		const { screen } = home(HISTORY);
		const mileage = screen.how.figures.find((f) => f.testid === 'kpi-mileage')!;
		// 20.8 km a week against 16 km: 4.8 km more, a real trend over the period's own 12 weeks.
		expect(mileage).toMatchObject({ value: `20.8${N}km`, change: `+4.8${N}km` });
		expect(mileage.notes!.map((n) => n.text)).toEqual([
			`4.8${N}km more than the 12 weeks before`,
			'Real improvement',
			expect.stringContaining('This week so far:')
		]);
		expect(mileage.notes!.find((n) => n.testid === 'so-far')!.text).toContain('This week so far:');
		expect(mileage.notes!.find((n) => n.testid === 'verdict')!.text).toBe('Real improvement');
		const sessions = screen.how.figures.find((f) => f.testid === 'kpi-sessions')!;
		expect(sessions.notes![0]!.text).toContain('the 12 weeks before');
	});

	it('says a KPI figure’s verdict window only when it is not the period’s, as the tiles did', () => {
		// Over 4 weeks the trend still reads 12 (trendWindow), as the service reads it: the verdict
		// says so (spec 15.2, L215).
		const o = overviewOf({ ...HISTORY, period: '4w' });
		const w12 = periodWindow(TODAY, '12w', null);
		o.kpis = o.kpis.map((k) =>
			k.metric === 'mileage'
				? { ...k, trend: trendOf('mileage', points(w12, WEEK_KM, null), o.window) }
				: k
		);
		const { screen } = homeData({ overview: o, weight: null, review: null });
		const mileage = screen.how.figures.find((f) => f.testid === 'kpi-mileage')!;
		expect(mileage.notes!.find((n) => n.testid === 'verdict')!.text).toBe(
			'Real improvement over the last 12 weeks'
		);
	});

	it('gives each area’s verdict as a row, with its window, and each measure’s beneath', () => {
		const { screen } = home(HISTORY);
		const strength = screen.how.figures.find(
			(f) => f.data?.area === 'strength' && f.name === 'Strength'
		)!;
		expect(strength).toMatchObject({
			value: 'Holding steady',
			notes: [{ text: 'Trend over the last 12 weeks' }],
			data: { area: 'strength', verdict: 'holding' }
		});
		const lift = screen.how.figures.find((f) => f.name === 'Back squat')!;
		expect(lift).toMatchObject({ value: 'Real improvement', data: { area: 'strength' } });
	});

	it('leaves the timeline out once there is history', () => {
		const { screen } = home(HISTORY);
		expect(screen.how.figures.some((f) => f.key.startsWith('timeline-'))).toBe(false);
	});

	it('states each figure of the How section with its tile id and its verdict', () => {
		const { screen } = home(HISTORY);
		const ids = screen.how.figures.map((f) => f.testid).filter((id) => id?.startsWith('kpi-'));
		expect(ids).toEqual([
			'kpi-tonnage',
			'kpi-mileage',
			'kpi-sessions',
			'kpi-adherence',
			'kpi-srpe_load'
		]);
		expect(screen.how.lines[0]).toEqual({
			text: `Last 12 weeks · Compared with the 12 weeks before`,
			testid: 'overview-context'
		});
	});

	it('gives the How section its three method items, then one per KPI tile', () => {
		const { screen } = home(HISTORY);
		expect(screen.how.method.slice(0, 3).map((m) => m.term)).toEqual([
			'Up, level or down',
			'Estimated max',
			'Training load'
		]);
		expect(screen.how.method).toHaveLength(3 + OVERVIEW_KPIS.length);
	});

	it('gives a twin for the lead, then the load and each other lift, without repeating the lead', () => {
		const { screen } = home(HISTORY);
		const testids = screen.how.twins.map((t) => t.testid);
		expect(testids).toEqual(['chart-lift', 'chart-load', 'chart-lift']);
		expect(screen.how.twins[0]!.label).toBe('Back squat, estimated max, as numbers');
		expect(screen.how.twins[2]!.title).toBe('Bench press · estimated 1RM');
	});

	it('keeps the week in progress as each lift table’s last row, and a missed week as no data (D6, R5)', () => {
		const squat = LIFT_BACK_SQUAT.map((v, i) => (i === 3 ? null : v));
		const bench = LIFT_BENCH.map((v, i) => (i === 5 ? null : v));
		const { screen } = home({
			...HISTORY,
			lifts: [
				{ id: 'back-squat', name: 'Back squat', complete: squat, soFar: 103 },
				{ id: 'bench', name: 'Bench press', complete: bench }
			]
		});
		const [lead, , other] = screen.how.twins;
		// Twelve complete weeks, then this week so far: its value when lifted, no data when not.
		expect(lead!.table.rows).toHaveLength(13);
		expect(lead!.table.rows.at(-1)).toMatchObject({
			label: 'Week of 16 Nov',
			inProgress: true,
			values: ['103, estimated']
		});
		expect(lead!.table.rows[3]!.values).toEqual([null]);
		expect(other!.table.rows).toHaveLength(13);
		expect(other!.table.rows.at(-1)).toMatchObject({ inProgress: true, values: [null] });
		expect(other!.table.rows[5]!.values).toEqual([null]);
		// The plain line draws the complete weeks only, the missed one a gap in it.
		expect(screen.chart!.data.slots).toHaveLength(12);
		expect(screen.chart!.data.slots.some((slot) => slot.inProgress)).toBe(false);
		expect(screen.chart!.body === 'line' && screen.chart!.data.series[0]!.points[3]).toBeNull();
	});

	it('starts the lead lift’s line at its first estimate, as its from end says, its twin keeping every week', () => {
		const lift = [null, null, null, null, 100, 101, 102, 103, 104, 105, 106, 107];
		const { screen } = home({
			...HISTORY,
			lifts: [{ id: 'bs', name: 'Back squat', complete: lift }]
		});
		expect(screen.chart).toMatchObject({ from: `100${N}kg in September`, to: `107${N}kg now` });
		expect(screen.chart!.data.slots.map((slot) => slot.label)[0]).toBe('Week of 21 Sep');
		expect(screen.chart!.data.slots).toHaveLength(8);
		expect(screen.how.twins[0]!.table.rows).toHaveLength(13);
	});

	it('gives the recent points of the lead, newest first, and four at most', () => {
		const { screen } = home(HISTORY);
		// The week in progress (from 16 November) is not a recent point: only complete weeks are.
		expect(screen.recent.map((r) => r.name)).toEqual([
			'Week of 9 November',
			'Week of 2 November',
			'Week of 26 October',
			'Week of 19 October'
		]);
		expect(screen.recent[0]!.value).toBe(`102.5${N}kg`);
		// In the home's HTML at every width beside the views' rows, so never a view row's hook.
		expect(screen.recent.map((r) => r.testid)).toEqual(Array(4).fill('recent-week'));
	});
});

const FIRST_WEEK: Scenario = {
	units: { weight: 'kg', distance: 'km' },
	mileage: { complete: WEEK_KM.map(() => null), soFar: 9000, previous: null },
	sessions: { complete: WEEK_KM.map(() => null), soFar: 2, previous: null },
	time: { complete: WEEK_KM.map(() => null), soFar: 5400, previous: null },
	adherence: [0, 0, 0],
	planned: 3,
	// This Monday: the owner's first workout is this week's.
	first: '2026-11-16'
};

describe('the home of an owner in the first week', () => {
	const firstWeek = FIRST_WEEK;

	it('says the first week is under way, with the week so far as rows', () => {
		const { screen } = home(firstWeek);
		expect(screen.stage).toBe('first_week');
		expect(screen.state).toMatchObject({
			kind: 'first_week',
			statement: 'Your first week is under way',
			lead: 'Trends count full weeks, so they start after Sunday. Here is the week so far.',
			testid: 'overview-intro'
		});
		expect(screen.state!.rows.map((r) => [r.key, r.value])).toEqual([
			['sessions', '2 of 3'],
			['running', `9${N}km`],
			['time-trained', `1${N}h 30`]
		]);
		expect(screen.chart).toBeNull();
	});

	it('shows no sessions of a plan when the week has none', () => {
		const { screen } = home({ ...firstWeek, planned: 0 });
		expect(screen.state!.rows[0]).toMatchObject({ key: 'sessions', value: '2' });
	});

	it('says the period was empty, not a first week, to an owner back after a longer break', () => {
		// Their first workout was long before these 4 weeks; nothing in them, two sessions this week.
		const { screen } = home({ ...firstWeek, period: '4w', first: BEFORE });
		expect(screen.stage).toBe('first_week');
		expect(screen.state).toMatchObject({
			kind: 'empty_period',
			statement: 'Nothing logged in the last 4 weeks',
			lead: 'Your earlier training is still here.',
			longer: { label: 'Look back over 12 weeks', href: '?period=12w' }
		});
		expect(screen.statement).not.toContain('first week');
		// The week so far is still said, as the first week's rows.
		expect(screen.state!.rows.map((r) => [r.key, r.value])).toEqual([
			['sessions', '2 of 3'],
			['running', `9${N}km`],
			['time-trained', `1${N}h 30`]
		]);
	});
});

describe('the home of a new owner', () => {
	it('says nothing to read yet, and draws no chart', () => {
		const { screen, list } = home(NOTHING);
		expect(screen.stage).toBe('new');
		expect(screen.statement).toBe('Nothing to read yet');
		expect(screen.state).toMatchObject({
			kind: 'new',
			lead: 'Finish your first week and I’ll tell you here what is moving and what is not.',
			longer: null
		});
		expect(screen.chart).toBeNull();
		expect(screen.numbers).toBeNull();
		expect(list.rows).toEqual([]);
	});

	it('dates the timeline’s entries, Ready, From a day, or Not dated yet', () => {
		const { screen } = home({ ...NOTHING, readySections: { prs: true }, timelineOn: '2026-11-04' });
		const entries = screen.how.figures.filter((f) => f.key.startsWith('timeline-'));
		expect(entries.map((f) => [f.name, f.value])).toEqual(
			expect.arrayContaining([
				['Personal records', 'Ready'],
				['Estimated 1RM lines', `From Wed 4 Nov`],
				['Trend verdicts', `From Wed 4 Nov`]
			])
		);
	});

	it('dates nothing when no day is known yet', () => {
		const { screen } = home({ ...NOTHING, timelineOn: null });
		const first = screen.how.figures.find((f) => f.key === 'timeline-prs')!;
		expect(first.value).toBe('Not dated yet');
	});
});

describe('the home of an owner with an empty period', () => {
	it('says nothing was logged in the period, and offers the next longer period', () => {
		const { screen } = home({ ...NOTHING, period: '4w', readySections: { prs: true } });
		expect(screen.stage).toBe('new');
		expect(screen.state).toEqual({
			kind: 'empty_period',
			statement: 'Nothing logged in the last 4 weeks',
			lead: 'Your earlier training is still here.',
			rows: [],
			longer: { label: 'Look back over 12 weeks', href: '?period=12w' },
			testid: 'overview-intro'
		});
	});

	it('offers everything from the last period of a year', () => {
		const { screen } = home({ ...NOTHING, period: '52w', readySections: { prs: true } });
		expect(screen.state!.longer).toEqual({
			label: 'Look back over everything',
			href: '?period=all'
		});
	});
});

const RUNS_ONLY: Scenario = {
	units: { weight: 'kg', distance: 'km' },
	mileage: { complete: WEEK_KM, soFar: 24000, previous: 16000 },
	sessions: { complete: WEEK_SESSIONS, soFar: 3, previous: 3 },
	// The previous 12 weeks' total, 25 000 s a week.
	time: { complete: WEEK_TIME, soFar: 3600, previous: 300000 },
	adherence: [0, 0, 0],
	planned: 0
};

describe('the home of an owner who only runs', () => {
	const runsOnly = RUNS_ONLY;

	it('shows only the rows with something, and the chart falls to the distance', () => {
		const { list, screen } = home(runsOnly);
		expect(rowKeys(list.rows)).toEqual(['running', 'load']);
		expect(screen.label).toBe('Weekly distance');
		expect(screen.chart).toMatchObject({
			body: 'bar',
			title: 'Weekly distance',
			from: `18${N}km a week in August`,
			to: `24${N}km last week`
		});
		expect(screen.chart!.data).toMatchObject({ title: 'Weekly distance' });
	});

	it('says the distance as numbers, a week off a gap, this week with nothing yet quiet', () => {
		const km = [10000, 12000, 0, 0, 14000, 15000, 15000, 16000, 16000, 17000, 18000, 18000];
		const { screen } = home({ ...runsOnly, mileage: { complete: km, soFar: 0, previous: 16000 } });
		const numbers = screen.numbers!;
		expect(numbers.lead).toBe('How far you ran each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({
			name: 'This week',
			value: 'Nothing yet',
			valueTone: 'quiet',
			strong: true,
			dataValue: null
		});
		expect(numbers.rows[1]).toMatchObject({ value: `18${N}km`, dataValue: 18 });
		// The two weeks off, the third and fourth of twelve (7 and 14 September), read as weeks without a run.
		const off = numbers.rows.filter((r) => r.value === 'No run this week');
		expect(off.map((r) => r.name)).toEqual(['14 September', '7 September']);
		expect(off.every((r) => r.dataValue === null && r.valueTone === 'quiet')).toBe(true);
	});

	it('says the training time as numbers when it is the lead, in hours and minutes', () => {
		const { screen } = home({
			...runsOnly,
			mileage: { complete: Array<null>(12).fill(null), soFar: null, previous: null }
		});
		expect(screen.chart).toMatchObject({ body: 'bar', title: 'Training time a week' });
		const numbers = screen.numbers!;
		expect(numbers.lead).toBe('How long you trained each week');
		expect(numbers.rows).toHaveLength(13);
		expect(numbers.rows[0]).toMatchObject({ name: 'This week', value: `1${N}h`, dataValue: 1 });
		expect(numbers.rows[1]!.value).toMatch(/^\d+.h(.\d+)?$/);
	});

	it('makes the sentence from the distance, with no consistency clause when nothing was due', () => {
		const { screen } = home(runsOnly);
		expect(screen.statement).toBe(`You run 20.8${N}km a week now, more than before`);
	});

	it('says a skipped last week as 0 last week, and counts it in the mean (R7)', () => {
		const km = [...WEEK_KM.slice(0, 11), 0];
		const { screen } = home({ ...runsOnly, mileage: { complete: km, soFar: 0, previous: 16000 } });
		expect(screen.chart).toMatchObject({
			from: `18${N}km a week in August`,
			to: `0${N}km last week`
		});
		// 226 km over the 12 weeks the chart draws.
		expect(screen.statement).toBe(`You run 18.8${N}km a week now, more than before`);
		const bars = screen.chart!.body === 'bar' ? screen.chart!.data.series[0]!.values : [];
		expect(bars).toHaveLength(13);
		expect(bars[11]).toMatchObject({ value: 0 });
	});

	it('keeps the empty weeks in the middle in the chart and the mean (R7)', () => {
		const km = [10000, 12000, 0, 0, 14000, 15000, 15000, 16000, 16000, 17000, 18000, 18000];
		const { screen } = home({ ...runsOnly, mileage: { complete: km, soFar: 0, previous: 16000 } });
		expect(screen.chart).toMatchObject({
			from: `10${N}km a week in August`,
			to: `18${N}km last week`
		});
		// 151 km over the 12 weeks, the two empty ones counted.
		expect(screen.statement).toBe(`You run 12.6${N}km a week now, more than before`);
		const bars = screen.chart!.body === 'bar' ? screen.chart!.data.series[0]!.values : [];
		expect(bars).toHaveLength(13);
		expect(bars.slice(2, 4)).toMatchObject([{ value: 0 }, { value: 0 }]);
	});

	it('reads the chart, the sentence and the row over the same weeks for an owner who started in week 9 of 12 (R7)', () => {
		const km = [0, 0, 0, 0, 0, 0, 0, 0, 10000, 12000, 11000, 13000];
		const before = (values: readonly number[]) => [
			...Array<null>(8).fill(null),
			...values.slice(8)
		];
		const { screen, list } = home({
			...runsOnly,
			// Their first workout, a run, on 19 October: the weeks before it are before they began.
			first: '2026-10-19',
			mileage: { complete: km, soFar: 0, previous: 0 },
			sessions: { ...runsOnly.sessions, complete: before(WEEK_SESSIONS), previous: null },
			time: { ...runsOnly.time, complete: before(WEEK_TIME), previous: null }
		});
		// The chart starts at that week, and the sentence's mean and the row are over those 4 weeks
		// too: 46 km, not over the 12 of the period.
		expect(screen.chart).toMatchObject({
			from: `10${N}km a week in October`,
			to: `13${N}km last week`
		});
		expect(screen.chart!.data.slots.map((slot) => slot.label)).toEqual([
			'Week of 19 Oct',
			'Week of 26 Oct',
			'Week of 2 Nov',
			'Week of 9 Nov',
			'Week of 16 Nov'
		]);
		expect(screen.statement).toBe(`You run 11.5${N}km a week now, more than before`);
		expect(list.rows.find((r) => r.key === 'running')!.value).toBe(`11.5${N}km`);
	});
});

describe('the body weight row', () => {
	const weight = (latest: string, change: number | null, trend = 78.4): WeightStats => ({
		latest: { day: latest, weight: 78.4 },
		trend,
		highest: null,
		lowest: null,
		change,
		weeklyRate: null
	});
	const bodyWeight = (rows: { key: string }[]) => rows.find((r) => r.key === 'weight');

	it('shows the trend today and its change over the weeks, a link to its view', () => {
		const { list } = home(HISTORY, { weight: weight('2026-11-17', -0.6) });
		expect(bodyWeight(list.rows)).toMatchObject({
			key: 'weight',
			value: `78.4${N}kg`,
			change: '−0.6',
			label: `Body weight, 78.4${N}kg, down 0.6${N}kg in these weeks`,
			href: '/progress?view=weight'
		});
	});

	it('writes a body weight with one decimal, a whole one too: 80.0 kg, not 80 kg (v2/18 Q14)', () => {
		const { list } = home(HISTORY, { weight: weight('2026-11-17', null, 80) });
		expect(bodyWeight(list.rows)).toMatchObject({
			value: `80.0${N}kg`,
			change: null,
			label: `Body weight, 80.0${N}kg`
		});
		const changed = home(HISTORY, { weight: weight('2026-11-17', 1, 80) });
		expect(bodyWeight(changed.list.rows)).toMatchObject({
			change: '+1.0',
			label: `Body weight, 80.0${N}kg, up 1.0${N}kg in these weeks`
		});
	});

	it('keeps the period in its link, and leaves the default out', () => {
		const { list } = home({ ...HISTORY, period: '4w' }, { weight: weight('2026-11-17', -0.6) });
		expect(bodyWeight(list.rows)!).toMatchObject({ href: '/progress?view=weight&period=4w' });
	});

	it('says the day of the last weigh-in in place of the change when it is stale', () => {
		const { list } = home(HISTORY, { weight: weight('2026-11-05', -0.6) });
		expect(bodyWeight(list.rows)).toMatchObject({
			change: '5 Nov',
			label: `Body weight, 78.4${N}kg, last weighed 5 Nov`
		});
	});

	it('leaves the row out when there is no weigh-in', () => {
		const { list, screen } = home(HISTORY, { weight: null });
		expect(rowKeys(list.rows)).not.toContain('weight');
		const none = home(NOTHING, { weight: null }).screen.state!;
		expect(rowKeys(none.rows)).not.toContain('weight');
		expect(screen.state).toBeNull();
	});

	it('writes the trend in lb when the owner is in pounds', () => {
		const { list } = home(
			{ ...HISTORY, units: { weight: 'lb', distance: 'mi' } },
			{ weight: weight('2026-11-17', -0.6) }
		);
		expect(bodyWeight(list.rows)!).toMatchObject({ value: `78.4${N}lb` });
	});

	// A state stands in for the views (D18), so the row goes with the state's own rows: an owner who
	// only weighs in has a way in (v2/14 D13).
	it.each([
		['a new owner', NOTHING, 'new'],
		['the first week', FIRST_WEEK, 'first_week'],
		['an empty period', { ...NOTHING, period: '4w', readySections: { prs: true } }, 'empty_period']
	] as const)('stays in the state of %s, after the state’s own rows', (_name, scenario, kind) => {
		const { screen } = home(scenario, { weight: weight('2026-11-17', -0.6) });
		expect(screen.state!.kind).toBe(kind);
		const rows = screen.state!.rows;
		expect(rows.at(-1)).toMatchObject({
			key: 'weight',
			href: scenario.period === '4w' ? '/progress?view=weight&period=4w' : '/progress?view=weight'
		});
		expect(rowKeys(rows).filter((key) => key === 'weight')).toHaveLength(1);
	});
});

describe('the rows’ words say what their numbers support', () => {
	it('shows Training load as the mean week and its change per week, not the period’s total', () => {
		const { list } = home(HISTORY);
		expect(list.rows.find((r) => r.key === 'load')).toMatchObject({
			value: `8${N}h 16 a week`,
			change: `+1${N}h 10`,
			label: `Training load, 8${N}h 16 a week, up 1${N}h 10${N}min`
		});
	});

	it('says "a week" over the weeks since the owner’s first workout, in the sentence and every row', () => {
		// Their first workout was 28 October, the period's tenth week: 3 complete weeks, each 20 km,
		// 4 sessions, 5 h and a class. Over the period's 12 weeks the rows said 5 km, 1 h 15 and 0.3.
		const nulls = (n: number) => Array<null>(n).fill(null);
		const { screen, list } = home({
			...RUNS_ONLY,
			first: '2026-10-28',
			mileage: { complete: [...nulls(9), 20000, 20000, 20000], soFar: 0, previous: null },
			sessions: { complete: [...nulls(9), 4, 4, 4], soFar: 1, previous: null },
			time: { complete: [...nulls(9), 18000, 18000, 18000], soFar: 3600, previous: null },
			muayThai: { sessions: 3, minutes: 270 }
		});
		const value = (key: string) => list.rows.find((r) => r.key === key)!.value;
		expect(screen.statement).toContain(`You run 20${N}km a week`);
		expect(value('running')).toBe(`20${N}km`);
		expect(value('load')).toBe(`5${N}h a week`);
		expect(value('muay-thai')).toBe('1 a week');
		expect(list.rows.find((r) => r.key === 'muay-thai')!.dataValue).toBe(1);
	});

	it('changes the Training load row by the mean weeks, each over its weeks since the first workout', () => {
		// The first workout 16 weeks ago: the previous 12 weeks hold 4 of its weeks, 5 h each (20 h).
		const o = overviewOf({ ...HISTORY, first: '2026-07-29' });
		o.general.figures.training_time = generalOf(
			'training_time',
			o.window,
			formatIn(HISTORY.units),
			{
				complete: WEEK_LOAD.map(() => 18000),
				soFar: 3600,
				previous: 72000
			}
		);
		const { list } = homeData({ overview: o, weight: null, review: null });
		// 5 h a week now, 5 h a week then: no change, though the total grew from 20 h to 60 h.
		expect(list.rows.find((r) => r.key === 'load')).toMatchObject({
			value: `5${N}h a week`,
			change: 'steady'
		});
	});

	it('shows Consistency’s change as the verdict word, and says the same word in its label', () => {
		const o = overviewOf(HISTORY);
		o.kpis = o.kpis.map((k) =>
			k.metric === 'adherence'
				? {
						...k,
						comparison: kpi(
							'adherence',
							{ value: k.value, weeks: o.window.weeks },
							{ value: (k.value ?? 0) - 5, weeks: o.window.previous },
							formatIn(HISTORY.units)
						)
					}
				: k
		);
		const { list } = homeData({ overview: o, weight: null, review: null });
		expect(list.rows.find((r) => r.key === 'consistency')).toMatchObject({
			value: '46 of 48',
			change: 'up',
			label: 'Consistency, 46 of 48 sessions done, up'
		});
	});

	it('shows Muay Thai’s change as the verdict word, and says the same word in its label', () => {
		const o = overviewOf(HISTORY);
		o.general.figures.muay_thai_load = generalOf(
			'muay_thai_load',
			o.window,
			formatIn(HISTORY.units),
			{ complete: WEEK_LOAD.map(() => 300), soFar: 300, previous: 3000 }
		);
		const { list } = homeData({ overview: o, weight: null, review: null });
		expect(list.rows.find((r) => r.key === 'muay-thai')).toMatchObject({
			value: '0.2 a week',
			change: 'steady',
			label: 'Muay Thai, 0.2 classes a week, steady'
		});
	});

	it('names what Muay Thai counts in its label, classes a week, one class singular (R15)', () => {
		const muayThai = (sessions: number) => {
			const o = overviewOf({ ...HISTORY, muayThai: { sessions, minutes: sessions * 90 } });
			o.general.figures.muay_thai_load = generalOf(
				'muay_thai_load',
				o.window,
				formatIn(HISTORY.units),
				{ complete: WEEK_LOAD.map(() => 300), soFar: 300, previous: 3000 }
			);
			return homeData({ overview: o, weight: null, review: null }).list.rows.find(
				(r) => r.key === 'muay-thai'
			);
		};
		// 18 classes over the period's 12 weeks.
		expect(muayThai(18)).toMatchObject({
			value: '1.5 a week',
			label: 'Muay Thai, 1.5 classes a week, steady'
		});
		expect(muayThai(12)).toMatchObject({
			value: '1 a week',
			label: 'Muay Thai, 1 class a week, steady'
		});
	});

	it('says the Recovery row’s verdict in lower case mid-name (R15)', () => {
		const recovery = home(HISTORY).list.rows.find((r) => r.key === 'recovery')!;
		expect(recovery).toMatchObject({ value: 'Better', label: 'Recovery, better' });
	});

	it('says the Strength row has no max yet when the period had lifting but no lift to judge (R8)', () => {
		const tonnage = { complete: WEEK_LOAD, soFar: null, previous: null };
		const { list } = home({ ...HISTORY, lifts: [], tonnage });
		expect(list.rows.find((r) => r.key === 'strength')).toMatchObject({
			value: 'No max yet',
			change: null,
			label: 'Strength, no estimated max yet in these weeks'
		});
	});

	it('says none in these weeks when the period had no lifting, though a set was logged before it (R8)', () => {
		// The row shows once a strength set was ever logged (prs ready); this period lifted nothing.
		const { list } = home({ ...HISTORY, lifts: [] });
		expect(list.rows.find((r) => r.key === 'strength')).toMatchObject({
			value: 'None in these weeks',
			change: null,
			label: 'Strength, none in these weeks'
		});
	});

	it('counts Muay Thai classes over the period when the weekly figure rounds to zero', () => {
		const { list } = home({ ...HISTORY, period: '26w', muayThai: { sessions: 1, minutes: 60 } });
		expect(list.rows.find((r) => r.key === 'muay-thai')).toMatchObject({
			value: '1 class',
			label: 'Muay Thai, 1 class, too soon'
		});
		const year = home({ ...HISTORY, period: '52w', muayThai: { sessions: 2, minutes: 120 } });
		expect(year.list.rows.find((r) => r.key === 'muay-thai')!.value).toBe('2 classes');
		// Two classes in 26 weeks is 0.1 a week, which does not round to nothing: the weekly figure stays.
		const half = home({ ...HISTORY, period: '26w', muayThai: { sessions: 2, minutes: 120 } });
		expect(half.list.rows.find((r) => r.key === 'muay-thai')!.value).toBe('0.1 a week');
	});
});

describe('the subline on desktop', () => {
	it('says what has slipped, across the four verdicts', () => {
		expect(home(NOTHING).list.subline).toBe('Too soon to tell');
	});
});

describe('every list the home draws keeps its keys apart (each_key_duplicate)', () => {
	// What a keyed {#each} would key on, per list, for each scenario the home is built from: a
	// repeated key throws at hydration, which the server's render never shows.
	const scenarios: [string, ReturnType<typeof home>][] = [
		['history', home(HISTORY)],
		['history at 4 weeks', home({ ...HISTORY, period: '4w' })],
		['history in lb and mi', home({ ...HISTORY, units: { weight: 'lb', distance: 'mi' } })],
		['the first week', home(FIRST_WEEK)],
		['a new owner', home({ ...NOTHING, readySections: { prs: true }, timelineOn: '2026-11-04' })],
		['an empty period', home({ ...NOTHING, period: '4w', readySections: { prs: true } })],
		['runs only', home(RUNS_ONLY)]
	];
	const repeated = (keys: string[]) => keys.filter((key, i) => keys.indexOf(key) !== i);

	it.each(scenarios)('%s: the How items’ terms are unique', (_, { screen }) => {
		expect(repeated(screen.how.method.map((m) => m.term))).toEqual([]);
	});

	it('names the KPI’s load apart from Paper’s Training load item (R1)', () => {
		const terms = home(HISTORY).screen.how.method.map((m) => m.term);
		expect(terms.filter((t) => t === 'Training load')).toHaveLength(1);
		expect(terms).toContain('Training load in AU');
	});

	it.each(scenarios)('%s: every other list’s keys are unique', (_, { screen, list }) => {
		expect(repeated(list.rows.map((r) => r.key)), 'the views').toEqual([]);
		expect(repeated(screen.how.figures.map((f) => f.key)), 'How’s figures').toEqual([]);
		expect(repeated(screen.how.lines.map((l) => l.text)), 'How’s lines').toEqual([]);
		expect(repeated(screen.how.twins.map((t) => t.title)), 'the twins').toEqual([]);
		expect(repeated(screen.recent.map((r) => r.key)), 'the recent rows').toEqual([]);
		expect(repeated((screen.state?.rows ?? []).map((r) => r.key)), 'the state’s rows').toEqual([]);
		// ChartTable keys its rows and its columns by their labels.
		for (const twin of screen.how.twins) {
			expect(repeated(twin.table.rows.map((r) => r.label)), `${twin.title}: rows`).toEqual([]);
			expect(repeated(twin.table.columns.map((c) => c.label)), `${twin.title}: columns`).toEqual(
				[]
			);
		}
	});
});

describe('a row that links names itself first (WCAG 2.5.3, label in name)', () => {
	// FigureRows hides a link's value and change from assistive technology, since its label says
	// them in words: the name it shows must then start the label, or a speech user's "Running"
	// matches nothing (axe's label-content-name-mismatch).
	const lifted = { complete: WEEK_LOAD, soFar: null, previous: null };
	const scenarios: [string, ReturnType<typeof home>][] = [
		['history', home(HISTORY)],
		['history at 4 weeks', home({ ...HISTORY, period: '4w' })],
		['history in lb and mi', home({ ...HISTORY, units: { weight: 'lb', distance: 'mi' } })],
		['Muay Thai a week', home({ ...HISTORY, muayThai: { sessions: 18, minutes: 1620 } })],
		['no lift to judge', home({ ...HISTORY, lifts: [], tonnage: lifted })],
		['runs only', home(RUNS_ONLY)]
	];

	it.each(scenarios)('%s: every linked row’s label starts with its name', (_, { list }) => {
		const linked = list.rows.filter((row) => row.href !== null);
		expect(linked.length).toBeGreaterThan(0);
		for (const row of linked) expect(row.label, row.key).toMatch(new RegExp(`^${row.name}\\b`));
	});
});
