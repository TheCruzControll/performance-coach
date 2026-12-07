/**
 * The words Body weight is said in (spec v2/18, 3.3, 3.4, 3.7 and 4). Pure and server-only: the
 * sentence is wording over the figures the weight read returns (getWeightView), and the only
 * things worked out here are the pace word and where the current pace lands, both wording over
 * the goal's own numbers. Nothing here computes a metric.
 *
 * Conventions as progress-words.ts: apostrophes are ’; a number and its unit are joined by a
 * non-breaking space; one clause has no full stop at its end, and two sentences have one between
 * them and none at the end. A body weight is always one decimal ('80.0 kg'), the one rule the
 * home's row, the screen and the sheets share.
 */
import type { Period } from '#lib/domain/analytics/period-names.ts';
import { STALE_DAYS, TOLERANCE } from '#lib/domain/analytics/weight.ts';
import {
	isReached,
	roundUp,
	type Direction,
	type JudgedGoalStatus,
	type MilestoneState
} from '#lib/domain/analytics/weight-goal.ts';
import { addDays, daysBetween, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { cleanFloat, NBSP, type WeightUnit } from '#lib/domain/units.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekday-info.ts';
import { countWords, dayMonth, MINUS, monthOf, viewEmptyPeriod } from './progress-words.ts';

/** The view's name: params.ts's VIEW_LABEL.weight, the same word. */
export const WEIGHT_LABEL = 'Body weight';

/** A year is said for a day in another year that is more than this many days from today. */
const YEAR_AFTER_DAYS = 180;
/** A pace is judged against this many percent of the trend a week: under the first slowly, under the second steadily. */
export const PACE_SLOW_PERCENT = 0.25;
export const PACE_STEADY_PERCENT = 0.75;
/** A goal that lands further away than this many days is "more than two years away". */
export const LANDS_WITHIN_DAYS = 730;
/** A rate that rounds to less than this is not moving. */
const MOVING_AT = 0.05;

// ---- Weights, months and days (3.3) -------------------------------------------------------------

/** A body weight's number, always one decimal, no unit: '80.0' (a negative zero reads 0.0). */
export const weightFigure = (value: number): string => (cleanFloat(value, 1) + 0).toFixed(1);

/** A body weight, always one decimal and its unit: '80.0 kg'. */
export const bodyWeightText = (value: number, unit: WeightUnit): string =>
	`${weightFigure(value)}${NBSP}${unit}`;

/** A change of weight with its sign: '+0.6 kg', '−0.6 kg', '0.0 kg' (a change that rounds to nothing has none). */
export function signedWeightText(value: number, unit: WeightUnit): string {
	const rounded = cleanFloat(value, 1) + 0;
	const sign = rounded > 0 ? '+' : rounded < 0 ? MINUS : '';
	return `${sign}${Math.abs(rounded).toFixed(1)}${NBSP}${unit}`;
}

/** The goal's weight in a sentence, no unit: '77', '77.5'. */
export function targetText(value: number): string {
	return String(cleanFloat(value, 1) + 0);
}

/** Whether a day names its year: in another year than today's and more than 180 days from today. */
export function namesYear(day: IsoDate, today: IsoDate): boolean {
	return (
		day.slice(0, 4) !== today.slice(0, 4) && Math.abs(daysBetween(today, day)) > YEAR_AFTER_DAYS
	);
}

/** A month in a sentence: 'March', 'September 2024'. */
export const monthWords = (day: IsoDate, today: IsoDate): string =>
	monthOf(day, namesYear(day, today));

/** A day in a sentence: '26 November', '28 March 2028'. */
export const dayWords = (day: IsoDate, today: IsoDate): string =>
	`${dayMonth(day)}${namesYear(day, today) ? ` ${day.slice(0, 4)}` : ''}`;

/** A day with its weekday: 'Monday 16 November'. */
export const longDay = (day: IsoDate, today: IsoDate): string =>
	`${WEEKDAY_INFO[weekdayOf(day)].label} ${dayWords(day, today)}`;

/** A day in Weigh-ins' month lists, under the month's name: 'Monday 16'. */
export const weekdayDate = (day: IsoDate): string =>
	`${WEEKDAY_INFO[weekdayOf(day)].label} ${Number(day.slice(8))}`;

/** The rows that lead to Weigh-ins, and past its first months (spec v2/18, 3.5 and 6). */
export const EARLIER_ENTRIES = 'Earlier entries';
export const SHOW_OLDER = 'Show older';

/** The rows that open the goal sheet (3.5): with no goal, and once the goal is reached (v2/18f). */
export const SET_A_GOAL = { name: 'Set a goal', answer: 'A weight and a date' } as const;
export const WHAT_NEXT = { name: 'What next', answer: 'Hold here or a new goal' } as const;

/** Goal's accessible name, its drawn word first (3.2): 'Goal, 77.0 kg by 28 March'. */
export const goalName = (target: number, by: IsoDate, unit: WeightUnit, today: IsoDate): string =>
	`Goal, ${bodyWeightText(target, unit)} by ${dayWords(by, today)}`;

// ---- The pace and where it lands (Q4) -----------------------------------------------------------

/**
 * The pace of a trend moving `rate` a week, against the trend itself: under 0.25 % a week slowly,
 * under 0.75 % steadily, else quickly. The comparison is multiplied through, so a rate exactly on
 * a boundary falls on its upper side.
 */
export function paceWord(rate: number, trend: number): 'slowly' | 'steadily' | 'quickly' {
	const scaled = Math.abs(rate) * 100;
	if (scaled < PACE_SLOW_PERCENT * trend) return 'slowly';
	return scaled < PACE_STEADY_PERCENT * trend ? 'steadily' : 'quickly';
}

/**
 * Whether the trend is moving the goal's way: it has a rate, of the goal's sign, whose size
 * rounds to at least 0.1 (so 0.05 and over).
 */
export function movesTheGoalsWay(rate: number | null, direction: Direction): boolean {
	if (rate === null || direction === 'maintain') return false;
	if (direction === 'loss' ? rate >= 0 : rate <= 0) return false;
	return cleanFloat(Math.abs(rate), 2) >= MOVING_AT;
}

/** Where the goal lands at the pace: a day, or `far` when more than two years away. */
export type Landing = { far: false; day: IsoDate } | { far: true };

/** The whole days (rounded up) the distance takes at `rate` a week. */
export const landingDays = (distanceLeft: number, rate: number): number =>
	Math.ceil(cleanFloat((distanceLeft / Math.abs(rate)) * 7, 6));

/** Today plus the weeks the distance takes at `rate` a week, whole days rounded up. */
export function landing(today: IsoDate, distanceLeft: number, rate: number): Landing {
	const days = landingDays(distanceLeft, rate);
	return days > LANDS_WITHIN_DAYS ? { far: true } : { far: false, day: addDays(today, days) };
}

// ---- The sentence (3.3) -------------------------------------------------------------------------

/** W5, nothing ever (Paper Row 3 "No weight yet"): the sentence and what to do. */
export const WEIGHT_NEW = {
	statement: 'No weight logged yet',
	lead: 'Weigh in a few mornings a week, before you eat. After a week I can show you a trend.'
} as const;

/** The goal as the sentence reads it; its status is judged (a `no_data` or `stale` goal is no goal here). */
export interface GoalFacts {
	direction: Direction;
	targetWeight: number;
	targetOn: IsoDate;
	status: JudgedGoalStatus;
}

/** A point of the chart, as the sentence's own two numbers: the day it is the trend of. */
export interface LinePoint {
	day: IsoDate;
	value: number;
}

export interface StatementFacts {
	unit: WeightUnit;
	today: IsoDate;
	period: Period;
	/** The first weigh-in ever, and the latest one up to today; null with none. */
	firstOn: IsoDate | null;
	lastOn: IsoDate | null;
	/** There is a weigh-in in the period. */
	inPeriod: boolean;
	/** The trend today. */
	trend: number | null;
	/** The chart's first and last points; null with fewer than two. */
	line: { first: LinePoint; last: LinePoint } | null;
	/** The active goal with a verdict; null without one, or when its status is `no_data` or `stale`. */
	goal: GoalFacts | null;
}

/**
 * The one sentence over the weight, its first case that applies (spec 3.3, numbered as there):
 * nothing ever, an empty period, the first week, a stale weight, then the goal (reached, past
 * its day, maintain, on course, ahead, behind) and last the weight's own change.
 */
export function weightStatement(f: StatementFacts): string {
	const { today } = f;
	if (f.lastOn === null || f.firstOn === null) return WEIGHT_NEW.statement; // 1
	if (!f.inPeriod) return viewEmptyPeriod('No weigh-ins', f.period); // 2
	const sinceFirst = daysBetween(f.firstOn, today);
	if (sinceFirst < 7) {
		const left = 7 - sinceFirst; // 3
		return `${countWords(left, true)} more ${left === 1 ? 'day' : 'days'} and I can show you a trend`;
	}
	if (daysBetween(f.lastOn, today) > STALE_DAYS)
		return `You haven’t weighed in since ${dayWords(f.lastOn, today)}`; // 4
	return f.goal ? goalStatement(f.goal, f) : weightOwnStatement(f);
}

/** Cases 5 to 18: the weight against the goal. */
function goalStatement(g: GoalFacts, f: StatementFacts): string {
	const { unit, today } = f;
	const s = g.status;
	const target = targetText(g.targetWeight);
	const by = monthWords(g.targetOn, today);
	// Reached is the domain's rule (isReached: a distance that rounds to 0.0), the one the coach's
	// tool and the weekly review read too, so a loss or gain 0.03 short never reads "0.0 kg short".
	if (isReached(g.direction, s.distanceLeft)) {
		if (s.daysLeft >= 7) {
			const weeks = Math.floor(s.daysLeft / 7); // 5
			return `You reached ${target}, ${countWords(weeks)} ${weeks === 1 ? 'week' : 'weeks'} early`;
		}
		if (s.daysLeft >= 1) {
			return `You reached ${target}, ${countWords(s.daysLeft)} ${s.daysLeft === 1 ? 'day' : 'days'} early`; // 6
		}
		return today === g.targetOn
			? `You reached ${target}, right on the day`
			: `You reached ${target}`; // 7, 8
	}
	// A maintain goal has no far side to be short of: past its day it is still held (10) or off (11).
	if (g.direction !== 'maintain' && today > g.targetOn)
		return `Your goal day has passed, ${bodyWeightText(s.distanceLeft, unit)} short of ${target}`; // 9
	if (g.direction === 'maintain') {
		if (s.verdict === 'on_track') return `You are holding at ${target}, as planned`; // 10
		// The gap is said rounded up: the verdict compares it at two decimals, so 0.52 kg is off the
		// line and must not read "0.5 kg" (the tolerance) beside it.
		return `You are ${bodyWeightText(roundUp(s.gap), unit)} ${s.trend > s.line ? 'above' : 'below'} ${target}`; // 11
	}
	const verb = g.direction === 'loss' ? 'losing' : 'gaining';
	const moving = movesTheGoalsWay(s.actualRate, g.direction);
	if (s.verdict === 'on_track') {
		return moving
			? `You are ${verb} ${paceWord(s.actualRate!, s.trend)} and on course for ${target} by ${by}` // 12
			: `You are on course for ${target} by ${by}`; // 13
	}
	const lands = moving ? landing(today, s.distanceLeft, s.actualRate!) : null;
	// Behind the line, landing on or before the goal day is not slower than planned: it is behind
	// the line and fast enough to still make the day, so only the plan's own words are true (18).
	const landsLate =
		moving && landingDays(s.distanceLeft, s.actualRate!) > daysBetween(today, g.targetOn);
	if (s.verdict === 'ahead') {
		if (lands && !lands.far && lands.day < g.targetOn)
			return `You are ${verb} faster than planned. ${target} now lands in ${monthWords(lands.day, today)}`; // 14
		return `You are ahead of the plan for ${target} by ${by}`; // 15
	}
	if (lands && landsLate) {
		return lands.far
			? `You are ${verb} slower than planned. At this pace ${target} is more than two years away` // 17
			: `You are ${verb} slower than planned. ${target} now lands in ${monthWords(lands.day, today)}`; // 16
	}
	return `You are behind the plan for ${target} by ${by}`; // 18
}

/** Cases 19 to 22: no goal to say anything about, so the weight's own change over the chart. */
function weightOwnStatement(f: StatementFacts): string {
	const { unit, today, line } = f;
	if (line === null) return `Your weight is ${bodyWeightText(f.trend ?? 0, unit)}`; // 22
	const change = line.last.value - line.first.value;
	const since = monthWords(line.first.day, today);
	if (Math.round(Math.abs(change) * 10) === 0)
		return `Your weight has held at ${bodyWeightText(line.last.value, unit)} since ${since}`; // 19
	const size = bodyWeightText(Math.abs(change), unit);
	return `You are ${change < 0 ? 'down' : 'up'} ${size} since ${since}`; // 20, 21
}

/** S3's lead: 'Your last weigh-in was 80.0 kg, on 26 October.' */
export const lastWeighInLead = (weight: number, day: IsoDate, unit: WeightUnit, today: IsoDate) =>
	`Your last weigh-in was ${bodyWeightText(weight, unit)}, on ${dayWords(day, today)}.`;

// ---- The chart's ends (3.4) ---------------------------------------------------------------------

export interface EndsFacts {
	unit: WeightUnit;
	today: IsoDate;
	/** The chart's first and last points. */
	first: LinePoint;
	last: LinePoint;
	/** The day of the last weigh-in. */
	lastOn: IsoDate;
	/** The last weigh-in is more than STALE_DAYS old. */
	stale: boolean;
	/** The goal line's weight today, when the goal is ahead or behind it; null otherwise. */
	plan: number | null;
}

/**
 * The chart's accessible summary, said from its two values and not from the end labels (which
 * name the plan or a day): 'From 79.0 kg in September to 78.4 kg now'. A stale weight says its day.
 */
export function weightSummary(f: Omit<EndsFacts, 'plan'>): string {
	const ends = weightEnds({ ...f, plan: null });
	return `From ${ends.from} to ${ends.to}`;
}

/**
 * The chart's two end labels: '79.0 kg in September' and '78.4 kg now'. Behind or ahead of a
 * goal the first says the plan's weight instead ('The plan says 77.8 kg by now'), and a stale
 * weight says its day instead of now ('78.4 kg on 26 November'); a stale trend is judged on
 * nothing, so it never names the plan.
 */
export function weightEnds(f: EndsFacts): { from: string; to: string } {
	const { unit, today } = f;
	return {
		from:
			f.plan !== null && !f.stale
				? `The plan says ${bodyWeightText(f.plan, unit)} by now`
				: `${bodyWeightText(f.first.value, unit)} in ${monthWords(f.first.day, today)}`,
		to: f.stale
			? `${bodyWeightText(f.last.value, unit)} on ${dayWords(f.lastOn, today)}`
			: `${bodyWeightText(f.last.value, unit)} now`
	};
}

// ---- How it's worked out (3.7) ------------------------------------------------------------------

export const METHOD_TREND = {
	term: 'The trend',
	text: 'A smoothed average of your weigh-ins. Each day moves it a tenth of the way to that day’s weight, so one heavy morning barely moves it. A day you skip is filled in from the days around it.',
	testid: 'method-trend'
};

/** The on-course rule, with the tolerance in the owner's unit. */
export const methodOnCourse = (unit: WeightUnit) => ({
	term: 'On course',
	text: `Your goal is a straight line from your weight on the day you set it to your goal on its day. On course is within ${TOLERANCE[unit]}${NBSP}${unit} of that line; ahead or behind is further than that.`,
	testid: 'method-on-course'
});

export const METHOD_MILESTONES = {
	term: 'Milestones',
	text: 'Worked out from your goal, so you never type them in. Each one is judged on the trend on its day.',
	testid: 'method-milestones'
};

/** A milestone's state, in words. */
export const MILESTONE_WORDS: Readonly<Record<MilestoneState, string>> = {
	hit: 'Hit',
	missed: 'Missed',
	ahead: 'Ahead',
	on_track: 'On course',
	behind: 'Behind',
	no_data: 'Not judged yet'
};
