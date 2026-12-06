/**
 * One lift's screen and sub-screens, worded (spec v2/15 9, 10 and 15.2): the sentence, the chart,
 * the rows, How it's worked out, the best set of each week, all records and the recent sessions,
 * built on the server from the exercise service's figures (getExerciseAnalytics), which stay the
 * source of every number. Pure and server-only: nothing here computes a metric, it words one. Its
 * words are its own (liftStatement, liftLeadLine), over progress-words.ts's, so it shares no file
 * with the views' pages.
 *
 * - The chart is drawn from two complete weekly estimates, as the Strength view takes them; the
 *   sentence is Strength's one-lift sentence (liftLead), its change the chart's own, so the lift's
 *   page and Strength's row never say two numbers.
 * - A lift in the period with fewer is `new` (its trend has too little data: it waits), `thin` (the
 *   trend already has a verdict, as the 4-week period reads 12 weeks, but the period holds too few
 *   estimates to draw) or `empty` (nothing in these weeks, though earlier sessions are still
 *   there); a lift with no estimated max (done without a load, or measured in time or distance)
 *   has none at all (`no_estimate`). A wait line only ever counts the trend's own weeks.
 * - The shape is lift-screen.ts's: what a state says belongs to that state alone.
 */
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { TREND_MIN_POINTS, type TrendResult } from '#lib/domain/analytics/trend.ts';
import { addDays, mondayOf, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import {
	MOVEMENT_PATTERN_LABEL,
	MUSCLE_LABEL,
	type Measure
} from '#lib/domain/training/vocabulary.ts';
import { cleanFloat, convertWeight, roundEstimate } from '#lib/domain/units.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import { prKinds } from '#lib/domain/workout/logging.ts';
import type {
	ExerciseAnalytics,
	ExercisePr,
	RecentSession
} from '#lib/server/services/analytics/exercise.ts';
import { formatIn, weight } from '#lib/server/services/analytics/format.ts';
import type { Figure } from '#lib/server/services/analytics/strength.ts';
import type { Tile, VerdictWindow } from '#lib/ui/analytics/words.ts';
import { lineTable, type LineChartData, type LinePoint } from '#lib/ui/charts/line-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { shortDate } from '#lib/ui/program/words.ts';
import { PERIOD_WORDS } from '../../params.ts';
import {
	bare,
	countWords,
	dayMonth,
	inSentence,
	liftEnds,
	liftLead,
	longerPeriod,
	lookBackLabel,
	monthOf,
	slotWords,
	tileVerdictOf,
	weightText
} from '../../progress-words.ts';
import type { FigureRow, ProgressScreen, ScreenChart, Twin } from '../../screen.ts';
import {
	ESTIMATED_MAX,
	plainLine,
	row,
	spansYears,
	tileRow,
	UP_LEVEL_DOWN,
	verdictWindowOf
} from '../../screens/parts.ts';
import type {
	LiftMain,
	LiftNumbers,
	LiftRecords,
	LiftScreen,
	LiftSessions,
	LiftState
} from './lift-screen.ts';

/** At most this many primary muscles name the lift in How's tags line. */
const MUSCLE_TAGS = 2;

/** A complete week's (or month's) estimate as the chart draws it, in the owner's unit. */
interface Estimate {
	at: IsoDate;
	/** In the owner's unit, an estimate's own rounding (0.5 kg, 1 lb): what the chart plots. */
	value: number;
	/** '102.5 kg', as the service shows it. */
	text: string;
}

/** A set as the best-set rules compare it: its load in kg (null without one), its reps and its words. */
interface Lifted {
	kg: number | null;
	reps: number | null;
	text: string;
}

/** '102.5 kg × 5'; reps alone without a load: '12 reps'. */
function setText(
	kg: number | null,
	reps: number | null,
	units: ExerciseAnalytics['units']
): string {
	if (kg === null) return `${reps ?? 0} reps`;
	return `${weight(kg, units).text}${reps === null ? '' : ` × ${reps}`}`;
}

/** The heavier of the sets, by load then reps (a set with a load beats one without); the first on a tie. */
export function heaviest<T extends Pick<Lifted, 'kg' | 'reps'>>(sets: readonly T[]): T | null {
	return sets.reduce<T | null>(
		(best, set) =>
			best === null ||
			(set.kg ?? -1) - (best.kg ?? -1) > 0 ||
			((set.kg ?? -1) === (best.kg ?? -1) && (set.reps ?? 0) > (best.reps ?? 0))
				? set
				: best,
		null
	);
}

// ---- The estimates, the state and the sentence (9.2) ----------------------------------------

/** The period's complete estimates, oldest first (Strength's `lift.done`), in the owner's unit. */
export function estimatesOf(a: ExerciseAnalytics): Estimate[] {
	const unit = a.units.weight;
	return a.e1rm.series.flatMap((point) =>
		point.inProgress || point.value === null
			? []
			: [
					{
						at: point.at,
						value: roundEstimate(convertWeight(point.value, 'kg', unit), unit),
						text: point.text ?? weight(point.value, a.units).text
					}
				]
	);
}

/** The first day the period's own figures read: its first complete week, else this week's Monday. */
const periodStart = (a: ExerciseAnalytics): IsoDate =>
	a.window.weeks?.from ?? a.window.inProgress.weekStart;

/** Whether the lift has a session before the period's weeks (among its recent ones). */
const hasEarlier = (a: ExerciseAnalytics): boolean =>
	a.recent.some((session) => session.on < periodStart(a));

/**
 * Which state the lift is in (9.2). A lift that cannot give an estimate (no load: a pull-up, a
 * plank; or not measured in reps: a carry) is `no_estimate`. With two complete estimates it is
 * `ready`. With fewer, `empty` when the period holds none of its sessions though earlier ones exist
 * (the sentence says there is none in the period, so it must be true), else `new` when the trend
 * itself has too little data and `thin` when it already has a verdict (it reads more weeks than
 * the period at 4 weeks), so a wait line is never said beside a verdict. 'Everything' has no
 * earlier, so it is never `empty`.
 */
export function liftState(a: ExerciseAnalytics): LiftState {
	if (!prKinds(a.exercise).includes('e1rm')) return 'no_estimate';
	if (estimatesOf(a).length >= 2) return 'ready';
	if (a.window.period !== 'all' && a.topSets.sessions.length === 0 && hasEarlier(a)) return 'empty';
	return a.e1rm.trend.result.verdict === 'insufficient_data' ? 'new' : 'thin';
}

/** What liftStatement reads of a lift. */
export interface Said {
	name: string;
	trend: TrendResult;
	/** The weeks the verdict reads when they are not the period's (liftLead's `window`). */
	window: VerdictWindow;
	/** The period's complete estimates, oldest first. */
	done: readonly Estimate[];
	/** The latest estimate's words when there is none complete ('102.5 kg'); null for none. */
	latest: string | null;
	unit: string;
	/** Whether the chart is drawn: two complete estimates. */
	chart: boolean;
}

/**
 * The sentence (9.2): Strength's one-lift sentence (liftLead), with the chart's change when the
 * trend reads the period's own weeks, and ' and still climbing' (Paper) for a real improvement
 * whose last complete estimate is the highest of them. Not enough data says how many weeks more.
 */
export function liftStatement({ name, trend, window, done, latest, unit, chart }: Said): string {
	const first = done[0];
	const last = done.at(-1);
	const change = first && last && done.length >= 2 ? cleanFloat(last.value - first.value, 2) : null;
	const delta =
		change === null || !window.sameAsPeriod
			? null
			: { value: change, text: weightText(Math.abs(change), unit) };
	const at = last?.text ?? latest ?? '';
	// Held at a level or climbing with nothing to say the level of: say what is missing instead.
	if (trend.verdict !== 'insufficient_data' && at === '')
		return `Not enough data yet for your ${inSentence(name)}`;
	const sentence = liftLead(name, trend, { delta, last: at }, window);
	const climbing =
		chart &&
		trend.verdict === 'real_trend' &&
		trend.direction === 'up' &&
		trend.good === true &&
		last !== undefined &&
		done.every((estimate) => estimate.value <= last.value);
	return climbing ? `${sentence} and still climbing` : sentence;
}

/**
 * The line under a sentence (9.2): a new lift's wait ('I wait for six weeks of a lift before I say
 * which way it is going. So far you have two.', or 'You haven’t done it yet.' with no session at
 * all), an empty period's 'Your earlier sessions are still here.', and nothing for the others.
 */
export function liftLeadLine(input: {
	state: LiftState;
	/** The weeks of data the trend has (its points), the count its sentence's 'more weeks' leaves. */
	weeks: number;
	/** Whether the lift has any session at all. */
	started: boolean;
	/** What a verdict needs: the trend's own `required.points`. */
	required: number;
}): string | null {
	const { state, weeks, started, required } = input;
	if (state === 'empty') return 'Your earlier sessions are still here.';
	if (state !== 'new') return null;
	if (weeks === 0 && !started) return 'You haven’t done it yet.';
	const so = weeks === 0 ? 'none' : countWords(weeks);
	return `I wait for ${countWords(required)} weeks of a lift before I say which way it is going. So far you have ${so}.`;
}

// ---- The main screen's rows (9.1) -----------------------------------------------------------

/**
 * Best set: the period's heaviest top set (kg, then reps; the week in progress counts), or, for a
 * lift with no session before the period that is `new`, or an `empty` one, 'Best set so far': the
 * heaviest working set of its recent sessions. A `new` lift with earlier sessions says its
 * period's, since 'so far' over its latest five could name a set well below its best. Null without
 * one, and for a lift not measured in reps, whose sets have no reps to say.
 */
export function bestSet(a: ExerciseAnalytics, state: LiftState): FigureRow | null {
	if (a.exercise.measure !== 'reps') return null;
	const so = state === 'empty' || (state === 'new' && !hasEarlier(a));
	const sets: Lifted[] = so
		? a.recent.flatMap((session) =>
				session.sets
					.filter((set) => !set.isWarmup && !set.isSkipped)
					.map((set) => ({
						kg: set.weightKg,
						reps: set.reps,
						text: setText(set.weightKg, set.reps, a.units)
					}))
			)
		: a.topSets.sessions;
	const best = heaviest(sets);
	if (best === null) return null;
	const name = so ? 'Best set so far' : 'Best set';
	return row({
		key: 'best-set',
		testid: 'best-set',
		name,
		value: best.text,
		label: `${name}, ${best.text}`,
		dataValue: best.kg,
		...(best.reps === null ? {} : { data: { reps: String(best.reps) } })
	});
}

/** The rows of the main screen (9.1): Best set, Estimated max, Last lifted; one with no value is left out. */
function mainRows(a: ExerciseAnalytics, state: LiftState): FigureRow[] {
	const rows: FigureRow[] = [];
	const best = bestSet(a, state);
	if (best) rows.push(best);
	const estimated = a.e1rm.value;
	if ((state === 'ready' || state === 'thin') && estimated)
		rows.push(
			row({
				key: 'e1rm',
				testid: 'exercise-e1rm',
				name: 'Estimated max',
				value: estimated.text,
				label: `Estimated max, ${estimated.text}`,
				dataValue: estimated.value
			})
		);
	const last = a.recent[0];
	if (last)
		rows.push(
			row({
				key: 'last-lifted',
				testid: 'last-lifted',
				name: 'Last lifted',
				value: shortDate(last.on),
				label: `Last lifted, ${shortDate(last.on)}`
			})
		);
	return rows;
}

// ---- The chart and its twin ----------------------------------------------------------------

/** The e1RM line as the table twin keeps it: the estimates, and the profile's maxes dated in a shown slot. */
function e1rmData(a: ExerciseAnalytics): LineChartData {
	const unit = a.units.weight;
	const { bucket } = a.window;
	/** An estimate to 0.5 kg or 1 lb; a measured max as it was lifted, to 0.1. */
	const display = (kg: number, kind: LinePoint['kind']) =>
		kind === 'estimated'
			? roundEstimate(convertWeight(kg, 'kg', unit), unit)
			: cleanFloat(convertWeight(kg, 'kg', unit), 1);
	const point = (kg: number, kind: LinePoint['kind']): LinePoint => ({
		value: display(kg, kind),
		text: (cleanFloat(display(kg, kind), 1) + 0).toLocaleString('en-US', {
			maximumFractionDigits: 1
		}),
		kind
	});
	const series = a.e1rm.series;
	// A complete slot is its week's Monday, or its month; a day falls in the month of its week's
	// Thursday (byMonth's rule, as weekTopSets), and the week in progress is a slot of its own.
	const nowIndex = series.findIndex((p) => p.inProgress);
	const slotIndex = new Map(
		series.flatMap((p, i) =>
			p.inProgress ? [] : [[bucket === 'month' ? p.at.slice(0, 7) : p.at, i] as [string, number]]
		)
	);
	const slotOf = (day: IsoDate) =>
		bucket === 'month' ? addDays(mondayOf(day), 3).slice(0, 7) : mondayOf(day);
	const indexOf = (day: IsoDate) =>
		nowIndex >= 0 && mondayOf(day) === series[nowIndex]!.at ? nowIndex : slotIndex.get(slotOf(day));
	const maxes = series.map<LinePoint | null>(() => null);
	for (const marker of a.e1rm.markers) {
		const i = marker.on === null ? undefined : indexOf(marker.on);
		if (i === undefined || (maxes[i] && maxes[i].value >= display(marker.kg, marker.kind)))
			continue;
		maxes[i] = point(marker.kg, marker.kind);
	}
	return {
		title: `${a.exercise.name} · estimated 1RM`,
		unit,
		slots: series.map((p) => slotWords(p.at, bucket, p.inProgress)),
		series: [
			{
				key: 'e1rm',
				label: 'Estimated 1RM',
				token: SERIES_TOKEN.strength,
				points: series.map((p) => (p.value === null ? null : point(p.value, 'estimated')))
			},
			...(maxes.some(Boolean)
				? [{ key: 'profile', label: 'Profile 1RM', token: '--chart-muted' as const, points: maxes }]
				: [])
		]
	};
}

/** The plain chart (9.2): the estimates' complete weeks as one line, its ends in words. */
function chartOf(a: ExerciseAnalytics, done: readonly Estimate[]): ScreenChart {
	const { name } = a.exercise;
	const data = e1rmData(a);
	const ends = liftEnds(done[0]!, done.at(-1)!.text, spansYears(a.window));
	return {
		body: 'line',
		title: `${name}, estimated max`,
		summary: METRICS.e1rm.method,
		from: ends.from,
		to: ends.to,
		data: plainLine({ ...data, series: data.series.slice(0, 1) })
	};
}

/** The estimated max as a table, with its Estimated 1RM and Profile 1RM columns; null without an estimate. */
function twinOf(a: ExerciseAnalytics): Twin | null {
	if (!a.e1rm.series.some((p) => p.value !== null)) return null;
	const data = e1rmData(a);
	return {
		testid: 'chart-e1rm',
		title: data.title,
		label: `${data.title}, as numbers`,
		table: lineTable(data, a.window.bucket === 'month' ? 'Month' : 'Week')
	};
}

// ---- Week by week (10.2) ---------------------------------------------------------------------

/**
 * The period's slots newest first, each the heaviest top set of its week (its month, by month)
 * or a quiet line saying there was none; the week in progress is 'This week', strong. Every row is
 * a `top-set` with its week (the Monday, or the month's first day) and, with a set, its load and
 * reps.
 */
export function weekTopSets(a: ExerciseAnalytics): FigureRow[] {
	const { bucket } = a.window;
	const name = a.exercise.name;
	const withYear = spansYears(a.window);
	const inReps = a.exercise.measure === 'reps';
	/** The slot a day's top set falls in: its Monday, or by month the month of that week's Thursday. */
	const slotOf = (on: IsoDate) =>
		bucket === 'month' ? addDays(mondayOf(on), 3).slice(0, 7) : mondayOf(on);
	return a.e1rm.series
		.map((slot) => {
			const tops = a.topSets.sessions.filter((top) =>
				slot.inProgress
					? top.inProgress && mondayOf(top.on) === slot.at
					: !top.inProgress &&
						slotOf(top.on) === (bucket === 'month' ? slot.at.slice(0, 7) : slot.at)
			);
			const best = heaviest(tops);
			const reps = best?.reps ?? null;
			// A lift not measured in reps has none to say: its load, or only that it was done.
			const said = best && (inReps || best.kg !== null ? best.text : 'Done');
			const title = slot.inProgress
				? 'This week'
				: bucket === 'month'
					? monthOf(slot.at, withYear)
					: `${dayMonth(slot.at)}${withYear ? ` ${slot.at.slice(0, 4)}` : ''}`;
			const none = `No ${inSentence(name)} this ${slot.inProgress ? 'week' : bucket}`;
			return row({
				key: `week-${slot.at}`,
				testid: 'top-set',
				name: title,
				value: said ?? none,
				label: `${title}, ${said ?? none}`,
				dataValue: best?.kg ?? null,
				data: { week: slot.at, ...(reps === null ? {} : { reps: String(reps) }) },
				...(best ? {} : { valueTone: 'quiet' as const }),
				...(slot.inProgress ? { strong: true } : {})
			});
		})
		.toReversed();
}

// ---- Records (10.3) -------------------------------------------------------------------------

/**
 * A record's day as the date column says it: '2 Nov', or its weekday ('Monday') this week. Records
 * are every workout's, so a day in another year than today's names it ('2 Nov 2025').
 */
const recordDay = (on: IsoDate, today: IsoDate) =>
	on >= mondayOf(today)
		? WEEKDAY_INFO[weekdayOf(on)].label
		: `${dayMonth(on, true)}${on.slice(0, 4) === today.slice(0, 4) ? '' : ` ${on.slice(0, 4)}`}`;

/**
 * The heaviest load for each rep count that has one, in rep order; the newest record's row is
 * strong (the lowest rep count when several are as new). Rep counts never lifted are not listed.
 */
export function recordRows(a: ExerciseAnalytics, today: IsoDate): FigureRow[] {
	const held = a.repMaxes.flatMap((max) =>
		max.record ? [{ reps: max.reps, record: max.record }] : []
	);
	const newest = held.reduce<(typeof held)[number] | null>(
		(top, max) => (top === null || max.record.on > top.record.on ? max : top),
		null
	);
	return held.map(({ reps, record }) => {
		const name = `${reps} ${reps === 1 ? 'rep' : 'reps'}`;
		const on = recordDay(record.on, today);
		return row({
			key: `rep-max-${reps}`,
			testid: 'rep-max',
			name,
			value: record.text,
			change: on,
			label: `${name}, ${record.text}, ${on}`,
			dataValue: record.value,
			data: { reps: String(reps) },
			...(newest?.reps === reps ? { strong: true } : {})
		});
	});
}

/** A PR kind in the order a session breaks them (prTimeline's bests), the order ties are listed in. */
const KIND_ORDER: Readonly<Record<ExercisePr['kind'], number>> = {
	e1rm: 0,
	rep_max: 1,
	most_reps: 2,
	volume: 3
};

/** What a PR says after its day (10.3): '102.5 kg × 5, was 100', 'Estimated max 110 kg, was 107.5'. */
function brokenWords(pr: ExercisePr): { value: string; testid: string } {
	switch (pr.kind) {
		case 'rep_max':
			return {
				value: `${pr.text} × ${pr.reps ?? 0}, was ${bare(pr.previousText)}`,
				testid: 'pr-rep-max'
			};
		case 'e1rm':
			return {
				value: `Estimated max ${pr.text}, was ${bare(pr.previousText)}`,
				testid: 'pr-e1rm'
			};
		case 'volume':
			return {
				value: `Session volume ${pr.text}, was ${bare(pr.previousText)}`,
				testid: 'pr-volume'
			};
		case 'most_reps':
			return { value: `${pr.text}, was ${pr.previous.value}`, testid: 'pr-most-reps' };
	}
}

/**
 * Every record the lift has broken, newest first (a session's last-listed first), one row each:
 * its day, then what was set and the record it beat, bare of its unit ('was 100'). An estimate
 * says so in its accessible name.
 */
export function brokenRows(a: ExerciseAnalytics): FigureRow[] {
	const year = a.window.inProgress.through.slice(0, 4);
	const all = [...a.prs.e1rm, ...a.prs.repMax, ...a.prs.mostReps, ...a.prs.volume]
		.map((pr, i) => ({ pr, i }))
		.sort((x, y) =>
			x.pr.on === y.pr.on
				? KIND_ORDER[x.pr.kind] - KIND_ORDER[y.pr.kind] || x.i - y.i
				: x.pr.on < y.pr.on
					? -1
					: 1
		)
		.toReversed();
	return all.map(({ pr }, i) => {
		const { value, testid } = brokenWords(pr);
		// As a record's day: another year than today's is named ('Mon 3 Nov 2025').
		const day = `${shortDate(pr.on)}${pr.on.slice(0, 4) === year ? '' : ` ${pr.on.slice(0, 4)}`}`;
		return row({
			key: `pr-${pr.kind}-${pr.workoutId}-${i}`,
			testid,
			name: day,
			value,
			valueTone: 'note',
			label: `${day}, ${value}${pr.estimated ? ', estimated' : ''}`,
			dataValue: pr.value
		});
	});
}

/** What the records page says it lists, by the records the lift can hold (its load type's PR kinds). */
function recordsLead(exercise: ExerciseAnalytics['exercise']): string {
	const name = inSentence(exercise.name);
	const kinds = prKinds(exercise);
	if (kinds.includes('rep_max')) return `Your heaviest ${name} by reps`;
	if (kinds.includes('most_reps')) return `Your most ${name} reps in a set`;
	return `Your ${name} records`;
}

function recordsOf(a: ExerciseAnalytics, today: IsoDate): LiftRecords {
	const lead = recordsLead(a.exercise);
	const repMaxes = recordRows(a, today);
	const broken = brokenRows(a);
	if (repMaxes.length + broken.length > 0) return { kind: 'some', lead, repMaxes, broken };
	// A lift whose load type and measure hold no record kind never gets one: say so, not 'yet'.
	const line =
		prKinds(a.exercise).length === 0
			? `The ${inSentence(a.exercise.name)} keeps no records.`
			: 'No record set yet. Each one shows here with its date.';
	return { kind: 'none', lead, line };
}

// ---- Sessions (10.4) -------------------------------------------------------------------------

/** '4 sets · best 102.5 kg × 5': a session's working sets and the heaviest of them. */
function sessionSummary(
	session: RecentSession,
	units: ExerciseAnalytics['units'],
	measure: Measure
): string {
	const working = session.sets.filter((set) => !set.isWarmup && !set.isSkipped);
	const top = heaviest(working.map((set) => ({ kg: set.weightKg, reps: set.reps })));
	const sets = `${working.length} ${working.length === 1 ? 'set' : 'sets'}`;
	// A lift not measured in reps has none: its best is its load, said only when there is one.
	return top && (measure === 'reps' || top.kg !== null)
		? `${sets} · best ${setText(top.kg, top.reps, units)}`
		: sets;
}

function sessionsOf(a: ExerciseAnalytics): LiftSessions {
	if (a.recent.length === 0) return { kind: 'none', line: 'No session with this lift yet.' };
	const name = inSentence(a.exercise.name);
	const n = a.recent.length;
	return {
		kind: 'some',
		lead: n === 1 ? `Your last ${name} session` : `Your last ${countWords(n)} ${name} sessions`,
		rows: a.recent.map((session) => ({
			// The workout's client id: what History's link names it by. `workoutId` is the row's own and
			// opens 'Nothing here'.
			id: session.clientId,
			title: shortDate(session.on),
			on: session.on,
			summary: sessionSummary(session, a.units, a.exercise.measure)
		}))
	};
}

// ---- How it's worked out (10.1) -------------------------------------------------------------

/** A figure as a tile reads it: its value, change on the previous period and verdict. */
function tileOf(a: ExerciseAnalytics, figure: Figure, label: string): Tile {
	const format = formatIn(a.units);
	const metric = METRICS[figure.metric];
	const { delta, change } = figure.comparison;
	const { previous } = a.window;
	const signed = (value: number) =>
		`${value > 0 ? '+' : value < 0 ? '−' : ''}${format(metric, Math.abs(value), 'delta')}`;
	return {
		label,
		value: figure.value?.text ?? null,
		canonical: figure.value?.value ?? null,
		kind: figure.kind,
		delta:
			delta !== null && change !== null && previous
				? {
						value: delta,
						text: signed(delta),
						change,
						against: `the ${previous.count} weeks before`
					}
				: null,
		verdict: tileVerdictOf(figure.trend.result, a.window.bucket === 'month' ? 'months' : 'weeks'),
		window: verdictWindowOf(a.trendWindow)
	};
}

function howOf(a: ExerciseAnalytics, gives: boolean): ProgressScreen['how'] {
	const { exercise } = a;
	const e1rm = tileOf(a, a.e1rm, 'Estimated max');
	const rpe = tileOf(a, a.rpeDeviation, 'RPE against target');
	const method = [
		...(gives ? [ESTIMATED_MAX, UP_LEVEL_DOWN] : []),
		// A lift not measured in reps shows no best set (9.1), so How does not explain one.
		...(exercise.measure === 'reps' ? [{ term: 'Best set', text: METRICS.top_set.method }] : []),
		{ term: METRICS.rpe_deviation.label, text: METRICS.rpe_deviation.method }
	];
	const figures: FigureRow[] = [
		...(gives ? [tileRow(e1rm, 'e1rm', 'figure-e1rm')] : []),
		tileRow(rpe, 'rpe', 'exercise-rpe'),
		...a.e1rm.markers.map((marker, i) =>
			row({
				key: `max-${i}`,
				testid: 'max-marker',
				name: marker.label,
				value: marker.text,
				label: `${marker.label}, ${marker.text}`,
				dataValue: marker.kg,
				data: { kind: marker.kind },
				...(marker.on === null ? {} : { notes: [{ text: shortDate(marker.on) }] })
			})
		)
	];
	const context = [
		PERIOD_WORDS[a.window.period].line,
		gives && e1rm.delta ? `Compared with ${e1rm.delta.against}` : null,
		gives ? 'Estimated from your sets' : null,
		a.trendWindow.sameAsPeriod ? null : a.trendWindow.label
	]
		.filter((part) => part !== null)
		.join(' · ');
	const tags = [
		MOVEMENT_PATTERN_LABEL[exercise.pattern],
		...exercise.primaryMuscles.slice(0, MUSCLE_TAGS).map((m) => MUSCLE_LABEL[m]),
		...(exercise.custom ? ['Your exercise'] : []),
		...(exercise.retired ? ['Retired'] : [])
	];
	return {
		method,
		figures,
		lines: [
			{ text: context, testid: 'exercise-context' },
			...(gives && METRICS.e1rm.caveat ? [{ text: METRICS.e1rm.caveat }] : []),
			{ text: tags.join(' · '), testid: 'exercise-tags' }
		],
		twins: []
	};
}

// ---- The screen ---------------------------------------------------------------------------

/** The next longer period's way back (9.2), for a lift whose period holds none of its sessions. */
function longerOf(period: Period): { label: string; period: Period } {
	// An empty lift is never at 'all' (liftState), so there is a longer period.
	const next = longerPeriod(period) ?? 'all';
	return { label: lookBackLabel(next), period: next };
}

/** Why a lift has no estimated max, in the statement's words: its measure, else that it has no load. */
const NO_ESTIMATE_WHY: Readonly<Record<Measure, string>> = {
	reps: 'it’s done without a load',
	time: 'it’s measured in time, not reps',
	distance: 'it’s measured in distance, not reps'
};

/**
 * What a `new` lift's trend has and requires, in weekly points: the counts of the sentence's 'Four
 * more weeks' and of the wait line's 'So far you have two', so the two always add up to what a
 * verdict needs (at 4 weeks the trend reads 12, and by month it counts weeks, where the period's
 * estimates would be counted in months). Only a `new` lift calls it, whose trend always has too
 * little data; the judged branch only keeps the function total.
 */
function waitOf(trend: TrendResult): { have: number; required: number } {
	return trend.verdict === 'insufficient_data'
		? { have: trend.required.points - trend.needs.points, required: trend.required.points }
		: { have: trend.n, required: TREND_MIN_POINTS };
}

/**
 * A `new` lift's trend as the screen counts it. The exercise service feeds the e1RM trend no points
 * until two sessions fall in its weeks (`METRICS.e1rm.minData`), so a lift's first complete week
 * arrives as a trend of none (n 0, six more needed). Then every estimate the lift has is in the
 * period, so the period's complete estimates are what it has, and the sentence's 'N more weeks'
 * is counted from the same number as the wait line's 'So far you have M'.
 */
function countedOf(trend: TrendResult, done: readonly Estimate[]): TrendResult {
	if (trend.verdict !== 'insufficient_data' || trend.n > 0 || done.length === 0) return trend;
	const have = done.length;
	return {
		...trend,
		n: have,
		needs: { ...trend.needs, points: Math.max(0, trend.required.points - have) }
	};
}

/** The main screen by state (9.2). */
function mainOf(a: ExerciseAnalytics, state: LiftState, done: readonly Estimate[]): LiftMain {
	const { name } = a.exercise;
	const trend = state === 'new' ? countedOf(a.e1rm.trend.result, done) : a.e1rm.trend.result;
	const rows = mainRows(a, state);
	if (state === 'no_estimate')
		return {
			state,
			statement: `No estimate for the ${inSentence(name)}: ${NO_ESTIMATE_WHY[a.exercise.measure]}`,
			lead: null,
			longer: null,
			chart: null,
			rows
		};
	if (state === 'empty')
		return {
			state,
			statement: `No ${inSentence(name)} in the ${PERIOD_WORDS[a.window.period].line.toLowerCase()}`,
			lead: liftLeadLine({ state, weeks: 0, started: true, required: TREND_MIN_POINTS })!,
			longer: longerOf(a.window.period),
			chart: null,
			rows
		};
	const newest = a.e1rm.series.findLast((point) => point.value !== null)?.text ?? null;
	const statement = liftStatement({
		name,
		trend,
		window: verdictWindowOf(a.trendWindow),
		done,
		latest: a.e1rm.value?.text ?? newest,
		unit: a.units.weight,
		chart: state === 'ready'
	});
	if (state === 'ready')
		return { state, statement, lead: null, longer: null, chart: chartOf(a, done), rows };
	if (state === 'thin') return { state, statement, lead: null, longer: null, chart: null, rows };
	const { have, required } = waitOf(trend);
	const lead = liftLeadLine({
		state,
		weeks: have,
		started: a.recent.length > 0 || a.topSets.sessions.length > 0,
		required
	})!;
	return { state, statement, lead, longer: null, chart: null, rows };
}

/**
 * One lift's screen and sub-screens from the exercise service's figures, on the owner's `today`
 * (a record this week is said by its weekday).
 */
export function liftScreen(a: ExerciseAnalytics, today: IsoDate): LiftScreen {
	const state = liftState(a);
	const done = estimatesOf(a);
	const { bucket } = a.window;
	const numbers: LiftNumbers = {
		title: bucket === 'month' ? 'Month by month' : 'Week by week',
		lead:
			a.exercise.measure === 'reps'
				? `Your best ${inSentence(a.exercise.name)} set each ${bucket}`
				: `Your ${inSentence(a.exercise.name)} each ${bucket}`,
		rows: weekTopSets(a),
		twin: twinOf(a)
	};
	return {
		...mainOf(a, state, done),
		id: a.exercise.id,
		name: a.exercise.name,
		how: howOf(a, state !== 'no_estimate'),
		numbers,
		records: recordsOf(a, today),
		sessions: sessionsOf(a)
	};
}
