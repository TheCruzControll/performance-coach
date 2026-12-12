/**
 * The Progress home as one object (spec v2/14, 4, 8.3 and 10.2): the list of views and Look back
 * (ProgressList), and the home's screen: one sentence, one chart of one series, the How section.
 * Composed on the server from the overview service (its general pass-through, 10.3), the body
 * weight read and the review prompt. The arithmetic is the spec's and no more: a week's mean is a
 * total over the period's complete weeks since the owner's first workout (weeksCounted, the rule
 * every view and the running service follow), and a class count is sessions over those weeks.
 * ProgressScreen and ProgressList render it (v2/14c).
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { countedWeeks } from '#lib/domain/analytics/periods.ts';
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
import { bodyWeightText } from '../weight-words.ts';
import type {
	FigureNote,
	FigureRow,
	HomeData,
	ProgressList,
	ProgressScreen,
	ScreenChart,
	ScreenNumbers,
	ScreenState,
	Twin
} from '../screen.ts';
import {
	ESTIMATED_MAX,
	num,
	numbersOf,
	perWeek,
	plainLine,
	row,
	TRAINING_LOAD,
	trainedBefore,
	UP_LEVEL_DOWN,
	weeksCounted,
	weeksSince,
	type Done
} from './parts.ts';

/** What the home is built from. */
export interface HomeInput {
	overview: ProgressOverview;
	/** The Body weight row's stats (getWeightView, in the window); null when unread or no weigh-in. */
	weight: WeightStats | null;
	/** Overview's review prompt; null when there is none or its read failed (recorded, as today). */
	review: ReviewPromptView | null;
}

/** The home's leads: the chart's subject, and the one the sentence is about. */
type Subject = 'lift' | 'distance' | 'time';

const done = (points: readonly SeriesPoint[]): Done[] =>
	points.flatMap((p) => (!p.inProgress && p.value !== null ? [{ at: p.at, value: p.value }] : []));

/** The How item of a KPI whose label is one of Paper's method terms: named apart, so no two items share a term. */
const HOW_TERM: Partial<Record<OverviewKpiId, string>> = { srpe_load: 'Training load in AU' };

/** A Progress link: the path and the period's query, as progressQuery writes it. */
const progressHref = (view: ProgressView, period: Period) =>
	`/progress${progressQuery({ view, period })}`;

