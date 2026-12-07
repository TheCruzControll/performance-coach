/**
 * Progress → Body weight as one screen (spec v2/18, 3, 4 and 9.3): its sentence, the trend as a
 * plain line with the goal's line under it, the two newest weigh-ins as rows, and How it's worked
 * out with the technical figures and the table twin. Built on the server from the weight read
 * (getWeightView, in the owner's unit), which stays the source of every number; the sentence and
 * the chart's ends are weight-words.ts'. ProgressScreen renders it. Nothing here computes a
 * metric: a slot's point is the trend on a day the series already holds, and the goal's line is
 * the domain's own (goalLine) on the same days.
 *
 * After the two newest weigh-ins: Earlier entries (v2/18e) once there are more, then Set a goal
 * with no goal, or What next once the goal is reached (v2/18f), which open the goal sheet. The
 * Goal button's name is `weight.goalName`, set with a goal and a weigh-in. The home draws the rows
 * after the entries from `weight.more`, ListRow's props, so its page maps nothing.
 */
import { MONTHLY_AFTER_WEEKS } from '#lib/domain/analytics/periods.ts';
import { STALE_DAYS, TOLERANCE } from '#lib/domain/analytics/weight.ts';
import { goalLine, isJudged, isReached } from '#lib/domain/analytics/weight-goal.ts';
import { addDays, daysBetween, mondayOf, type IsoDate } from '#lib/domain/calendar.ts';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { BODY_WEIGHT_RANGE } from '#lib/domain/profile/catalog.ts';
import { cleanFloat } from '#lib/domain/units.ts';
import type { LineChartData } from '#lib/ui/charts/line-model.ts';
import { FURNITURE } from '#lib/ui/charts/palette.ts';
import type { RecentWeighIn, WeightView } from '#lib/server/services/weight/read.ts';
import { progressQuery } from '../params.ts';
import { lookBackLabel, longerPeriod, slotWords } from '../progress-words.ts';
import type {
	FigureRow,
	ProgressScreen,
	ScreenChart,
	ScreenState,
	Twin,
	WeightMoreRow,
	WeightParts,
	WeightRow
} from '../screen.ts';
import {
	bodyWeightText,
	EARLIER_ENTRIES,
	goalName,
	lastWeighInLead,
	longDay,
	METHOD_MILESTONES,
	METHOD_TREND,
	methodOnCourse,
	MILESTONE_WORDS,
	SET_A_GOAL,
	signedWeightText,
	weightEnds,
	weightFigure,
	WEIGHT_LABEL,
	WEIGHT_NEW,
	weightStatement,
	weightSummary,
	WHAT_NEXT,
	type GoalFacts,
	type LinePoint
} from '../weight-words.ts';
import { row } from './parts.ts';

/** The entries drawn under the chart, in any period (spec 3.5, D11). */
export const ENTRY_ROWS = 2;

const TITLE = 'Body weight trend';
const GOAL_LINE_SUMMARY = ', against your goal’s line';

/** The weight view's own link, as every view's: the default period is left out. */
export const weightHref = (period: Period): string =>
	`/progress${progressQuery({ view: 'weight', period })}`;

/** Weigh-ins' link, over the period it is left for: the default period is left out. */
export const weighInsHref = (period: Period): string =>
	`/progress/weight${progressQuery({ view: 'overview', period })}`;

/** A slot of the chart: where it starts and the last day it may read (the week's Sunday, the month's end). */
interface Slot {
	start: IsoDate;
	end: IsoDate;
}

/**
 * The chart's slots (3.4): one a week from the period's first Monday (for Everything, the Monday of
 * the first weigh-in) to this week; by month, from the month of that day, when the span is over
 * MONTHLY_AFTER_WEEKS weeks. A month slot starts at the month of the first day itself (a first
 * weigh-in on the 1st to 3rd has its Monday in the month before, which would add an empty month).
 */
export function weightSlots(view: Pick<WeightView, 'from' | 'firstOn' | 'today'>): {
	bucket: 'week' | 'month';
	slots: Slot[];
} {
	const { today } = view;
	const first = view.from ?? view.firstOn ?? today;
	const monday = mondayOf(first);
	const thisWeek = mondayOf(today);
	const bucket = daysBetween(monday, thisWeek) / 7 > MONTHLY_AFTER_WEEKS ? 'month' : 'week';
	const slots: Slot[] = [];
	if (bucket === 'week') {
		for (let start = monday; start <= thisWeek; start = addDays(start, 7))
			slots.push({ start, end: addDays(start, 6) });
		return { bucket, slots };
	}
	// The first of a month plus 31 days is always in the next month.
	const firstOfNext = (day: IsoDate): IsoDate => `${addDays(day, 31).slice(0, 7)}-01`;
	for (let start = `${first.slice(0, 7)}-01`; start <= today; start = firstOfNext(start))
		slots.push({ start, end: addDays(firstOfNext(start), -1) });
	return { bucket, slots };
}

