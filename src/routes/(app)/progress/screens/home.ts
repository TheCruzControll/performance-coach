/**
 * The Progress home as one object (spec v2/14, 4, 8.3 and 10.2): the list of views and Look back
 * (ProgressList), and the home's screen: one sentence, one chart of one series, the How section.
 * Composed on the server from the overview service (its general pass-through, 10.3), the body
 * weight read and the review prompt. The arithmetic is the spec's and no more: a week's mean is a
 * total over the complete weeks the service counted, and a class count is sessions over those weeks.
 * ProgressScreen and ProgressList render it (v2/14c).
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { METRICS, type MetricArea, type MetricId } from '#lib/domain/analytics/metrics.ts';
import { VERDICT_WORDS, type DisciplineVerdict } from '#lib/domain/analytics/overview.ts';
import type { TrendResult } from '#lib/domain/analytics/trend.ts';
import { STALE_DAYS, type WeightStats } from '#lib/domain/analytics/weight.ts';
import type { SeriesPoint } from '#lib/domain/analytics/types.ts';
import { daysBetween, type IsoDate } from '#lib/domain/calendar.ts';
import { cleanFloat, convertWeight, fromMetres, roundEstimate } from '#lib/domain/units.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import type {
	OverviewKpi,
	OverviewKpiId,
	ProgressOverview
} from '#lib/server/services/analytics/overview.ts';
import type { ReviewPromptView } from '#lib/ui/analytics/review-prompt.ts';
import { overWindow, type VerdictWindow } from '#lib/ui/analytics/verdict-words.ts';
import { barTable, type BarChartData } from '#lib/ui/charts/bar-model.ts';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { PERIOD_WORDS, progressQuery, type ProgressView } from '../params.ts';
import * as words from '../progress-words.ts';
import type {
	FigureNote,
	FigureRow,
	HomeData,
	ProgressList,
	ProgressScreen,
	ScreenChart,
	ScreenState,
	Twin
} from '../screen.ts';

/** What the home is built from. */
export interface HomeInput {
	overview: ProgressOverview;
	/** The Body weight row's stats (getWeightView, in the window); null when unread or no weigh-in. */
	weight: WeightStats | null;
	/** Overview's review prompt; null when there is none or its read failed (recorded, as today). */
	review: ReviewPromptView | null;
}

/** A point with a value: a complete one. */
interface Done {
	at: IsoDate;
	value: number;
}

/** The home's leads: the chart's subject, and the one the sentence is about. */
type Subject = 'lift' | 'distance' | 'time';

const done = (points: readonly SeriesPoint[]): Done[] =>
	points.flatMap((p) => (!p.inProgress && p.value !== null ? [{ at: p.at, value: p.value }] : []));

/**
 * The weeks a weekly figure's chart and its sentence both read (4.1, 4.2): from the first complete
 * week with something in it (a run, or any training) to the last complete week of the period, then
 * the week in progress. Empty weeks before the first are before the owner started and are left
 * out; an empty week after it stays, so the chart's "to" end can say "0 km last week". The mean is
 * over the same complete weeks, a gap (no value) left out as the service's averageOf leaves it out.
 */
function weeksSince(points: readonly SeriesPoint[]) {
	const first = points.findIndex((p) => !p.inProgress && (p.value ?? 0) > 0);
	const shown = first < 0 ? [] : points.slice(first);
	const complete = shown.filter((p) => !p.inProgress);
	const values = complete.flatMap((p) => (p.value === null ? [] : [p.value]));
	return {
		/** Whether an empty week was left out at the start: only then does the mean differ from the service's. */
		trimmed: first > 0,
		points: shown,
		/** The complete weeks, a gap read as nothing: the chart's ends and its recent rows. */
		complete: complete.map((p): Done => ({ at: p.at, value: p.value ?? 0 })),
		mean: values.length === 0 ? null : values.reduce((sum, v) => sum + v, 0) / values.length
	};
}

/** The How item of a KPI whose label is one of Paper's method terms: named apart, so no two items share a term. */
const HOW_TERM: Partial<Record<OverviewKpiId, string>> = { srpe_load: 'Training load in AU' };

const num = (value: number, decimals: number) =>
	(cleanFloat(value, decimals) + 0).toLocaleString('en-US', {
		maximumFractionDigits: decimals
	});