/** The home's sentence, its chart, its rows and How, from the overview and the reads beside it. */
export function homeData({ overview: o, weight, review }: HomeInput): HomeData {
	const { period, units, window: win } = o;
	const today = win.inProgress.through;
	const fmt = formatIn(units);
	// A figure said "a week" counts the period's weeks since the owner's first workout (the one
	// rule, as every view's and the running service's).
	const weeks = weeksCounted(win, o.firstActivity);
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
	const aWeek = (total: number | null) => perWeek(total, weeks);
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
	// A weekly chart, its sentence and the rows read the same weeks: the period's since the owner's
	// first workout (weeksSince), a week off among them a 0. A chart is drawn once its subject has
	// two complete weeks of its own (4.2).
	const run = weeksSince(mileage.series, win, o.firstActivity);
	const trained = weeksSince(time.series, win, o.firstActivity);
	const chartKind: Subject | null = leadLift
		? 'lift'
		: run.own >= 2
			? 'distance'
			: trained.own >= 2
				? 'time'
				: null;
	// The sentence's mean week: the running service's (over the same weeks), and training time's
	// total over them.
	const runWeek = mileage.shown;
	const trainedWeek = aWeek(time.value);
	const fallbackLift = lifts.find((lift) => lift.done.length > 0);
	const subject: Subject | null =
		chartKind ??
		(fallbackLift
			? 'lift'
			: mileage.shown !== null && run.own > 0
				? 'distance'
				: trainedWeek !== null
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
	// Back this week after a break longer than the period: not a first week, so the period's words
	// with this week's rows (spec 7 has no words for a return).
	const back = stage === 'first_week' && trainedBefore(win, o.firstActivity);
	/** The week so far as rows (S2): sessions (of the plan's), the distance run, the time trained. */
	const weekSoFar = (): FigureRow[] => {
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
		return rows;
	};
	const intro = 'overview-intro';
	let state: ScreenState | null = null;
	if ((stage === 'new' && earlier) || back) {
		const next = words.longerPeriod(period);
		state = {
			kind: 'empty_period',
			statement: words.emptyPeriodStatement(period),
			lead: 'Your earlier training is still here.',
			rows: back ? weekSoFar() : [],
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
		state = {
			kind: 'first_week',
			statement: words.HOME_STATE.firstWeek.statement,
			lead: words.HOME_STATE.firstWeek.lead,
			rows: weekSoFar(),
			longer: null,
			testid: intro
		};
	}

	// ---- The chart (4.2): the lead's one series, its ends in words, its recent points (8.3).
	let chart: ScreenChart | null = null;
	let recent: FigureRow[] = [];
	let twinOfLead: Twin | null = null;
	let numbers: ScreenNumbers | null = null;
	// A recent week is not a view: its hook is its own, never a view row's `row-…`, though both are
	// in the home's HTML at every width (v2/14g).
	const recentOf = (points: Done[], name: (at: IsoDate) => string, value: (v: number) => string) =>
		points
			.slice(-4)
			.reverse()
			.map((p) =>
				row({
					key: `recent-${p.at}`,
					testid: 'recent-week',
					name: name(p.at),
					value: value(p.value),
					dataValue: p.value
				})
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
		const data = plainLine(all);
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
			label: `${title}, as numbers`,
			table: lineTable(all, rowHeader)
		};
		// Every slot of the lead's twin, the week in progress and the weeks with no estimate included.
		numbers = numbersOf({
			subject: 'lift',
			name: leadLift.name,
			bucket,
			withYear,
			slots: leadLift.points.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value === null ? null : display(p.value),
				text: p.value === null ? null : fmt(METRICS.e1rm, p.value, 'value')
			}))
		});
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
			label: `${title}, as numbers`,
			table: barTable(data, rowHeader)
		};
		numbers = numbersOf({
			subject: 'distance',
			bucket,
			withYear,
			slots: run.points.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value === null || p.value <= 0 ? null : cleanFloat(fromMetres(p.value, unit), 1),
				text: p.value === null || p.value <= 0 ? null : fmt(METRICS.mileage, p.value, 'value')
			}))
		});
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
			label: `${title}, as numbers`,
			table: barTable(data, rowHeader)
		};
		numbers = numbersOf({
			subject: 'time',
			bucket,
			withYear,
			slots: trained.points.map((p) => ({
				at: p.at,
				inProgress: p.inProgress,
				value: p.value === null || p.value <= 0 ? null : cleanFloat(p.value / 3600, 1),
				text: p.value === null || p.value <= 0 ? null : words.hoursWords(p.value),
				unrecorded: p.value === null
			}))
		});
	}

	// ---- The rows (4.3): the views, each shown when it has something, each a link to its own.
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
				href: progressHref('muay-thai', period),
				dataValue: aWeek(muayTotal.sessions)
			})
		);
	}
	if (weight?.latest) {
		const unit = units.weight;
		const latest = weight.latest;
		const trendNow = weight.trend ?? latest.weight;
		// A body weight is one decimal wherever it shows (weight-words.ts, v2/18 Q14): '80.0 kg'.
		const value = bodyWeightText(trendNow, unit);
		const stale = daysBetween(latest.day, today) > STALE_DAYS;
		let change: string | null = null;
		let name = `Body weight, ${value}`;
		if (stale) {
			change = words.dayMonth(latest.day, true);
			name = `Body weight, ${value}, last weighed ${change}`;
		} else if (
			weight.change !== null &&
			weight.change !== 0 &&
			/[1-9]/.test(bodyWeightText(weight.change, unit))
		) {
			const up = weight.change > 0;
			const size = bodyWeightText(Math.abs(weight.change), unit);
			change = `${up ? '+' : words.MINUS}${words.bare(size)}`;
			name = `Body weight, ${value}, ${up ? 'up' : 'down'} ${size} in these weeks`;
		}
		const bodyWeight = row({
			// The view's own id, so a desk's list marks it as the page shown (FigureRows' `current`).
			key: 'weight',
			name: 'Body weight',
			value,
			change,
			label: name,
			href: progressHref('weight', period),
			dataValue: trendNow
		});
		views.push(bodyWeight);
		// In a state the list's views are not drawn (D18): the row stays with the state's own, so an
		// owner who only weighs in can still reach their weight (v2/14 D13).
		if (state) state.rows = [...state.rows, bodyWeight];
	}
	if (kpi('sessions').series.some((p) => (p.value ?? 0) > 0)) {
		const value = trainedWeek;
		// The value is a mean week, so the change is the mean week's change: this mean week less the
		// previous weeks', each over its weeks since the owner's first workout.
		const before =
			time.comparison.delta === null
				? null
				: perWeek(
						time.comparison.previous,
						countedWeeks(win.previous, o.firstActivity)?.count ?? 0
					);
		const delta = deltaOf('training_time', {
			delta: value === null || before === null ? null : value - before
		});
		const spoken = words.spokenChange({ delta, trend: time.trend.result, flat: 'steady' });
		const shown = value === null ? null : words.hoursWords(value);
		views.push(
			row({
				key: 'load',
				name: 'Training load',
				// Paper and v2/14 4.3: the mean week's time alone ('8 h 20'), which fits the value column on
				// one line; "a week" is in the name a screen reader says.
				value: shown,
				change: words.changeWords({ delta, trend: time.trend.result, flat: 'steady' }),
				label: `Training load${shown ? `, ${shown} a week` : ''}${spoken ? `, ${spoken}` : ''}`,
				href: progressHref('load', period),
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
				href: progressHref('consistency', period),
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
				href: progressHref('recovery', period)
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
		UP_LEVEL_DOWN,
		ESTIMATED_MAX,
		TRAINING_LOAD,
		...o.kpis.map((k) => ({
			term: HOW_TERM[k.metric] ?? k.label,
			text: [k.method, METRICS[k.metric].good.words, k.caveat]
				.filter((part): part is string => Boolean(part))
				.map((part) => (part.endsWith('.') ? part : `${part}.`))
				.join(' ')
		}))
	];

	// The chart tables: the lead's twin, then the load chart's and each lift's (the lead's not repeated).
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
		numbers,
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
	return { list, screen, ready: review?.ready ?? null };
}