/**
 * A slot's point: the trend on the latest of its days that is on or before today and on or before
 * the last weigh-in (so the line ends at the last weigh-in and never runs flat past it); null when
 * no such day is in the slot, or the trend has not begun by it.
 */
export function slotPoints(
	slots: readonly Slot[],
	trend: ReadonlyMap<IsoDate, number>,
	today: IsoDate,
	lastOn: IsoDate | null
): (LinePoint | null)[] {
	return slots.map((slot) => {
		if (lastOn === null) return null;
		const day = [slot.end, today, lastOn].reduce((a, b) => (b < a ? b : a));
		const value = day < slot.start ? undefined : trend.get(day);
		return value === undefined ? null : { day, value };
	});
}

/** The goal as the sentence reads it; null with none, or when it is not judged (`no_data` or `stale`). */
function goalFacts(view: WeightView): GoalFacts | null {
	const goal = view.goal;
	if (!goal || !isJudged(goal.status)) return null;
	return {
		direction: goal.direction,
		targetWeight: goal.targetWeight,
		targetOn: goal.targetOn,
		status: goal.status
	};
}

/** The Body weight view's screen from the weight read (in the owner's unit). */
export function weightScreen(view: WeightView): ProgressScreen {
	const { unit, today, period } = view;
	const last = view.recent[0] ?? null;
	const lastOn = last?.day ?? null;
	const inPeriod = view.stats.latest !== null;
	const stale = lastOn !== null && daysBetween(lastOn, today) > STALE_DAYS;
	const sinceFirst = view.firstOn === null ? null : daysBetween(view.firstOn, today);
	const firstWeek = inPeriod && sinceFirst !== null && sinceFirst < 7;
	const stage: ProgressScreen['stage'] =
		last === null || !inPeriod ? 'new' : firstWeek ? 'first_week' : 'history';
	const history = stage === 'history';

	// ---- The slots and their points (3.4).
	const { bucket, slots } = weightSlots(view);
	const trend = new Map(view.chart.trend.map((p) => [p.day, p.trend]));
	const points = slotPoints(slots, trend, today, lastOn);
	const drawn = points.flatMap((point, i) => (point ? [{ ...point, i }] : []));
	const first = drawn[0];
	const end = drawn.at(-1);
	const line = first && end && drawn.length >= 2 ? { first, last: end } : null;

	// ---- The goal, and its line at each slot's point day.
	const goal = view.goal;
	const guide = goal
		? points.map((point) =>
				point === null || point.day < goal.startOn
					? null
					: goalLine(
							{
								unit,
								startOn: goal.startOn,
								startWeight: goal.startWeight,
								targetOn: goal.targetOn,
								targetWeight: goal.targetWeight
							},
							point.day
						)
			)
		: null;
	// A lone point of a line draws nothing, so a guide needs two to be said.
	const guided = guide !== null && guide.filter((value) => value !== null).length >= 2;
	const facts = goalFacts(view);

	// ---- The sentence (3.3).
	const statement = weightStatement({
		unit,
		today,
		period,
		firstOn: view.firstOn,
		lastOn,
		inPeriod,
		trend: view.trend,
		line,
		goal: facts
	});

	// ---- The stage and its state (4): nothing ever, or an empty period after earlier weigh-ins.
	let state: ScreenState | null = null;
	if (last === null) {
		state = {
			kind: 'new',
			statement,
			lead: WEIGHT_NEW.lead,
			rows: [],
			longer: null,
			testid: 'weight-intro'
		};
	} else if (!inPeriod) {
		const next = longerPeriod(period);
		state = {
			kind: 'empty_period',
			statement,
			lead: lastWeighInLead(last.weight, last.day, unit, today),
			rows: [],
			longer: next ? { label: lookBackLabel(next), href: weightHref(next) } : null,
			testid: 'weight-intro'
		};
	}

	// ---- The chart (3.4): a trend of two points or more, from a week of weigh-ins on.
	let chart: ScreenChart | null = null;
	if (history && line && lastOn !== null) {
		const plan = facts && facts.status.verdict !== 'on_track' && !stale ? facts.status.line : null;
		const ends = weightEnds({
			unit,
			today,
			first: line.first,
			last: line.last,
			lastOn,
			stale,
			plan
		});
		const data: LineChartData = {
			title: TITLE,
			unit,
			plain: true,
			slots: slots.map((slot) => slotWords(slot.start, bucket, false)),
			series: [
				{
					key: 'trend',
					label: 'Trend',
					token: FURNITURE.muted,
					points: points.map((point) =>
						point ? { value: point.value, text: weightFigure(point.value) } : null
					)
				}
			],
			...(guided ? { guide } : {})
		};
		chart = {
			body: 'line',
			title: TITLE,
			summary: `${weightSummary({ unit, today, first: line.first, last: line.last, lastOn, stale })}${guided ? GOAL_LINE_SUMMARY : ''}`,
			...ends,
			data
		};
	}

	// ---- The rows (3.5): the newest weigh-ins, in any period, and Earlier entries past two.
	const newest = view.recent.slice(0, ENTRY_ROWS);
	const entry = (e: RecentWeighIn): WeightRow => ({
		kind: 'entry',
		id: e.id,
		day: e.day,
		weight: e.weight,
		name: longDay(e.day, today),
		value: bodyWeightText(e.weight, unit)
	});
	const rows: WeightRow[] = newest.map(entry);
	if (view.recent.length > ENTRY_ROWS)
		rows.push({
			kind: 'link',
			key: 'earlier',
			name: EARLIER_ENTRIES,
			href: weighInsHref(period)
		});
	// The goal's way on (v2/18f): with no goal, Set a goal; once the sentence says it is reached
	// (cases 5 to 8: a judged goal, the weight neither stale nor in its first week), What next. Each
	// opens the goal sheet at today's trend.
	const reached =
		history && !stale && facts !== null && isReached(facts.direction, facts.status.distanceLeft);
	const way = last === null ? null : goal === null ? SET_A_GOAL : reached ? WHAT_NEXT : null;
	if (way) rows.push({ kind: 'goal', ...way, hold: true });
	// The same rows as the home's ListRows: their props.
	const more = rows.flatMap((r): WeightMoreRow[] =>
		r.kind === 'link'
			? [{ title: r.name, href: r.href, 'data-testid': 'weight-earlier' }]
			: r.kind === 'goal'
				? [
						{
							title: r.name,
							value: r.answer,
							'aria-haspopup': 'dialog',
							'data-testid': 'weight-goal-row'
						}
					]
				: []
	);
	// The home draws the entries as FigureRows' button rows: named by day and weight, ready to open.
	const entries = newest.map((e) => {
		const name = longDay(e.day, today);
		const value = bodyWeightText(e.weight, unit);
		return row({
			key: String(e.id),
			testid: 'weigh-in',
			name,
			value,
			label: `${name}, ${value}`,
			dataValue: cleanFloat(e.weight, 2),
			data: { day: e.day }
		});
	});

	// ---- How it's worked out (3.7).
	const figures: FigureRow[] = [];
	const figure = (
		key: string,
		name: string,
		value: number,
		text: string,
		note?: string
	): FigureRow =>
		row({
			key,
			testid: `figure-weight-${key}`,
			name,
			value: text,
			label: `${name}, ${text}`,
			dataValue: cleanFloat(value, 2),
			...(note ? { notes: [{ text: note }] } : {})
		});
	const { stats } = view;
	if (stats.trend !== null)
		figures.push(figure('trend', 'Trend today', stats.trend, bodyWeightText(stats.trend, unit)));
	if (stats.latest)
		figures.push(
			figure(
				'latest',
				'Latest weigh-in',
				stats.latest.weight,
				bodyWeightText(stats.latest.weight, unit),
				longDay(stats.latest.day, today)
			)
		);
	if (stats.highest)
		figures.push(
			figure(
				'highest',
				'Highest in these weeks',
				stats.highest.weight,
				bodyWeightText(stats.highest.weight, unit),
				longDay(stats.highest.day, today)
			)
		);
	if (stats.lowest)
		figures.push(
			figure(
				'lowest',
				'Lowest in these weeks',
				stats.lowest.weight,
				bodyWeightText(stats.lowest.weight, unit),
				longDay(stats.lowest.day, today)
			)
		);
	// The first week draws no chart, so it has no change to say (spec 4: How is the trend only).
	if (history && line) {
		// The sentence's own number (the chart's last point less its first), never stats.change.
		const change = line.last.value - line.first.value;
		const slot = slotWords(slots[line.first.i]!.start, bucket, false);
		figures.push(
			figure(
				'change',
				'Change in these weeks',
				change,
				signedWeightText(change, unit),
				bucket === 'week' ? `Since the week of ${slot.tick}` : `Since ${slot.label}`
			)
		);
	}
	if (stats.weeklyRate !== null)
		figures.push(
			figure(
				'rate',
				'A week, in these weeks',
				stats.weeklyRate,
				signedWeightText(stats.weeklyRate, unit)
			)
		);
	// The first week says the trend alone: nothing of the goal is judged yet.
	const aboutGoal = !firstWeek && goal !== null;
	if (aboutGoal) {
		figures.push(
			figure(
				'goal',
				'Goal',
				goal.targetWeight,
				bodyWeightText(goal.targetWeight, unit),
				`By ${longDay(goal.targetOn, today)}, from ${bodyWeightText(goal.startWeight, unit)} on ${longDay(goal.startOn, today)}`
			)
		);
		// A stale weight says when and no verdict (D9). That is the domain's rule (weight-goal.ts, 5):
		// a stale trend has the status `stale`, with no verdict and no required rate, and judges no
		// milestone on the number it holds, one still ahead or one whose day fell in the gap, so the
		// figures here say what the coach and the weekly review say.
		const needed = isJudged(goal.status) ? goal.status.requiredRate : null;
		if (needed !== null)
			figures.push(figure('needed', 'Needed a week', needed, signedWeightText(needed, unit)));
		for (const milestone of goal.milestones) {
			const text = bodyWeightText(milestone.weight, unit);
			figures.push(
				row({
					key: `milestone-${milestone.day}`,
					testid: 'weight-milestone',
					name: `Milestone, ${longDay(milestone.day, today)}`,
					value: text,
					label: `Milestone, ${longDay(milestone.day, today)}, ${text}`,
					dataValue: cleanFloat(milestone.weight, 2),
					notes: [{ text: MILESTONE_WORDS[milestone.status] }]
				})
			);
		}
	}
	const method =
		last === null
			? []
			: [METHOD_TREND, ...(aboutGoal ? [methodOnCourse(unit), METHOD_MILESTONES] : [])];
	const twins: Twin[] = [];
	// The twin is the chart's numbers, so it stands where the chart does: a line needs two points.
	if (chart !== null) {
		twins.push({
			testid: 'chart-weight',
			title: TITLE,
			label: 'See the numbers',
			table: {
				rowHeader: bucket === 'week' ? 'Week' : 'Month',
				columns: [{ label: 'Trend', unit }, ...(guide ? [{ label: 'Goal line', unit }] : [])],
				rows: slots.map((slot, i) => {
					const point = points[i];
					const goalAt = guide?.[i] ?? null;
					return {
						label: slotWords(slot.start, bucket, false).label,
						values: [
							point ? weightFigure(point.value) : null,
							...(guide ? [goalAt === null ? null : weightFigure(goalAt)] : [])
						]
					};
				})
			}
		});
	}

	const parts: WeightParts = {
		unit,
		today,
		range: BODY_WEIGHT_RANGE[unit]!,
		tolerance: TOLERANCE[unit],
		recent: view.recent,
		rows,
		entries,
		more,
		trend: view.trend,
		goal: goal
			? { targetWeight: goal.targetWeight, targetOn: goal.targetOn, startWeight: goal.startWeight }
			: null,
		// Goal, with a goal set and a weigh-in (D4): W1, W3, W4, and a stale or an empty period's.
		goalName: goal && last ? goalName(goal.targetWeight, goal.targetOn, unit, today) : null,
		phase: view.phase,
		log: last === null ? 'Log your first weight' : 'Log today’s weight'
	};

	return {
		view: 'weight',
		stage,
		label: WEIGHT_LABEL,
		statement,
		window: null,
		chart,
		rows: [],
		wide: false,
		recent: [],
		more: null,
		// Body weight has no numbers page: its table twin is drawn in its How (v2/18 3.7).
		numbers: null,
		how: { method, figures, lines: [], twins },
		state,
		weight: parts
	};
}
