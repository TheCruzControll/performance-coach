/**
 * What the screens share (screens/home.ts and each view's): a figure row's defaults, a number in
 * words, a tile as How's figure row, a Look closer row and a table twin, a view's own states, a
 * lift's plain line, the weeks a weekly chart reads, the context line, the trends' caption and
 * How's method items. Server-only, pure: it formats what the shapers (strength-data.ts,
 * running-data.ts, general-data.ts) and the services return, and computes no metric.
 */
import { METRICS, type MetricId } from '#lib/domain/analytics/metrics.ts';
import {
	countedWeeks,
	type PeriodWindow,
	type TrendWindow
} from '#lib/domain/analytics/periods.ts';
import type { SeriesPoint } from '#lib/domain/analytics/types.ts';
import type { IsoDate } from '#lib/domain/calendar.ts';
import { cleanFloat } from '#lib/domain/units.ts';
import { overWindow, type VerdictWindow } from '#lib/ui/analytics/verdict-words.ts';
import {
	deltaWords,
	NO_COMPARISON,
	soFarWords,
	verdictWords,
	withinWords,
	type Tile
} from '#lib/ui/analytics/words.ts';
import type { LineChartData } from '#lib/ui/charts/line-model.ts';
import { PERIOD_WORDS, progressQuery, type ProgressView } from '../params.ts';
import * as words from '../progress-words.ts';
import type {
	Closer,
	FigureNote,
	FigureRow,
	ProgressScreen,
	ScreenNumbers,
	ScreenState,
	Twin
} from '../screen.ts';

/** A figure row with nothing but its key and name set: no value, no change, no link. */
export const row = (r: Pick<FigureRow, 'key' | 'name'> & Partial<FigureRow>): FigureRow => ({
	value: null,
	change: null,
	label: r.name,
	href: null,
	dataValue: null,
	...r
});

/** A number with at most `decimals` decimals, grouped: '1,200.5'. */
export const num = (value: number, decimals: number) =>
	(cleanFloat(value, decimals) + 0).toLocaleString('en-US', { maximumFractionDigits: decimals });

/** The weeks a verdict reads, as the verdict words take them. */
export const verdictWindowOf = (trend: TrendWindow): VerdictWindow => ({
	sameAsPeriod: trend.sameAsPeriod,
	weeks: trend.weeks?.count ?? null
});

/**
 * Whether a period with nothing of a view's in it comes after the view's own earlier training (S3,
 * "No lifting in the last 4 weeks"), not before any (S1, "No lifting yet"): `first` is the day of
 * the view's own first (the first strength workout, run, Muay Thai class or recovery note, or any
 * workout for Training load and Consistency), before the period. Over everything, nothing is
 * nothing ever.
 */
export const trainedBefore = (window: PeriodWindow, first: IsoDate | null | undefined) =>
	window.period !== 'all' &&
	first != null &&
	first < (window.weeks?.from ?? window.inProgress.weekStart);

/**
 * A view's own state (7): its first week, with the week so far as `rows`; an empty period after
 * its own earlier training (trainedBefore), with the next longer period, and this week's rows
 * when the owner is back this week (not their first: spec 7 has no words for a return, so the
 * period's); or nothing yet. Null with history.
 */
export function viewState(
	view: Exclude<ProgressView, 'overview' | 'weight'>,
	stage: ProgressScreen['stage'],
	window: PeriodWindow,
	first: IsoDate | null | undefined,
	rows: () => FigureRow[] = () => []
): ScreenState | null {
	const own = words.VIEW_STATE[view];
	const testid = `${view}-intro`;
	if (stage === 'history') return null;
	const before = trainedBefore(window, first);
	if (stage === 'first_week' && !before)
		return {
			kind: 'first_week',
			statement: own.firstWeek,
			lead: words.HOME_STATE.firstWeek.lead,
			rows: rows(),
			longer: null,
			testid
		};
	if (!before) return { kind: 'new', ...own.new, rows: [], longer: null, testid };
	const next = words.longerPeriod(window.period);
	return {
		kind: 'empty_period',
		statement: words.viewEmptyPeriod(own.none, window.period),
		lead: 'Your earlier training is still here.',
		rows: stage === 'first_week' ? rows() : [],
		longer: next
			? {
					label: words.lookBackLabel(next),
					href: `/progress${progressQuery({ view, period: next })}`
				}
			: null,
		testid
	};
}

/**
 * A Look closer row (3.3) and its page: nothing in it but what is given. Its page's sentence is its
 * title and it has no label over its rows, until a view words them (v2/15c: Strength's; v2/15d:
 * Running's and Recovery's).
 */