/** A Progress link: the path and the period's query, as progressQuery writes it. */
const progressHref = (view: ProgressView, period: Period) =>
	`/progress${progressQuery({ view, period })}`;

const row = (r: Pick<FigureRow, 'key' | 'name'> & Partial<FigureRow>): FigureRow => ({
	value: null,
	change: null,
	label: r.name,
	href: null,
	dataValue: null,
	...r
});

/** The home's sentence, its chart, its rows and How, from the overview and the reads beside it. */
export function homeData({ overview: o, weight, review }: HomeInput): HomeData {
	const { period, units, window: win } = o;
	const today = win.inProgress.through;
	const fmt = formatIn(units);
	const weeks = win.weeks?.count ?? 0;
	const bucket = win.bucket;
	const withYear = win.weeks !== null && win.weeks.from.slice(0, 4) !== today.slice(0, 4);
	const kpi = (id: OverviewKpiId): OverviewKpi => o.kpis.find((k) => k.metric === id)!;
	const verdict = (area: MetricArea): DisciplineVerdict => o.verdicts.find((v) => v.area === area)!;
	const general = o.general;
	// The weeks every verdict reads (trendWindow): a shorter period's sentence and rows say them.
	const verdictWindow: VerdictWindow = {
		sameAsPeriod: o.trendWindow.sameAsPeriod,
		weeks: o.trendWindow.weeks?.count ?? null
	};
	const time = general.figures.training_time;
	const muay = general.figures.muay_thai_load;
	const perWeek = (total: number | null) => (total === null || weeks === 0 ? null : total / weeks);
	/** A lift's estimate as the chart shows it, in the owner's unit (0.5 kg or 1 lb). */
	const display = (kg: number) =>
		roundEstimate(convertWeight(kg, 'kg', units.weight), units.weight);
	/** A figure's change: its signed number and that number's formatted text, unsigned. */
	const deltaOf = (metric: MetricId, comparison: { delta: number | null }) =>
		comparison.delta === null
			? null
			: {
					value: comparison.delta,
					text: fmt(METRICS[metric], Math.abs(comparison.delta), 'delta')
				};

	// ---- The lifts: the key lifts with a verdict, and their complete estimates.
	const trendOfLift = (name: string): TrendResult | undefined =>
		verdict('strength').evidence.find((e) => e.subject === name)?.trend.result;
	const lifts = o.series.keyLifts.flatMap((lift) => {
		const trend = trendOfLift(lift.name);
		return trend ? [{ ...lift, trend, done: done(lift.points) }] : [];
	});
	const chartLifts = lifts.filter((lift) => lift.done.length >= 2);
	const leadLift =
		chartLifts.find(
			(lift) => verdict('strength').evidence.find((e) => e.subject === lift.name)?.call === 'better'
		) ?? chartLifts[0];
	const mileage = kpi('mileage');
	// A weekly chart and its sentence read the same weeks, from the first with a run (or any
	// training) to the last complete one (weeksSince).
	const run = weeksSince(mileage.series);
	const trained = weeksSince(time.series);
	const chartKind: Subject | null = leadLift
		? 'lift'
		: run.complete.length >= 2
			? 'distance'
			: trained.complete.length >= 2
				? 'time'
				: null;
	// The sentence's mean week: the service's own when no week was left out (the same weeks), else
	// the mean over the weeks the chart counts.
	const runWeek =
		run.trimmed && run.mean !== null ? fmt(METRICS.mileage, run.mean, 'value') : mileage.shown;
	const trainedWeek = trained.trimmed && trained.mean !== null ? trained.mean : perWeek(time.value);
	const fallbackLift = lifts.find((lift) => lift.done.length > 0);
	const subject: Subject | null =
		chartKind ??
		(fallbackLift
			? 'lift'
			: mileage.shown !== null
				? 'distance'
				: perWeek(time.value) !== null
					? 'time'
					: null);

	// ---- The sentence (4.1): the lead clause, then consistency.
	const total = general.adherence.total;
	const consistency = words.consistencyClause(total);
	let label = '';
	let clause: string | null = null;
	if (subject === 'lift') {
		const lift = leadLift ?? fallbackLift!;
		label = lift.name;
		const first = lift.done[0];
		const last = lift.done.at(-1);
		if (first && last) {
			// The change is the two ends the chart shows, subtracted as shown (4.1). It is said only when
			// the trend reads the period's own weeks: otherwise the sentence gives the verdict and the weeks it reads.
			const change = cleanFloat(display(last.value) - display(first.value), 2);
			clause = words.liftLead(
				lift.name,
				lift.trend,
				{
					delta: o.trendWindow.sameAsPeriod
						? { value: change, text: words.weightText(Math.abs(change), units.weight) }
						: null,
					last: fmt(METRICS.e1rm, last.value, 'value')
				},
				verdictWindow
			);
		}
	} else if (subject === 'distance') {
		label = 'Weekly distance';
		if (runWeek !== null)
			clause = words.weeklyLead('run', mileage.trend.result, runWeek, verdictWindow);
	} else if (subject === 'time') {
		label = 'Training time';
		if (trainedWeek !== null)
			clause = words.weeklyLead(
				'train',
				time.trend.result,
				words.hoursWords(trainedWeek),
				verdictWindow
			);
	}
	const sentence = words.joinStatement(clause, consistency);

	// ---- The stage and the state (7).
	const history = o.kpis.some((k) => k.series.some((p) => !p.inProgress && (p.value ?? 0) > 0));
	const thisWeek = o.kpis.some((k) => (k.soFar?.value ?? 0) > 0);
	const stage: ProgressScreen['stage'] = history ? 'history' : thisWeek ? 'first_week' : 'new';
	const earlier = o.timeline.some((entry) => entry.ready);
	const intro = 'overview-intro';
	let state: ScreenState | null = null;
	if (stage === 'new' && earlier) {
		const next = words.longerPeriod(period);
		state = {
			kind: 'empty_period',
			statement: words.emptyPeriodStatement(period),
			lead: 'Your earlier training is still here.',
			rows: [],
			// The period is written even when it is the default: an empty href would keep the current one.
			longer: next ? { label: words.lookBackLabel(next), href: `?period=${next}` } : null,
			testid: intro
		};
	} else if (stage === 'new') {
		state = {
			kind: 'new',
			statement: words.HOME_STATE.new.statement,
			lead: words.HOME_STATE.new.lead,
			rows: [],
			longer: null,
			testid: intro
		};
	} else if (stage === 'first_week') {
		const planned = general.adherence.inProgress.planned;
		const sessions = kpi('sessions').soFar?.value ?? 0;
		const rows: FigureRow[] = [
			row({
				key: 'sessions',
				name: 'Sessions',
				value: planned > 0 ? `${sessions} of ${planned}` : String(sessions),
				dataValue: sessions
			})
		];
		const metres = mileage.soFar?.value ?? 0;
		if (metres > 0) {
			rows.push(
				row({
					key: 'running',
					name: 'Running',
					value: fmt(METRICS.mileage, metres, 'value'),
					dataValue: metres
				})
			);
		}
		const timeSoFar = time.soFar?.value ?? null;
		if (timeSoFar !== null) {
			rows.push(
				row({
					key: 'time-trained',
					name: 'Time trained',
					value: words.hoursWords(timeSoFar),
					dataValue: timeSoFar
				})
			);
		}
		state = {
			kind: 'first_week',
			statement: words.HOME_STATE.firstWeek.statement,
			lead: words.HOME_STATE.firstWeek.lead,
			rows,
			longer: null,
			testid: intro
		};
	}

	// ---- The chart (4.2): the lead's one series, its ends in words, its recent points (8.3).
	let chart: ScreenChart | null = null;
	let recent: FigureRow[] = [];
	let twinOfLead: Twin | null = null;
	const recentOf = (points: Done[], name: (at: IsoDate) => string, value: (v: number) => string) =>
		points
			.slice(-4)
			.reverse()
			.map((p) =>
				row({ key: `recent-${p.at}`, name: name(p.at), value: value(p.value), dataValue: p.value })
			);
	const rowHeader = bucket === 'month' ? 'Month' : 'Week';
	/**
	 * A lift's weekly estimates as a line over every slot of the period, gaps kept and the week in
	 * progress marked 'so far': its table twin shows each of them (D6, 3.5).
	 */
	const liftLine = (lift: (typeof lifts)[number], title: string): LineChartData => ({
		title,
		unit: units.weight,
		slots: lift.points.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
		series: [
			{
				key: lift.exerciseId,
				label: lift.name,
				token: SERIES_TOKEN.strength,
				points: lift.points.map((p) =>
					p.value === null
						? null
						: { value: display(p.value), text: num(display(p.value), 1), kind: 'estimated' }
				)
			}
		]
	});
	if (chartKind === 'lift' && leadLift) {
		const title = `${leadLift.name}, estimated max`;
		const all = liftLine(leadLift, title);
		// The plain line draws complete weeks only (D6), from the lift's first estimate, as its "from"
		// end says: the week in progress and any weeks before the first are its twin's rows alone. A
		// missed week after the first stays a gap in the line.
		const points = all.series[0]!.points;
		const start = all.slots.findIndex((slot, i) => !slot.inProgress && Boolean(points[i]));
		const complete = all.slots.flatMap((slot, i) => (slot.inProgress || i < start ? [] : [i]));
		const data: LineChartData = {
			...all,
			plain: true,
			slots: complete.map((i) => all.slots[i]!),
			series: all.series.map((s) => ({ ...s, points: complete.map((i) => s.points[i] ?? null) }))
		};
		const first = leadLift.done[0]!;
		const last = leadLift.done.at(-1)!;
		const ends = words.liftEnds(
			{ text: fmt(METRICS.e1rm, first.value, 'value'), at: first.at },
			fmt(METRICS.e1rm, last.value, 'value'),
			withYear
		);
		chart = {
			body: 'line',
			title,
			summary: METRICS.e1rm.method,
			...ends,
			data
		};
		recent = recentOf(
			leadLift.done,
			(at) => words.recentName(bucket, at),
			(v) => fmt(METRICS.e1rm, v, 'value')
		);
		twinOfLead = {
			testid: 'chart-lift',
			title,
			label: 'See the numbers',
			table: lineTable(all, rowHeader)
		};
	} else if (chartKind === 'distance') {
		const unit = units.distance;
		const title = bucket === 'week' ? 'Weekly distance' : 'Distance by month';
		const data: BarChartData = {
			title,
			unit,
			plain: true,
			slots: run.points.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: [
				{
					key: 'mileage',
					label: 'Distance',
					token: SERIES_TOKEN.running,
					values: run.points.map((p) =>
						p.value === null
							? null
							: { value: fromMetres(p.value, unit), text: num(fromMetres(p.value, unit), 1) }
					)
				}
			]
		};
		const first = run.complete[0]!;
		const last = run.complete.at(-1)!;
		chart = {
			body: 'bar',
			title,
			summary: METRICS.mileage.method,
			...words.weeklyEnds(
				bucket === 'month' ? 'month' : 'week',
				{ text: fmt(METRICS.mileage, first.value, 'value'), at: first.at },
				fmt(METRICS.mileage, last.value, 'value'),
				withYear
			),
			data
		};
		recent = recentOf(
			run.complete,
			(at) => words.recentName(bucket, at),
			(v) => fmt(METRICS.mileage, v, 'value')
		);
		twinOfLead = {
			testid: 'chart-mileage',
			title,
			label: 'See the numbers',
			table: barTable(data, rowHeader)
		};
	} else if (chartKind === 'time') {
		const title = bucket === 'week' ? 'Training time a week' : 'Training time by month';
		const data: BarChartData = {
			title,
			unit: 'h',
			plain: true,
			slots: trained.points.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: [
				{
					key: 'time',
					label: 'Training time',
					token: SERIES_TOKEN.conditioning,
					values: trained.points.map((p) =>
						p.value === null ? null : { value: p.value / 3600, text: num(p.value / 3600, 1) }
					)
				}
			]
		};
		const first = trained.complete[0]!;
		const last = trained.complete.at(-1)!;
		chart = {
			body: 'bar',
			title,
			summary: METRICS.training_time.method,
			...words.weeklyEnds(
				bucket === 'month' ? 'month' : 'week',
				{ text: words.hoursWords(first.value), at: first.at },
				words.hoursWords(last.value),
				withYear
			),
			data
		};
		recent = recentOf(
			trained.complete,
			(at) => words.recentName(bucket, at),
			(v) => words.hoursWords(v)
		);
		twinOfLead = {
			testid: 'chart-time',
			title,
			label: 'See the numbers',
			table: barTable(data, rowHeader)
		};
	}

	// ---- The rows (4.3): the views, each shown when it has something.
	// Muay Thai, Training load, Consistency and Recovery open General until v2/14f draws their own
	// views (the split, 14c): no row on the home is a dead link.
	const untilOwnView = (p: Period) => progressHref('general', p);
	const views: FigureRow[] = [];
	if (o.availability.prs.ready) {
		const strength = verdict('strength');
		// The row shows once a strength set was ever logged; whether the period had lifting decides
		// between 'No max yet' and 'None in these weeks' when no lift has a verdict.
		const lifted = (kpi('tonnage').value ?? 0) > 0;
		const sw = words.strengthWords(strength, strength.evidence.length, verdictWindow, lifted);
		views.push(
			row({
				key: 'strength',
				name: 'Strength',
				value: sw.value,
				change: sw.change,
				label: sw.label,
				href: progressHref('strength', period),
				dataValue: null
			})
		);
	}
	if (mileage.series.some((p) => (p.value ?? 0) > 0) && mileage.shown !== null) {
		const delta = deltaOf('mileage', mileage.comparison);
		const spoken = words.spokenChange({ delta, trend: mileage.trend.result, flat: 'steady' });
		views.push(
			row({
				key: 'running',
				name: 'Running',
				value: mileage.shown,
				change: words.changeWords({ delta, trend: mileage.trend.result, flat: 'steady' }),
				label: `Running, ${mileage.shown} a week${spoken ? `, ${spoken}` : ''}`,
				href: progressHref('running', period),
				dataValue: mileage.value
			})
		);
	}
	const muayTotal = general.muayThai.total;
	if (muayTotal.sessions > 0 && weeks > 0) {
		const weekly = words.perWeekText(muayTotal.sessions / weeks);
		// A week that rounds to nothing says the count over the period instead: '1 class' in 26 weeks.
		const n = muayTotal.sessions;
		const value = weekly === '0' ? `${n} ${n === 1 ? 'class' : 'classes'}` : `${weekly} a week`;
		// The accessible name says what is counted: '1.5 classes a week'.
		const said =
			weekly === '0' ? value : `${weekly} ${weekly === '1' ? 'class' : 'classes'} a week`;
		// The label and the column say the same word: the verdict, not the delta (4.3, 3.2).
		const spoken = words.spokenChange({ delta: null, trend: muay.trend.result, flat: 'steady' });
		views.push(
			row({
				key: 'muay-thai',
				name: 'Muay Thai',
				value,
				// The column holds a verdict word: a delta in AU would read as sessions beside the value (4.3).
				change: words.changeWords({ delta: null, trend: muay.trend.result, flat: 'steady' }),
				label: `Muay Thai, ${said}${spoken ? `, ${spoken}` : ''}`,
				href: untilOwnView(period),
				dataValue: perWeek(muayTotal.sessions)
			})
		);
	}
	if (weight?.latest) {
		const unit = units.weight;
		const latest = weight.latest;
		const trendNow = weight.trend ?? latest.weight;
		const value = words.weightText(trendNow, unit);
		const stale = daysBetween(latest.day, today) > STALE_DAYS;
		let change: string | null = null;
		let name = `Body weight, ${value}`;
		if (stale) {
			change = words.dayMonth(latest.day, true);
			name = `Body weight, ${value}, last weighed ${change}`;
		} else if (
			weight.change !== null &&
			weight.change !== 0 &&
			/[1-9]/.test(words.weightText(weight.change, unit))
		) {
			const up = weight.change > 0;
			const size = words.weightText(Math.abs(weight.change), unit);
			change = `${up ? '+' : words.MINUS}${words.bare(size)}`;
			name = `Body weight, ${value}, ${up ? 'up' : 'down'} ${size} in these weeks`;
		}
		views.push(
			row({
				key: 'body-weight',
				name: 'Body weight',
				value,
				change,
				label: name,
				href: null,
				dataValue: trendNow
			})
		);
	}
	if (kpi('sessions').series.some((p) => (p.value ?? 0) > 0)) {
		const value = perWeek(time.value);
		// The value is a mean week, so the change is the mean week's change: the period totals' delta over the weeks.
		const delta = deltaOf('training_time', { delta: perWeek(time.comparison.delta) });
		const spoken = words.spokenChange({ delta, trend: time.trend.result, flat: 'steady' });
		const shown = value === null ? null : words.hoursWords(value);
		views.push(
			row({
				key: 'load',
				name: 'Training load',
				value: shown === null ? null : `${shown} a week`,
				change: words.changeWords({ delta, trend: time.trend.result, flat: 'steady' }),
				label: `Training load${shown ? `, ${shown} a week` : ''}${spoken ? `, ${spoken}` : ''}`,
				href: untilOwnView(period),
				dataValue: value
			})
		);
	}
	const due = total.completed + total.skipped + total.missed;
	if (due > 0) {
		const adherence = kpi('adherence');
		// The label and the column say the same word: the verdict, not the delta in points (3.2).
		const spoken = words.spokenChange({
			delta: null,
			trend: adherence.trend.result,
			flat: 'steady'
		});
		const value = `${total.completed} of ${due}`;
		views.push(
			row({
				key: 'consistency',
				name: 'Consistency',
				value,
				// The column holds a verdict word: a delta in points would read as sessions beside '46 of 48' (4.3).
				change: words.changeWords({ delta: null, trend: adherence.trend.result, flat: 'steady' }),
				label: `Consistency, ${value} sessions done${spoken ? `, ${spoken}` : ''}`,
				href: untilOwnView(period),
				dataValue: total.completed
			})
		);
	}
	const recovery = verdict('recovery');
	if (recovery.evidence.length > 0) {
		const word = words.recoveryWord(recovery.verdict);
		views.push(
			row({
				key: 'recovery',
				name: 'Recovery',
				value: word,
				// Mid-name the word is lower case: 'Recovery, better'.
				label: `Recovery, ${word.toLowerCase()}`,
				href: untilOwnView(period)
			})
		);
	}

	// ---- Look back (4.4): the reviews row's answer comes from the prompt.
	const reviewsList = '/progress/reviews';
	const reviews = {
		value: review === null ? null : review.state === 'reviewed' ? 'One to read' : 'Ready to review',
		href: review?.state === 'reviewed' && review.href ? review.href : reviewsList
	};

	// ---- How it's worked out (4.5, 3.5).
	const comparedWith = win.previous ? `the ${win.previous.count} weeks before` : null;
	const figureNotes = (k: OverviewKpi): FigureNote[] => {
		const delta = k.comparison.delta;
		const comparison =
			delta === null || comparedWith === null
				? k.comparison.words
				: delta === 0
					? `The same as ${comparedWith}`
					: `${fmt(METRICS[k.metric], Math.abs(delta), 'delta')} ${delta > 0 ? 'more' : 'less'} than ${comparedWith}`;
		// The weeks the verdict reads, said only when they are not the period's (overWindow), as the
		// old tiles said them: 'Real improvement' over 12 weeks, '… over the last 12 weeks' over 4.
		const verdictLine = k.trend.result ? words.measureWords(k.trend.result, verdictWindow) : null;
		return [
			{ text: comparison },
			verdictLine ? { text: verdictLine, testid: 'verdict' } : null,
			k.soFar?.text ? { text: k.soFar.text, testid: 'so-far' } : null
		].filter((note): note is FigureNote => note !== null && Boolean(note.text));
	};
	const kpiFigures = o.kpis.map((k) => {
		const delta = deltaOf(k.metric, k.comparison);
		return row({
			key: k.metric,
			testid: `kpi-${k.metric}`,
			name: k.label,
			value: k.shown,
			change:
				delta && delta.value !== 0 ? `${delta.value > 0 ? '+' : words.MINUS}${delta.text}` : null,
			label: `${k.label}, ${k.shown ?? 'no data yet'}`,
			dataValue: k.value,
			notes: figureNotes(k)
		});
	});
	/** A measure named in training jargon says what it means under its name (MEASURE_HINT). */
	const hintOf = (metric: MetricId): FigureNote[] => {
		const hint = words.MEASURE_HINT[metric];
		return hint ? [{ text: hint }] : [];
	};
	const verdictFigures = o.verdicts.flatMap((v) => [
		row({
			key: `area-${v.area}`,
			testid: 'verdict-card',
			name: words.AREA_TITLE[v.area],
			value: words.verdictTitle(v.verdict),
			label: `${words.AREA_TITLE[v.area]}, ${VERDICT_WORDS[v.verdict]}`,
			notes: [{ text: v.window.label }],
			data: { area: v.area, verdict: v.verdict }
		}),
		...v.evidence.map((e) =>
			row({
				// One measure can be the evidence of several lifts (e1rm), so the subject keys the row.
				key: `${v.area}-${e.subject}`,
				testid: 'evidence',
				name: e.subject,
				value: words.measureWords(e.trend.result),
				label: `${e.subject}, ${words.measureWords(e.trend.result)}`,
				notes: hintOf(e.trend.metric),
				data: { area: v.area }
			})
		)
	]);
	const timelineFigures =
		stage === 'history'
			? []
			: o.timeline.map((entry) => {
					const value = entry.ready
						? 'Ready'
						: entry.on
							? `From ${words.shortDay(entry.on)}`
							: 'Not dated yet';
					return row({
						key: `timeline-${entry.section}`,
						testid: `timeline-${entry.section}`,
						name: entry.label,
						value,
						label: `${entry.label}, ${value}`,
						data: { section: entry.section }
					});
				});
	const contextLine = [
		PERIOD_WORDS[period].line,
		win.previous && o.kpis.some((k) => k.comparison.delta !== null)
			? `Compared with ${comparedWith}`
			: null,
		o.trendWindow.sameAsPeriod ? null : o.trendWindow.label
	]
		.filter((part) => part)
		.join(' · ');
	const method = [
		{
			term: 'Up, level or down',
			text: 'I compare your recent weeks with the ones before. A change only counts when it is bigger than your usual week to week wobble.'
		},
		{
			term: 'Estimated max',
			text: 'Worked out from your best set each week, so a heavy five and a lighter eight can be compared.'
		},
		{
			term: 'Training load',
			text: 'Minutes trained, weighted by how hard you said each session felt. Only full weeks are counted.'
		},
		...o.kpis.map((k) => ({
			term: HOW_TERM[k.metric] ?? k.label,
			text: [k.method, METRICS[k.metric].good.words, k.caveat]
				.filter((part): part is string => Boolean(part))
				.map((part) => (part.endsWith('.') ? part : `${part}.`))
				.join(' ')
		}))
	];

	// "See the numbers": the lead's twin, then the load chart's and each lift's (the lead's not repeated).
	const twins: Twin[] = twinOfLead ? [twinOfLead] : [];
	const loadSlots = o.series.load[0]?.points ?? [];
	const totals = loadSlots.flatMap((p, i) =>
		p.inProgress ? [] : [o.series.load.reduce((sum, s) => sum + (s.points[i]?.value ?? 0), 0)]
	);
	if (totals.length > 0) {
		const title = 'Training load by discipline';
		const data: BarChartData = {
			title,
			unit: 'AU',
			slots: loadSlots.map((p) => words.slotWords(p.at, bucket, p.inProgress)),
			series: o.series.load.map(({ group, points }) => ({
				key: group,
				label: words.LOAD_LABEL[group],
				token: SERIES_TOKEN[group],
				values: points.map((p) =>
					p.value === null ? null : { value: p.value, text: num(p.value, 0) }
				)
			}))
		};
		twins.push({
			testid: 'chart-load',
			title,
			label: `${title}, as numbers`,
			table: barTable(data, rowHeader)
		});
	}
	for (const lift of lifts) {
		if (lift === leadLift || lift.done.length === 0) continue;
		const title = `${lift.name} · estimated 1RM`;
		twins.push({
			testid: 'chart-lift',
			title,
			label: `${title}, as numbers`,
			table: lineTable(liftLine(lift, title), rowHeader)
		});
	}

	// The trends' window, said once under the sentence when it is not the period's: the rows' change
	// words and the level clauses are read over those weeks (A, 4.1, 4.3). Not when the sentence
	// already names the same weeks ('is up over the last 12 weeks').
	const trendsWindow = overWindow(verdictWindow).trim();
	const statement = state ? state.statement : sentence || words.HOME_STATE.new.statement;
	const screen: ProgressScreen = {
		view: 'overview',
		stage,
		label,
		statement,
		window:
			state || !trendsWindow || statement.includes(trendsWindow) ? null : `Trends ${trendsWindow}`,
		chart,
		rows: [],
		wide: false,
		recent,
		more: null,
		how: {
			method,
			figures: [...kpiFigures, ...verdictFigures, ...timelineFigures],
			lines: [{ text: contextLine, testid: 'overview-context' }],
			twins
		},
		state
	};
	const list: ProgressList = {
		period,
		subline: words.homeSubline(o.verdicts),
		rows: views,
		reviews
	};
	return { list, screen };
}