export const closer = (
	c: Omit<Closer, 'rows' | 'lines' | 'links' | 'twins' | 'statement' | 'heading'> & Partial<Closer>
): Closer => ({
	statement: c.title,
	heading: null,
	rows: [],
	lines: [],
	links: [],
	twins: [],
	...c
});

/** A table twin of a shaper's chart, under How or a Look closer row: '{title}, as numbers' unless labelled. */
export const twin = (
	testid: string,
	chart: { title: string; table: Twin['table'] },
	label = `${chart.title}, as numbers`
): Twin => ({ testid, title: chart.title, label, table: chart.table });

/** One slot of a lead chart, as the numbers page says it. */
export interface NumbersSlot {
	at: IsoDate;
	inProgress: boolean;
	/** The number the chart plots (its twin's cell), as data-value; null for a gap. */
	value: number | null;
	/** The value as the chart's ends word it ('102.5 kg', '8 h 20', '5 of 6'); null for a gap. */
	text: string | null;
	/**
	 * A week with sessions but no recorded time (the service gives null for it, 0 for a week with
	 * no session): not a gap, so the row says 'No time recorded' in place of the gap words.
	 */
	unrecorded?: boolean;
}

/**
 * A chart as numbers (v2/15 6): one row per slot, newest first. The week in progress is first, in
 * 600 as "This week" (also by month: it is one week, not a month, as the chart's last point), and
 * says "Nothing yet" when it has nothing; a complete week names its Monday and a gap says what the
 * subject did not do ('No back squat this week'), both in the value column in secondary. A slot
 * with sessions but no recorded time says so ('No time recorded'), in either place. `slots` are
 * oldest first, as the chart's data. Server-only, pure.
 */
export function numbersOf(a: {
	subject: words.NumbersSubject;
	/** A lift's or a measure's name. */
	name?: string;
	bucket: 'week' | 'month';
	withYear: boolean;
	slots: readonly NumbersSlot[];
}): ScreenNumbers {
	const gap = words.gapWords(a.subject, a.bucket, a.name);
	const rows = a.slots
		.map((slot) => {
			const name = words.numbersName(slot.at, a.bucket, slot.inProgress, a.withYear);
			const said =
				slot.text ?? (slot.unrecorded ? 'No time recorded' : slot.inProgress ? 'Nothing yet' : gap);
			return row({
				key: `numbers-${slot.at}`,
				testid: 'numbers-row',
				name,
				value: said,
				label: `${name}, ${said}`,
				dataValue: slot.text === null ? null : slot.value,
				...(slot.text === null ? { valueTone: 'quiet' as const } : {}),
				...(slot.inProgress ? { strong: true, data: { 'in-progress': 'true' } } : {})
			});
		})
		.reverse();
	return {
		title: words.numbersTitle(a.bucket),
		lead: words.numbersLead(a.subject, a.bucket, a.name),
		rows
	};
}

/** Whether the chart's ends name a year: the period's weeks start in another year than today's. */
export const spansYears = (window: PeriodWindow) =>
	window.weeks !== null && window.weeks.from.slice(0, 4) !== window.inProgress.through.slice(0, 4);

/**
 * A tile as How's figure row (3.5): its value and signed change, then under its name the change in
 * words, its verdict (test id 'verdict') and its so-far line (test id 'so-far'), with the tile's
 * kept test id and its canonical number as data-value.
 */
export function tileRow(tile: Tile, key: string, testid: string): FigureRow {
	const notes: FigureNote[] = [
		{
			text: tile.delta
				? deltaWords(tile.delta)
				: (withinWords(tile.verdict, tile.window) ?? NO_COMPARISON)
		}
	];
	if (tile.verdict)
		notes.push({ text: verdictWords(tile.verdict, tile.window), testid: 'verdict' });
	if (tile.soFar) notes.push({ text: soFarWords(tile.soFar), testid: 'so-far' });
	return row({
		key,
		testid,
		name: tile.label,
		value: tile.value,
		change: tile.delta && tile.delta.value !== 0 ? tile.delta.text : null,
		label: `${tile.label}, ${tile.value ?? 'no data yet'}`,
		dataValue: tile.canonical,
		notes
	});
}

/**
 * A lift's weekly estimates as a plain line (D6): its complete weeks only, from its first estimate,
 * a missed week after it kept as a gap. The week in progress and the weeks before the first are
 * its table twin's rows alone.
 */
export function plainLine(all: LineChartData): LineChartData {
	const points = all.series[0]?.points ?? [];
	const start = all.slots.findIndex((slot, i) => !slot.inProgress && Boolean(points[i]));
	const kept = all.slots.flatMap((slot, i) =>
		slot.inProgress || start < 0 || i < start ? [] : [i]
	);
	return {
		...all,
		plain: true,
		slots: kept.map((i) => all.slots[i]!),
		series: all.series.map((s) => ({ ...s, points: kept.map((i) => s.points[i] ?? null) }))
	};
}

/** A point with a value in a complete week. */
export interface Done {
	at: IsoDate;
	value: number;
}

/**
 * How many weeks a period total said "a week" is divided by (the one rule, decisions 2026-12-05,
 * v2/14f): the period's complete weeks from the Monday of the owner's first workout on
 * (countedWeeks), so the weeks before they began are not read as weeks off. 0 before any.
 */
export const weeksCounted = (window: PeriodWindow, first: IsoDate | null | undefined) =>
	countedWeeks(window.weeks, first ?? null)?.count ?? 0;

/** A period total said "a week": over weeksCounted's weeks; null without a total or a week. */
export const perWeek = (total: number | null, weeks: number) =>
	total === null || weeks === 0 ? null : total / weeks;

/**
 * The weeks a weekly chart draws, and "trained every week" reads: the same weeks as a figure said
 * "a week" counts (weeksCounted), then the week in progress. A week before the owner's first
 * workout is left out; an empty week after it is a week off and stays, so a bar can be 0 and the
 * chart's "to" end can say "0 km last week".
 */
export function weeksSince(
	points: readonly SeriesPoint[],
	window: PeriodWindow,
	first: IsoDate | null | undefined
) {
	const counted = countedWeeks(window.weeks, first ?? null);
	// By month (everything over two years) the period starts at the first workout already.
	const shown =
		counted === null
			? []
			: counted === window.weeks
				? [...points]
				: points.filter((p) => p.inProgress || p.at >= counted.from);
	const complete = shown.filter((p) => !p.inProgress);
	const start = complete.findIndex((p) => (p.value ?? 0) > 0);
	return {
		points: shown,
		/** The complete weeks, a gap read as nothing: the chart's ends. */
		complete: complete.map((p): Done => ({ at: p.at, value: p.value ?? 0 })),
		/** The complete weeks from the first with something in it: a chart needs two of its own (4.2). */
		own: start < 0 ? 0 : complete.length - start
	};
}

/**
 * The context line in How (10.20): 'Last 12 weeks · Compared with the 12 weeks before · Trend over
 * the last 12 weeks', the comparison only when a figure has one, the trend only when its weeks are
 * not the period's.
 */
export function contextLine(window: PeriodWindow, trend: TrendWindow, compared: boolean): string {
	return [
		PERIOD_WORDS[window.period].line,
		window.previous && compared ? `Compared with the ${window.previous.count} weeks before` : null,
		trend.sameAsPeriod ? null : trend.label
	]
		.filter((part) => part)
		.join(' · ');
}

/**
 * The trends' weeks said once under the sentence when they are not the period's ('Trends over the
 * last 12 weeks'), as on the home: not in a state, and not when the sentence names them already.
 */
export function trendsCaption(
	window: VerdictWindow,
	statement: string,
	inState: boolean
): string | null {
	const over = overWindow(window).trim();
	return inState || !over || statement.includes(over) ? null : `Trends ${over}`;
}

/** Paper's method items (Row 3 "How it's worked out"), as the home says them. */
export const UP_LEVEL_DOWN = {
	term: 'Up, level or down',
	text: 'I compare your recent weeks with the ones before. A change only counts when it is bigger than your usual week to week wobble.'
};
export const ESTIMATED_MAX = {
	term: 'Estimated max',
	text: 'Worked out from your best set each week, so a heavy five and a lighter eight can be compared.'
};
export const TRAINING_LOAD = {
	term: 'Training load',
	text: 'Minutes trained, weighted by how hard you said each session felt. Only full weeks are counted.'
};

/** A metric's How item in the catalogue's words: its method, what counts as good, its caveat. */
export function methodItem(
	id: MetricId,
	term: string = METRICS[id].label,
	method: string = METRICS[id].method,
	testid?: string
): { term: string; text: string; testid?: string } {
	const { good, caveat } = METRICS[id];
	const text = [method, good.words, caveat]
		.filter((part): part is string => Boolean(part))
		.map((part) => (part.endsWith('.') ? part : `${part}.`))
		.join(' ');
	return testid ? { term, text, testid } : { term, text };
}
